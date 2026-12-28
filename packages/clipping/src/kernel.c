// The sweep-line clipping of polygon-clipping 0.15.7 (MIT, Mike Fogel and
// Alexander Milevski, in ../LICENSE-polygon-clipping.md), as this repository
// patches it, over flat arrays instead of linked objects.
//
// It is a port, not a new algorithm: every comparison, every tree rotation
// and every floating-point operation happens in the same order, so a clip's
// coordinates are bit for bit those of the JavaScript. Published hashes and
// the ordering of touching rings both rest on that. The differential tests
// hold it to the original.
//
// Build with `pnpm --filter @uk-data-atlas/clipping build:kernel`.

typedef unsigned char u8;
typedef int i32;
typedef unsigned int u32;
typedef unsigned long long u64;
typedef unsigned long usize;

#define EXPORT(name) __attribute__((export_name(#name)))
#define INLINE static inline __attribute__((always_inline))
#define NOINLINE static __attribute__((noinline))

// Throws in the caller, so it never returns here.
__attribute__((import_module("env"), import_name("fail"), noreturn)) void
fail(i32 code, double a, double b, double c, double d);

enum {
	FAIL_INPUT = 1,
	FAIL_DEGENERATE = 2,
	FAIL_LOST_SEGMENT = 3,
	FAIL_SWEEP_CYCLE = 4,
	FAIL_OPEN_RING = 5,
	FAIL_QUEUE_FILL = 6,
	FAIL_QUEUE_SWEEP = 7,
	FAIL_SEGMENTS = 8,
	FAIL_SPLIT_CONSUMED = 9,
	FAIL_STATE_CONSUMED = 10,
	FAIL_STATE_CYCLE = 11,
	FAIL_MEMORY = 12,
	FAIL_RUNAWAY = 13,
};

enum { UNION, INTERSECTION, XOR, DIFFERENCE };

#define MAX_QUEUE_SIZE 1000000
#define MAX_SWEEPLINE_SEGMENTS 1000000
// A sweep over near-coincident edges can split them without end, and takes
// hundreds of megabytes to reach the limits above. Where every edge crosses
// every other, each splits the other once, so a sound clip can end with about
// the square of the segments it came with. One that has made more than that,
// with some slack for rounding, is stopped here.
#define RUNAWAY_FACTOR 8
#define RUNAWAY_ALLOWANCE 10000

#define EPSILON 2.220446049250313e-16

// ---------------------------------------------------------------------------
// Memory: one arena, emptied before each clip.

extern u8 __heap_base;
static usize arena;

static void *allocate(usize bytes) {
	usize start = (arena + 15) & ~(usize)15;
	usize end = start + bytes;
	if (end < start) fail(FAIL_MEMORY, 0, 0, 0, 0);
	usize available = (usize)__builtin_wasm_memory_size(0) << 16;
	if (end > available) {
		usize pages = (end - available + 65535) >> 16;
		if (__builtin_wasm_memory_grow(0, pages) == (usize)-1)
			fail(FAIL_MEMORY, 0, 0, 0, 0);
	}
	arena = end;
	return (void *)start;
}

// A growable array addressed by index. Index 0 is reserved to mean "none".
#define ARRAY(type, name) \
	static type *name; \
	static u32 name##Count, name##Capacity; \
	NOINLINE void name##Grow(void) { \
		u32 capacity = name##Capacity + (name##Capacity >> 1) + 16; \
		type *grown = allocate((usize)capacity * sizeof(type)); \
		__builtin_memcpy(grown, name, (usize)name##Count * sizeof(type)); \
		name = grown; \
		name##Capacity = capacity; \
	} \
	static void name##Reserve(u32 capacity) { \
		name##Capacity = capacity; \
		name = allocate((usize)capacity * sizeof(type)); \
		name##Count = 1; \
	} \
	INLINE u32 name##Add(void) { \
		if (name##Count == name##Capacity) name##Grow(); \
		return name##Count++; \
	}

typedef struct {
	double x, y;
	// The events at this point, in the order they were linked to it.
	u32 firstLink, lastLink;
} Point;

typedef struct {
	u32 event, next;
} Link;

// x and y repeat the point's: events are compared far more than linked.
typedef struct {
	double x, y;
	u32 point, other, segment;
	u32 consumed : 1, isLeft : 1;
} Event;

// The coordinates repeat those of the end events' points.
typedef struct {
	double lx, ly, rx, ry;
	u32 left, right;
	u32 consumedBy, previous;
	// Most segments belong to one ring; `more` lists any others.
	u32 ring;
	i32 winding;
	u32 more;
	u32 ringOut;
	u32 before, after;
	u32 previousInResult;
	u8 previousInResultKnown, inResult, inResultKnown;
} Segment;

typedef struct {
	u32 ring;
	i32 winding;
	u32 next;
} Share;

typedef struct {
	u32 polygon;
	u32 isExterior;
} RingIn;

// Which multipolygons cover one side of a segment.
typedef struct {
	u32 first, count;
	u32 covering;
	u32 onlySubject;
} State;

typedef struct {
	u32 ring;
	i32 winding;
} Cover;

typedef struct {
	u32 key, left, right;
} Node;

typedef struct {
	u32 first, count;
	u32 polygon;
	u32 enclosing;
	u8 enclosingKnown, exteriorKnown, isExterior;
} RingOut;

typedef struct {
	u32 exterior;
	u32 firstInterior, lastInterior;
} PolygonOut;

typedef struct {
	u32 ring, next;
} Interior;

typedef struct {
	u32 length, point;
} Crossing;

ARRAY(Point, points)
ARRAY(Link, links)
ARRAY(Event, events)
ARRAY(Segment, segments)
ARRAY(Share, shares)
ARRAY(RingIn, ringsIn)
ARRAY(u32, polygonsIn) // the multipolygon each belongs to
ARRAY(State, states)
ARRAY(Cover, covers)
ARRAY(Node, nodes)
ARRAY(u32, swept)
ARRAY(RingOut, ringsOut)
ARRAY(u32, ringEvents)
ARRAY(PolygonOut, polygonsOut)
ARRAY(Interior, interiors)
ARRAY(u32, walk)
ARRAY(Crossing, crossings)
ARRAY(u32, pending)
ARRAY(u32, freshEvents)
ARRAY(u32, scratch)

static u32 freeNode;
static i32 operationType;
static u32 multiPolygonCount;

// ---------------------------------------------------------------------------
// Snapping coordinates to ones already seen.

INLINE u64 bitsOf(double value) {
	u64 bits;
	__builtin_memcpy(&bits, &value, 8);
	return bits;
}
INLINE double fromBits(u64 bits) {
	double value;
	__builtin_memcpy(&value, &bits, 8);
	return value;
}

INLINE i32 same(double a, double b) {
	if (-EPSILON < a && a < EPSILON && -EPSILON < b && b < EPSILON) return 1;
	double difference = a - b;
	return difference * difference < EPSILON * EPSILON * a * b;
}

// The original keeps coordinates in a tree and compares each new one with
// its two neighbours. Its tolerance only ever reaches the adjacent double
// (or, about zero, zero itself), so looking those two up finds the same.
typedef struct {
	u64 *slots;
	u32 mask, count;
} Seen;

static Seen seenX, seenY;

INLINE u32 slotOf(const Seen *seen, u64 bits) {
	u64 mixed = bits * 0x9E3779B97F4A7C15ull;
	return (u32)(mixed >> 32) & seen->mask;
}

INLINE i32 hasSeen(const Seen *seen, u64 bits) {
	u32 slot = slotOf(seen, bits);
	for (;;) {
		u64 held = seen->slots[slot];
		if (held == bits) return 1;
		if (held == 0) return 0;
		slot = (slot + 1) & seen->mask;
	}
}

static void seenReserve(Seen *seen, u32 expected) {
	u32 size = 64;
	while (size < expected * 2) size <<= 1;
	seen->slots = allocate((usize)size * 8);
	__builtin_memset(seen->slots, 0, (usize)size * 8);
	seen->mask = size - 1;
	seen->count = 0;
}

INLINE void seenPlace(Seen *seen, u64 bits) {
	u32 slot = slotOf(seen, bits);
	while (seen->slots[slot] != 0) slot = (slot + 1) & seen->mask;
	seen->slots[slot] = bits;
}

NOINLINE void seenGrow(Seen *seen) {
	Seen old = *seen;
	seenReserve(seen, old.mask + 1);
	for (u32 i = 0; i <= old.mask; i++)
		if (old.slots[i]) seenPlace(seen, old.slots[i]);
	seen->count = old.count;
}

INLINE double snap(Seen *seen, double value) {
	if (value == 0) return value;
	u64 bits = bitsOf(value);
	if (hasSeen(seen, bits)) return value;
	u64 below = value > 0 ? bits - 1 : bits + 1;
	u64 above = value > 0 ? bits + 1 : bits - 1;
	double lower = fromBits(below);
	double upper = fromBits(above);
	if (same(value, lower) && lower != 0 && hasSeen(seen, below)) return lower;
	if (-EPSILON < value && value < EPSILON) return 0;
	if (same(value, upper) && upper != 0 && hasSeen(seen, above)) return upper;
	if (seen->count * 2 > seen->mask) seenGrow(seen);
	seenPlace(seen, bits);
	seen->count++;
	return value;
}

static u32 newPoint(double x, double y) {
	u32 index = pointsAdd();
	Point *point = &points[index];
	point->x = x;
	point->y = y;
	point->firstLink = 0;
	point->lastLink = 0;
	return index;
}

static u32 snappedPoint(double x, double y) {
	double snappedX = snap(&seenX, x);
	double snappedY = snap(&seenY, y);
	return newPoint(snappedX, snappedY);
}

// ---------------------------------------------------------------------------
// Orientation, from robust-predicates (public domain).

#define ROUND_EPSILON 1.1102230246251565e-16
#define SPLITTER 134217729.0
static const double resultErrorBound = (3 + 8 * ROUND_EPSILON) * ROUND_EPSILON;
static const double boundA = (3 + 16 * ROUND_EPSILON) * ROUND_EPSILON;
static const double boundB = (2 + 12 * ROUND_EPSILON) * ROUND_EPSILON;
static const double boundC =
	(9 + 64 * ROUND_EPSILON) * ROUND_EPSILON * ROUND_EPSILON;

// Inputs carry one spare entry, read past the end but never used.
static i32 expansionSum(i32 elen, const double *e, i32 flen, const double *f,
						double *h) {
	double Q, Qnew, hh, bvirt;
	double enow = e[0], fnow = f[0];
	i32 eindex = 0, findex = 0, hindex = 0;
	if ((fnow > enow) == (fnow > -enow)) {
		Q = enow;
		enow = e[++eindex];
	} else {
		Q = fnow;
		fnow = f[++findex];
	}
	if (eindex < elen && findex < flen) {
		if ((fnow > enow) == (fnow > -enow)) {
			Qnew = enow + Q;
			hh = Q - (Qnew - enow);
			enow = e[++eindex];
		} else {
			Qnew = fnow + Q;
			hh = Q - (Qnew - fnow);
			fnow = f[++findex];
		}
		Q = Qnew;
		if (hh != 0) h[hindex++] = hh;
		while (eindex < elen && findex < flen) {
			if ((fnow > enow) == (fnow > -enow)) {
				Qnew = Q + enow;
				bvirt = Qnew - Q;
				hh = Q - (Qnew - bvirt) + (enow - bvirt);
				enow = e[++eindex];
			} else {
				Qnew = Q + fnow;
				bvirt = Qnew - Q;
				hh = Q - (Qnew - bvirt) + (fnow - bvirt);
				fnow = f[++findex];
			}
			Q = Qnew;
			if (hh != 0) h[hindex++] = hh;
		}
	}
	while (eindex < elen) {
		Qnew = Q + enow;
		bvirt = Qnew - Q;
		hh = Q - (Qnew - bvirt) + (enow - bvirt);
		enow = e[++eindex];
		Q = Qnew;
		if (hh != 0) h[hindex++] = hh;
	}
	while (findex < flen) {
		Qnew = Q + fnow;
		bvirt = Qnew - Q;
		hh = Q - (Qnew - bvirt) + (fnow - bvirt);
		fnow = f[++findex];
		Q = Qnew;
		if (hh != 0) h[hindex++] = hh;
	}
	if (Q != 0 || hindex == 0) h[hindex++] = Q;
	return hindex;
}

// a * d - b * c as an expansion of four.
static void crossExpansion(double a, double d, double b, double c, double *out) {
	double part, ahi, alo, bhi, blo, bvirt, i, j, zero, last;
	double s1 = a * d;
	part = SPLITTER * a;
	ahi = part - (part - a);
	alo = a - ahi;
	part = SPLITTER * d;
	bhi = part - (part - d);
	blo = d - bhi;
	double s0 = alo * blo - (s1 - ahi * bhi - alo * bhi - ahi * blo);
	double t1 = b * c;
	part = SPLITTER * b;
	ahi = part - (part - b);
	alo = b - ahi;
	part = SPLITTER * c;
	bhi = part - (part - c);
	blo = c - bhi;
	double t0 = alo * blo - (t1 - ahi * bhi - alo * bhi - ahi * blo);
	i = s0 - t0;
	bvirt = s0 - i;
	out[0] = s0 - (i + bvirt) + (bvirt - t0);
	j = s1 + i;
	bvirt = j - s1;
	zero = s1 - (j - bvirt) + (i - bvirt);
	i = zero - t1;
	bvirt = zero - i;
	out[1] = zero - (i + bvirt) + (bvirt - t1);
	last = j + i;
	bvirt = last - j;
	out[2] = j - (last - bvirt) + (i - bvirt);
	out[3] = last;
}

NOINLINE double orientAdapt(double ax, double ay, double bx, double by,
							double cx, double cy, double detsum) {
	double B[5] = {0}, u[5] = {0}, C1[9] = {0}, C2[13] = {0}, D[17] = {0};
	double bvirt;
	const double acx = ax - cx, bcx = bx - cx, acy = ay - cy, bcy = by - cy;
	crossExpansion(acx, bcy, acy, bcx, B);
	double det = B[0] + B[1];
	det += B[2];
	det += B[3];
	double errbound = boundB * detsum;
	if (det >= errbound || -det >= errbound) return det;
	bvirt = ax - acx;
	double acxtail = ax - (acx + bvirt) + (bvirt - cx);
	bvirt = bx - bcx;
	double bcxtail = bx - (bcx + bvirt) + (bvirt - cx);
	bvirt = ay - acy;
	double acytail = ay - (acy + bvirt) + (bvirt - cy);
	bvirt = by - bcy;
	double bcytail = by - (bcy + bvirt) + (bvirt - cy);
	if (acxtail == 0 && acytail == 0 && bcxtail == 0 && bcytail == 0) return det;
	errbound = boundC * detsum + resultErrorBound * __builtin_fabs(det);
	det += (acx * bcytail + bcy * acxtail) - (acy * bcxtail + bcx * acytail);
	if (det >= errbound || -det >= errbound) return det;
	crossExpansion(acxtail, bcy, acytail, bcx, u);
	i32 c1 = expansionSum(4, B, 4, u, C1);
	crossExpansion(acx, bcytail, acy, bcxtail, u);
	i32 c2 = expansionSum(c1, C1, 4, u, C2);
	crossExpansion(acxtail, bcytail, acytail, bcxtail, u);
	i32 d = expansionSum(c2, C2, 4, u, D);
	return D[d - 1];
}

static double orient(double ax, double ay, double bx, double by, double cx,
					 double cy) {
	double left = (ay - cy) * (bx - cx);
	double right = (ax - cx) * (by - cy);
	double det = left - right;
	double detsum = __builtin_fabs(left + right);
	if (__builtin_fabs(det) >= boundA * detsum) return det;
	return -orientAdapt(ax, ay, bx, by, cx, cy, detsum);
}

// ---------------------------------------------------------------------------
// Segments

INLINE i32 comparePoints(double ax, double ay, double bx, double by) {
	if (ax < bx) return -1;
	if (ax > bx) return 1;
	if (ay < by) return -1;
	if (ay > by) return 1;
	return 0;
}

// 1 when the point lies above the segment, -1 below, 0 on it.
INLINE i32 comparePoint(const Segment *segment, double px, double py) {
	const double lx = segment->lx, ly = segment->ly;
	const double rx = segment->rx, ry = segment->ry;
	if ((px == lx && py == ly) || (px == rx && py == ry)) return 0;
	if (lx == rx) {
		if (px == lx) return 0;
		return px < lx ? 1 : -1;
	}
	const double vx = rx - lx, vy = ry - ly;
	const double yDistance = (py - ly) / vy;
	if (px == lx + yDistance * vx) return 0;
	const double xDistance = (px - lx) / vx;
	const double y = ly + xDistance * vy;
	if (py == y) return 0;
	return py < y ? -1 : 1;
}

INLINE i32 compareSegments(u32 first, u32 second) {
	if (first == second) return 0;
	const Segment *a = &segments[first], *b = &segments[second];
	const double alx = a->lx, blx = b->lx, arx = a->rx, brx = b->rx;
	if (brx < alx) return 1;
	if (arx < blx) return -1;
	const double aly = a->ly, bly = b->ly, ary = a->ry, bry = b->ry;
	i32 compared;
	if (alx < blx) {
		if (bly < aly && bly < ary) return 1;
		if (bly > aly && bly > ary) return -1;
		compared = comparePoint(a, blx, bly);
		if (compared < 0) return 1;
		if (compared > 0) return -1;
		compared = comparePoint(b, arx, ary);
		if (compared != 0) return compared;
		return -1;
	}
	if (alx > blx) {
		if (aly < bly && aly < bry) return -1;
		if (aly > bly && aly > bry) return 1;
		compared = comparePoint(b, alx, aly);
		if (compared != 0) return compared;
		compared = comparePoint(a, brx, bry);
		if (compared < 0) return 1;
		if (compared > 0) return -1;
		return 1;
	}
	if (aly < bly) return -1;
	if (aly > bly) return 1;
	if (arx < brx) {
		compared = comparePoint(b, arx, ary);
		if (compared != 0) return compared;
	}
	if (arx > brx) {
		compared = comparePoint(a, brx, bry);
		if (compared < 0) return 1;
		if (compared > 0) return -1;
	}
	if (arx != brx) {
		const double ay = ary - aly, ax = arx - alx;
		const double by = bry - bly, bx = brx - blx;
		if (ay > ax && by < bx) return 1;
		if (ay < ax && by > bx) return -1;
	}
	if (arx > brx) return 1;
	if (arx < brx) return -1;
	if (ary < bry) return -1;
	if (ary > bry) return 1;
	// Identical: the order they were made in.
	return first < second ? -1 : 1;
}

static u32 newEvent(u32 point, u32 isLeft) {
	u32 index = eventsAdd();
	Event *event = &events[index];
	event->x = points[point].x;
	event->y = points[point].y;
	event->point = point;
	event->other = 0;
	event->segment = 0;
	event->consumed = 0;
	event->isLeft = isLeft;
	u32 link = linksAdd();
	links[link].event = index;
	links[link].next = 0;
	if (points[point].firstLink) links[points[point].lastLink].next = link;
	else points[point].firstLink = link;
	points[point].lastLink = link;
	return index;
}

INLINE void placeLeft(Segment *segment, u32 event) {
	segment->left = event;
	segment->lx = events[event].x;
	segment->ly = events[event].y;
}
INLINE void placeRight(Segment *segment, u32 event) {
	segment->right = event;
	segment->rx = events[event].x;
	segment->ry = events[event].y;
}

static u32 newSegment(u32 left, u32 right) {
	u32 index = segmentsAdd();
	Segment *segment = &segments[index];
	placeLeft(segment, left);
	placeRight(segment, right);
	events[left].segment = index;
	events[left].other = right;
	events[right].segment = index;
	events[right].other = left;
	segment->consumedBy = 0;
	segment->previous = 0;
	segment->ring = 0;
	segment->winding = 0;
	segment->more = 0;
	segment->ringOut = 0;
	segment->before = 0;
	segment->after = 0;
	segment->previousInResult = 0;
	segment->previousInResultKnown = 0;
	segment->inResult = 0;
	segment->inResultKnown = 0;
	return index;
}

static void addShare(u32 segment, u32 ring, i32 winding) {
	if (segments[segment].ring == ring) {
		segments[segment].winding += winding;
		return;
	}
	for (u32 share = segments[segment].more; share; share = shares[share].next)
		if (shares[share].ring == ring) {
			shares[share].winding += winding;
			return;
		}
	u32 share = sharesAdd();
	shares[share].ring = ring;
	shares[share].winding = winding;
	shares[share].next = segments[segment].more;
	segments[segment].more = share;
}

// Take over an overlapping segment's rings.
NOINLINE void consume(u32 first, u32 second) {
	u32 consumer = first, consumed = second;
	while (segments[consumer].consumedBy)
		consumer = segments[consumer].consumedBy;
	while (segments[consumed].consumedBy)
		consumed = segments[consumed].consumedBy;
	i32 compared = compareSegments(consumer, consumed);
	if (compared == 0) return;
	if (compared > 0) {
		u32 swap = consumer;
		consumer = consumed;
		consumed = swap;
	}
	// A segment must not consume the one below it.
	if (segments[consumer].previous == consumed) {
		u32 swap = consumer;
		consumer = consumed;
		consumed = swap;
	}
	addShare(consumer, segments[consumed].ring, segments[consumed].winding);
	for (u32 share = segments[consumed].more; share; share = shares[share].next)
		addShare(consumer, shares[share].ring, shares[share].winding);
	segments[consumed].ring = 0;
	segments[consumed].more = 0;
	segments[consumed].consumedBy = consumer;
	events[segments[consumed].left].consumed = 1;
	events[segments[consumed].right].consumed = 1;
}

NOINLINE void checkForConsuming(u32 point) {
	for (u32 i = points[point].firstLink; i; i = links[i].next) {
		const Event *first = &events[links[i].event];
		if (segments[first->segment].consumedBy) continue;
		const u32 opposite = events[first->other].point;
		for (u32 j = links[i].next; j; j = links[j].next) {
			const Event *second = &events[links[j].event];
			if (second->consumed) continue;
			if (opposite != events[second->other].point) continue;
			consume(first->segment, second->segment);
		}
	}
}

NOINLINE void linkEvents(u32 event, u32 other) {
	const u32 point = events[event].point;
	for (u32 i = points[events[other].point].firstLink; i; i = links[i].next) {
		const u32 moved = links[i].event;
		u32 link = linksAdd();
		links[link].event = moved;
		links[link].next = 0;
		links[points[point].lastLink].next = link;
		points[point].lastLink = link;
		events[moved].point = point;
	}
	checkForConsuming(point);
}

// Ordering events links those that turn out to share a point.
INLINE i32 compareEvents(u32 first, u32 second) {
	const Event *a = &events[first], *b = &events[second];
	if (a->point != b->point) {
		if (a->x < b->x) return -1;
		if (a->x > b->x) return 1;
		if (a->y < b->y) return -1;
		if (a->y > b->y) return 1;
		linkEvents(first, second);
	}
	if (a->isLeft != b->isLeft) return a->isLeft ? 1 : -1;
	return compareSegments(a->segment, b->segment);
}

static void swapEnds(u32 index) {
	Segment *segment = &segments[index];
	u32 left = segment->left, right = segment->right;
	placeLeft(segment, right);
	placeRight(segment, left);
	events[segment->left].isLeft = 1;
	events[segment->right].isLeft = 0;
	segment->winding = -segment->winding;
	for (u32 share = segment->more; share; share = shares[share].next)
		shares[share].winding = -shares[share].winding;
}

INLINE void addFresh(u32 event) {
	u32 index = freshEventsAdd();
	freshEvents[index] = event;
}

// Split a segment in two at a point.
static void split(u32 index, u32 point) {
	const u32 alreadyLinked = points[point].firstLink != 0;
	const u32 newLeft = newEvent(point, 1);
	const u32 newRight = newEvent(point, 0);
	const u32 oldRight = segments[index].right;
	placeRight(&segments[index], newRight);
	events[newRight].segment = index;
	events[newRight].other = segments[index].left;
	events[segments[index].left].other = newRight;
	addFresh(newRight);
	addFresh(newLeft);
	if (!segments[index].ring) fail(FAIL_SPLIT_CONSUMED, 0, 0, 0, 0);
	const u32 added = newSegment(newLeft, oldRight);
	segments[added].ring = segments[index].ring;
	segments[added].winding = segments[index].winding;
	u32 last = 0;
	for (u32 share = segments[index].more; share; share = shares[share].next) {
		u32 copy = sharesAdd();
		shares[copy].ring = shares[share].ring;
		shares[copy].winding = shares[share].winding;
		shares[copy].next = 0;
		if (last) shares[last].next = copy;
		else segments[added].more = copy;
		last = copy;
	}
	const Segment *segment = &segments[added];
	if (comparePoints(segment->lx, segment->ly, segment->rx, segment->ry) > 0)
		swapEnds(added);
	segment = &segments[index];
	if (comparePoints(segment->lx, segment->ly, segment->rx, segment->ry) > 0)
		swapEnds(index);
	if (alreadyLinked) {
		checkForConsuming(events[newLeft].point);
		checkForConsuming(events[newRight].point);
	}
}

INLINE i32 isEndpoint(u32 index, u32 point) {
	const Segment *segment = &segments[index];
	const double x = points[point].x, y = points[point].y;
	return (x == segment->lx && y == segment->ly) ||
		   (x == segment->rx && y == segment->ry);
}

#define MIN(a, b) ((a) < (b) ? (a) : (b))
#define MAX(a, b) ((a) > (b) ? (a) : (b))

// The first point, in sweep order, at which either segment must be split;
// 0 when there is none.
static u32 intersectionOf(u32 first, u32 second) {
	const Segment *a = &segments[first], *b = &segments[second];
	const double alx = a->lx, aly = a->ly, arx = a->rx, ary = a->ry;
	const double blx = b->lx, bly = b->ly, brx = b->rx, bry = b->ry;
	const double aBottom = MIN(aly, ary), bBottom = MIN(bly, bry);
	const double aTop = MAX(aly, ary), bTop = MAX(bly, bry);
	if (brx < alx || arx < blx || bTop < aBottom || aTop < bBottom) return 0;

	const i32 touchesOtherLeft = alx <= blx && blx <= arx && aBottom <= bly &&
								 bly <= aTop && comparePoint(a, blx, bly) == 0;
	const i32 touchesThisLeft = blx <= alx && alx <= brx && bBottom <= aly &&
								aly <= bTop && comparePoint(b, alx, aly) == 0;
	const i32 touchesOtherRight = alx <= brx && brx <= arx && aBottom <= bry &&
								  bry <= aTop && comparePoint(a, brx, bry) == 0;
	const i32 touchesThisRight = blx <= arx && arx <= brx && bBottom <= ary &&
								 ary <= bTop && comparePoint(b, arx, ary) == 0;

	if (touchesThisLeft && touchesOtherLeft) {
		if (touchesThisRight && !touchesOtherRight)
			return events[a->right].point;
		if (!touchesThisRight && touchesOtherRight)
			return events[b->right].point;
		return 0;
	}
	if (touchesThisLeft) {
		if (touchesOtherRight && alx == brx && aly == bry) return 0;
		return events[a->left].point;
	}
	if (touchesOtherLeft) {
		if (touchesThisRight && arx == blx && ary == bly) return 0;
		return events[b->left].point;
	}
	if (touchesThisRight && touchesOtherRight) return 0;
	if (touchesThisRight) return events[a->right].point;
	if (touchesOtherRight) return events[b->right].point;

	const double avx = arx - alx, avy = ary - aly;
	const double bvx = brx - blx, bvy = bry - bly;
	double x, y;
	if (avx == 0) {
		if (bvx == 0) return 0;
		x = alx;
		y = bly + bvy / bvx * (alx - blx);
	} else if (bvx == 0) {
		x = blx;
		y = aly + avy / avx * (blx - alx);
	} else if (avy == 0) {
		if (bvy == 0) return 0;
		x = blx + bvx / bvy * (aly - bly);
		y = aly;
	} else if (bvy == 0) {
		x = alx + avx / avy * (bly - aly);
		y = bly;
	} else {
		const double kross = avx * bvy - avy * bvx;
		if (kross == 0) return 0;
		const double ex = blx - alx, ey = bly - aly;
		const double d1 = (ex * avy - ey * avx) / kross;
		const double d2 = (ex * bvy - ey * bvx) / kross;
		const double x1 = alx + d2 * avx, x2 = blx + d1 * bvx;
		const double y1 = aly + d2 * avy, y2 = bly + d1 * bvy;
		x = (x1 + x2) / 2;
		y = (y1 + y2) / 2;
	}
	if (!(MAX(alx, blx) <= x && x <= MIN(arx, brx) &&
		  MAX(aBottom, bBottom) <= y && y <= MIN(aTop, bTop)))
		return 0;
	return snappedPoint(x, y);
}

// ---------------------------------------------------------------------------
// Splay trees. Node 1 is the scratch head of every splay.

typedef struct {
	u32 root, size;
	i32 comparison;
} Tree;

static Tree queue, line;

static u32 newNode(u32 key) {
	u32 index = freeNode;
	if (index) freeNode = nodes[index].left;
	else index = nodesAdd();
	nodes[index].key = key;
	nodes[index].left = 0;
	nodes[index].right = 0;
	return index;
}

INLINE void dropNode(u32 index) {
	nodes[index].left = freeNode;
	freeNode = index;
}

#define TREE(prefix, compare) \
	static u32 prefix##Splay(Tree *tree, u32 key, u32 node) { \
		/* No node is made while splaying, so the array stays put. */ \
		Node *const all = nodes; \
		u32 left = 1, right = 1; \
		all[1].left = 0; \
		all[1].right = 0; \
		i32 comparison = compare(key, all[node].key); \
		while (comparison != 0) { \
			if (comparison < 0) { \
				const u32 child = all[node].left; \
				if (!child) break; \
				comparison = compare(key, all[child].key); \
				if (comparison < 0) { \
					all[node].left = all[child].right; \
					all[child].right = node; \
					node = child; \
					if (!all[node].left) break; \
					comparison = compare(key, all[all[node].left].key); \
				} \
				all[right].left = node; \
				right = node; \
				node = all[node].left; \
			} else { \
				const u32 child = all[node].right; \
				if (!child) break; \
				comparison = compare(key, all[child].key); \
				if (comparison > 0) { \
					all[node].right = all[child].left; \
					all[child].left = node; \
					node = child; \
					if (!all[node].right) break; \
					comparison = compare(key, all[all[node].right].key); \
				} \
				all[left].right = node; \
				left = node; \
				node = all[node].right; \
			} \
		} \
		all[left].right = all[node].left; \
		all[right].left = all[node].right; \
		all[node].left = all[1].right; \
		all[node].right = all[1].left; \
		tree->comparison = comparison; \
		return node; \
	} \
	static u32 prefix##Insert(Tree *tree, u32 key, i32 distinct) { \
		if (!tree->root) { \
			tree->size++; \
			return tree->root = newNode(key); \
		} \
		const u32 node = prefix##Splay(tree, key, tree->root); \
		if (distinct && tree->comparison == 0) return tree->root = node; \
		const u32 added = newNode(key); \
		if (tree->comparison < 0) { \
			nodes[added].left = nodes[node].left; \
			nodes[added].right = node; \
			nodes[node].left = 0; \
		} else { \
			nodes[added].right = nodes[node].right; \
			nodes[added].left = node; \
			nodes[node].right = 0; \
		} \
		tree->size++; \
		return tree->root = added; \
	} \
	static void prefix##Remove(Tree *tree, u32 key) { \
		if (!tree->root) return; \
		const u32 node = prefix##Splay(tree, key, tree->root); \
		if (tree->comparison != 0) { \
			tree->root = node; \
			return; \
		} \
		if (!nodes[node].left) tree->root = nodes[node].right; \
		else { \
			tree->root = prefix##Splay(tree, key, nodes[node].left); \
			nodes[tree->root].right = nodes[node].right; \
		} \
		tree->size--; \
		dropNode(node); \
	}

TREE(queue, compareEvents)
TREE(line, compareSegments)

static u32 lineFind(u32 segment) {
	if (!line.root) return 0;
	line.root = lineSplay(&line, segment, line.root);
	return line.comparison == 0 ? line.root : 0;
}

static u32 lineBelow(u32 node) {
	u32 found = nodes[node].left;
	if (found) {
		while (nodes[found].right) found = nodes[found].right;
		return found;
	}
	const u32 key = nodes[node].key;
	for (u32 at = line.root; at;) {
		i32 compared = compareSegments(key, nodes[at].key);
		if (compared == 0) break;
		if (compared < 0) at = nodes[at].left;
		else {
			found = at;
			at = nodes[at].right;
		}
	}
	return found;
}

static u32 lineAbove(u32 node) {
	u32 found = nodes[node].right;
	if (found) {
		while (nodes[found].left) found = nodes[found].left;
		return found;
	}
	const u32 key = nodes[node].key;
	for (u32 at = line.root; at;) {
		i32 compared = compareSegments(key, nodes[at].key);
		if (compared == 0) break;
		if (compared < 0) {
			found = at;
			at = nodes[at].left;
		} else at = nodes[at].right;
	}
	return found;
}

static u32 popEvent(void) {
	u32 node = queue.root;
	if (!node) return 0;
	u32 head = 0, tail = 0;
	while (nodes[node].left) {
		const u32 left = nodes[node].left;
		if (nodes[left].left) {
			nodes[node].left = nodes[left].right;
			nodes[left].right = node;
			node = left;
		}
		if (!tail) head = node;
		else nodes[tail].left = node;
		tail = node;
		node = nodes[node].left;
	}
	if (!tail) queue.root = nodes[node].right;
	else {
		nodes[tail].left = nodes[node].right;
		queue.root = head;
	}
	queue.size--;
	const u32 key = nodes[node].key;
	dropNode(node);
	return key;
}

// ---------------------------------------------------------------------------
// The sweep

// Split a segment that sits in the sweep line, out of both trees meanwhile:
// rounding can move it within them.
static void splitSafely(u32 segment, u32 point) {
	lineRemove(&line, segment);
	const u32 right = segments[segment].right;
	queueRemove(&queue, right);
	split(segment, point);
	addFresh(right);
	if (!segments[segment].consumedBy) lineInsert(&line, segment, 1);
}

static void sweep(u32 event) {
	const u32 segment = events[event].segment;
	freshEventsCount = 1;
	if (events[event].consumed) {
		if (events[event].isLeft) queueRemove(&queue, events[event].other);
		else lineRemove(&line, segment);
		return;
	}
	const u32 isLeft = events[event].isLeft;
	const u32 node = isLeft ? lineInsert(&line, segment, 1) : lineFind(segment);
	if (!node)
		fail(FAIL_LOST_SEGMENT, segments[segment].lx, segments[segment].ly,
			 segments[segment].rx, segments[segment].ry);

	u32 below = 0, above = 0;
	i32 remaining = (i32)line.size;
	for (u32 at = node;;) {
		if (remaining-- < 0) fail(FAIL_SWEEP_CYCLE, 0, 0, 0, 0);
		at = lineBelow(at);
		if (!at) break;
		if (segments[nodes[at].key].consumedBy) continue;
		below = nodes[at].key;
		break;
	}
	remaining = (i32)line.size;
	for (u32 at = node;;) {
		if (remaining-- < 0) fail(FAIL_SWEEP_CYCLE, 0, 0, 0, 0);
		at = lineAbove(at);
		if (!at) break;
		if (segments[nodes[at].key].consumedBy) continue;
		above = nodes[at].key;
		break;
	}

	if (!isLeft) {
		// The two segments either side are about to meet.
		if (below && above) {
			const u32 point = intersectionOf(below, above);
			if (point) {
				if (!isEndpoint(below, point)) splitSafely(below, point);
				if (!isEndpoint(above, point)) splitSafely(above, point);
			}
		}
		lineRemove(&line, segment);
		return;
	}

	u32 splitBelow = 0, splitAbove = 0;
	if (below) {
		const u32 point = intersectionOf(below, segment);
		if (point) {
			if (!isEndpoint(segment, point)) splitBelow = point;
			if (!isEndpoint(below, point)) splitSafely(below, point);
		}
	}
	if (above) {
		const u32 point = intersectionOf(above, segment);
		if (point) {
			if (!isEndpoint(segment, point)) splitAbove = point;
			if (!isEndpoint(above, point)) splitSafely(above, point);
		}
	}
	if (splitBelow || splitAbove) {
		// Only the earlier of the two; the sweep finds the other again.
		u32 at = splitBelow ? splitBelow : splitAbove;
		if (splitBelow && splitAbove &&
			comparePoints(points[splitBelow].x, points[splitBelow].y,
						  points[splitAbove].x, points[splitAbove].y) > 0)
			at = splitAbove;
		queueRemove(&queue, segments[segment].right);
		addFresh(segments[segment].right);
		split(segment, at);
	}
	if (freshEventsCount > 1) {
		// Take this event again, now the line has changed about it.
		lineRemove(&line, segment);
		addFresh(event);
	} else {
		u32 index = sweptAdd();
		swept[index] = segment;
		segments[segment].previous = below;
	}
}

// ---------------------------------------------------------------------------
// What each segment bounds

#define NOTHING_COVERED 1

// Rings wound to nothing are left out: they never count again unless they
// return, and carrying them makes every state as long as the map is tall.
static u32 stateAfter(u32 segment, u32 beforeIndex) {
	const State before = states[beforeIndex];
	const u32 first = coversCount;
	for (u32 i = 0; i < before.count; i++) {
		u32 cover = coversAdd();
		covers[cover] = covers[before.first + i];
	}
	u32 ring = segments[segment].ring;
	i32 winding = segments[segment].winding;
	u32 share = segments[segment].more;
	for (;;) {
		u32 at = first;
		while (at < coversCount && covers[at].ring != ring) at++;
		if (at == coversCount) {
			at = coversAdd();
			covers[at].ring = ring;
			covers[at].winding = winding;
		} else covers[at].winding += winding;
		if (!share) break;
		ring = shares[share].ring;
		winding = shares[share].winding;
		share = shares[share].next;
	}
	u32 end = first;
	for (u32 i = first; i < coversCount; i++)
		if (covers[i].winding != 0) covers[end++] = covers[i];
	coversCount = end;

	u32 covering = 0;
	u32 onlySubject = 0;
	scratchCount = 1;
	for (u32 i = first; i < end; i++) {
		const RingIn exterior = ringsIn[covers[i].ring];
		if (!exterior.isExterior) continue;
		i32 inHole = 0;
		for (u32 j = first; j < end && !inHole; j++) {
			const RingIn hole = ringsIn[covers[j].ring];
			inHole = !hole.isExterior && hole.polygon == exterior.polygon;
		}
		if (inHole) continue;
		const u32 multiPolygon = polygonsIn[exterior.polygon];
		u32 known = 1;
		while (known < scratchCount && scratch[known] != multiPolygon) known++;
		if (known < scratchCount) continue;
		u32 added = scratchAdd();
		scratch[added] = multiPolygon;
		covering++;
		onlySubject = covering == 1 && multiPolygon == 0;
	}
	u32 index = statesAdd();
	states[index].first = first;
	states[index].count = end - first;
	states[index].covering = covering;
	states[index].onlySubject = onlySubject;
	return index;
}

// Fill in the states either side of a segment, and of those below that it
// rests on.
static void findStates(u32 segment) {
	if (segments[segment].after) return;
	pendingCount = 1;
	u32 at = segment;
	for (;;) {
		u32 index = pendingAdd();
		pending[index] = at;
		if (segments[at].before) break;
		const u32 previous = segments[at].previous;
		if (!previous) {
			segments[at].before = NOTHING_COVERED;
			break;
		}
		const u32 consumer = segments[previous].consumedBy;
		at = consumer ? consumer : previous;
		if (segments[at].after) break;
		if (pendingCount > segmentsCount) fail(FAIL_STATE_CYCLE, 0, 0, 0, 0);
	}
	u32 below = segments[at].after;
	while (pendingCount > 1) {
		at = pending[--pendingCount];
		if (!segments[at].before) segments[at].before = below;
		if (!segments[at].ring) fail(FAIL_STATE_CONSUMED, 0, 0, 0, 0);
		below = segments[at].after = stateAfter(at, segments[at].before);
	}
}

static i32 isInResult(u32 index) {
	if (segments[index].consumedBy) return 0;
	if (segments[index].inResultKnown) return segments[index].inResult;
	findStates(index);
	const State before = states[segments[index].before];
	const State after = states[segments[index].after];
	i32 result;
	switch (operationType) {
	case UNION:
		result = (before.covering == 0) != (after.covering == 0);
		break;
	case INTERSECTION: {
		const u32 least = MIN(before.covering, after.covering);
		const u32 most = MAX(before.covering, after.covering);
		result = most == multiPolygonCount && least < most;
		break;
	}
	case XOR:
		result = (before.covering ^ after.covering) & 1;
		break;
	default:
		result = before.onlySubject != after.onlySubject;
	}
	segments[index].inResultKnown = 1;
	segments[index].inResult = (u8)result;
	return result;
}

// The nearest segment below that is in the result, or 0.
static u32 previousInResult(u32 segment) {
	u32 at = segment;
	u32 found;
	for (;;) {
		if (segments[at].previousInResultKnown) {
			found = segments[at].previousInResult;
			break;
		}
		const u32 previous = segments[at].previous;
		if (!previous || isInResult(previous)) {
			found = previous;
			break;
		}
		at = previous;
	}
	for (u32 fill = segment;; fill = segments[fill].previous) {
		if (segments[fill].previousInResultKnown) break;
		segments[fill].previousInResultKnown = 1;
		segments[fill].previousInResult = found;
		if (fill == at) break;
	}
	return found;
}

// ---------------------------------------------------------------------------
// Joining segments into rings

static u32 newRingOut(u32 first, u32 count) {
	u32 index = ringsOutAdd();
	RingOut *ring = &ringsOut[index];
	ring->first = first;
	ring->count = count;
	ring->polygon = 0;
	ring->enclosing = 0;
	ring->enclosingKnown = 0;
	ring->exteriorKnown = 0;
	ring->isExterior = 0;
	for (u32 i = 0; i < count; i++)
		segments[events[ringEvents[first + i]].segment].ringOut = index;
	return index;
}

INLINE void addRingEvent(u32 event) {
	u32 index = ringEventsAdd();
	ringEvents[index] = event;
}

INLINE void addWalk(u32 event) {
	u32 index = walkAdd();
	walk[index] = event;
}

INLINE i32 isAvailable(u32 linked, u32 event) {
	return linked != event && !segments[events[linked].segment].ringOut &&
		   isInResult(events[linked].segment);
}

typedef struct {
	double sine, cosine;
} Turn;

static Turn turnTo(const Point *shared, const Point *base, const Point *next) {
	const double bx = base->x - shared->x, by = base->y - shared->y;
	const double ax = next->x - shared->x, ay = next->y - shared->y;
	const double aLength = __builtin_sqrt(ax * ax + ay * ay);
	const double bLength = __builtin_sqrt(bx * bx + by * by);
	Turn turn;
	turn.sine = (ax * by - ay * bx) / aLength / bLength;
	turn.cosine = (ax * bx + ay * by) / aLength / bLength;
	return turn;
}

static i32 compareTurns(Turn a, Turn b) {
	if (a.sine >= 0 && b.sine >= 0) {
		if (a.cosine < b.cosine) return 1;
		if (a.cosine > b.cosine) return -1;
		return 0;
	}
	if (a.sine < 0 && b.sine < 0) {
		if (a.cosine < b.cosine) return -1;
		if (a.cosine > b.cosine) return 1;
		return 0;
	}
	if (b.sine < a.sine) return -1;
	if (b.sine > a.sine) return 1;
	return 0;
}

static void joinRings(void) {
	for (u32 i = 1; i < sweptCount; i++) {
		const u32 segment = swept[i];
		if (!isInResult(segment) || segments[segment].ringOut) continue;
		u32 previousEvent = 0;
		u32 event = segments[segment].left;
		u32 nextEvent = segments[segment].right;
		walkCount = 1;
		addWalk(event);
		const u32 start = events[event].point;
		crossingsCount = 1;
		for (;;) {
			previousEvent = event;
			event = nextEvent;
			addWalk(event);
			const u32 point = events[event].point;
			if (point == start) break;
			for (;;) {
				u32 available = 0, only = 0;
				for (u32 l = points[point].firstLink; l; l = links[l].next)
					if (isAvailable(links[l].event, event)) {
						available++;
						only = links[l].event;
					}
				if (available == 0) {
					const Point *first = &points[events[walk[1]].point];
					fail(FAIL_OPEN_RING, first->x, first->y, points[point].x,
						 points[point].y);
				}
				if (available == 1) {
					nextEvent = events[only].other;
					break;
				}
				// A crossing met before closes a loop: cut it off as a ring.
				u32 crossing = 1;
				while (crossing < crossingsCount &&
					   crossings[crossing].point != point)
					crossing++;
				if (crossing < crossingsCount) {
					const u32 from = crossings[crossing].length;
					crossingsCount = crossing;
					const u32 first = ringEventsCount;
					for (u32 k = walkCount; k-- > from;) addRingEvent(walk[k]);
					addRingEvent(events[walk[from]].other);
					walkCount = from;
					newRingOut(first, ringEventsCount - first);
					continue;
				}
				u32 added = crossingsAdd();
				crossings[added].length = walkCount;
				crossings[added].point = point;
				// Turn as sharply left as possible.
				const Point *shared = &points[point];
				const Point *base = &points[events[previousEvent].point];
				u32 best = 0;
				Turn bestTurn = {0, 0};
				for (u32 l = points[point].firstLink; l; l = links[l].next) {
					const u32 linked = links[l].event;
					if (!isAvailable(linked, event)) continue;
					const Turn turn = turnTo(
						shared, base, &points[events[events[linked].other].point]);
					if (!best || compareTurns(turn, bestTurn) < 0) {
						best = linked;
						bestTurn = turn;
					}
				}
				nextEvent = events[best].other;
				break;
			}
		}
		const u32 first = ringEventsCount;
		for (u32 k = 1; k < walkCount; k++) addRingEvent(walk[k]);
		newRingOut(first, walkCount - 1);
	}
}

static u32 enclosingRing(u32 ring);

static u32 findEnclosingRing(u32 ring) {
	const u32 first = ringsOut[ring].first, count = ringsOut[ring].count;
	u32 leftmost = ringEvents[first];
	for (u32 i = 1; i < count; i++) {
		const u32 event = ringEvents[first + i];
		if (compareEvents(leftmost, event) > 0) leftmost = event;
	}
	u32 below = previousInResult(events[leftmost].segment);
	u32 further = below ? previousInResult(below) : 0;
	for (;;) {
		if (!below) return 0;
		const u32 belowRing = segments[below].ringOut;
		if (!further) return belowRing;
		const u32 furtherRing = segments[further].ringOut;
		if (furtherRing != belowRing)
			return enclosingRing(furtherRing) != belowRing
					   ? belowRing
					   : enclosingRing(belowRing);
		below = previousInResult(further);
		further = below ? previousInResult(below) : 0;
	}
}

static u32 enclosingRing(u32 ring) {
	if (!ringsOut[ring].enclosingKnown) {
		const u32 enclosing = findEnclosingRing(ring);
		ringsOut[ring].enclosing = enclosing;
		ringsOut[ring].enclosingKnown = 1;
	}
	return ringsOut[ring].enclosing;
}

static i32 isExteriorRing(u32 ring) {
	if (!ringsOut[ring].exteriorKnown) {
		const u32 enclosing = enclosingRing(ring);
		const i32 isExterior = enclosing ? !isExteriorRing(enclosing) : 1;
		ringsOut[ring].isExterior = (u8)isExterior;
		ringsOut[ring].exteriorKnown = 1;
	}
	return ringsOut[ring].isExterior;
}

static u32 newPolygonOut(u32 exterior) {
	u32 index = polygonsOutAdd();
	polygonsOut[index].exterior = exterior;
	polygonsOut[index].firstInterior = 0;
	polygonsOut[index].lastInterior = 0;
	ringsOut[exterior].polygon = index;
	return index;
}

static void composePolygons(void) {
	for (u32 ring = 1; ring < ringsOutCount; ring++) {
		if (ringsOut[ring].polygon) continue;
		if (isExteriorRing(ring)) {
			newPolygonOut(ring);
			continue;
		}
		const u32 enclosing = enclosingRing(ring);
		if (!ringsOut[enclosing].polygon) newPolygonOut(enclosing);
		const u32 polygon = ringsOut[enclosing].polygon;
		u32 interior = interiorsAdd();
		interiors[interior].ring = ring;
		interiors[interior].next = 0;
		if (polygonsOut[polygon].firstInterior)
			interiors[polygonsOut[polygon].lastInterior].next = interior;
		else polygonsOut[polygon].firstInterior = interior;
		polygonsOut[polygon].lastInterior = interior;
		ringsOut[ring].polygon = polygon;
	}
}

INLINE i32 isStraight(u32 at, u32 previous, u32 next) {
	const Point *a = &points[at], *b = &points[previous], *c = &points[next];
	return orient(a->x, a->y, b->x, b->y, c->x, c->y) == 0;
}

static double *output;
static usize written;

// Writes a ring without the points along its straight edges; 0 when there
// is nothing else to it.
static i32 writeRing(u32 ring) {
	const u32 *ringEvent = &ringEvents[ringsOut[ring].first];
	const u32 count = ringsOut[ring].count;
	scratchCount = 1;
	u32 previous = events[ringEvent[0]].point;
	u32 added = scratchAdd();
	scratch[added] = previous;
	for (u32 i = 1; i + 1 < count; i++) {
		const u32 point = events[ringEvent[i]].point;
		if (isStraight(point, previous, events[ringEvent[i + 1]].point))
			continue;
		added = scratchAdd();
		scratch[added] = point;
		previous = point;
	}
	if (scratchCount == 2) return 0;
	u32 first = 1;
	if (isStraight(scratch[1], previous, scratch[2])) first = 2;
	added = scratchAdd();
	scratch[added] = scratch[first];
	const u32 length = scratchCount - first;
	output[written++] = length;
	const i32 forward = isExteriorRing(ring);
	for (u32 i = 0; i < length; i++) {
		const Point *point =
			&points[scratch[forward ? first + i : scratchCount - 1 - i]];
		output[written++] = point->x;
		output[written++] = point->y;
	}
	return 1;
}

// ---------------------------------------------------------------------------
// Entry points
//
// Geometries arrive and leave as doubles: the number of polygons, then for
// each its number of rings, then for each its number of points and those
// points' coordinates.

EXPORT(reserveInput) double *reserveInput(u32 length) {
	arena = (usize)&__heap_base;
	return allocate((usize)length * 8);
}

EXPORT(outputLength) u32 outputLength(void) { return (u32)written; }

typedef struct {
	double west, south, east, north;
} Box;

INLINE void widen(Box *box, double x, double y) {
	if (x < box->west) box->west = x;
	if (y < box->south) box->south = y;
	if (x > box->east) box->east = x;
	if (y > box->north) box->north = y;
}

INLINE void addEdge(u32 from, u32 to, u32 ring) {
	i32 compared = comparePoints(points[from].x, points[from].y, points[to].x,
								 points[to].y);
	if (compared == 0)
		fail(FAIL_DEGENERATE, points[from].x, points[from].y, 0, 0);
	u32 left = newEvent(compared < 0 ? from : to, 1);
	u32 right = newEvent(compared < 0 ? to : from, 0);
	u32 segment = newSegment(left, right);
	segments[segment].ring = ring;
	segments[segment].winding = compared < 0 ? 1 : -1;
}

static const double *readMultiPolygon(const double *input, u32 index, Box *box) {
	box->west = box->south = __builtin_inf();
	box->east = box->north = -__builtin_inf();
	const u32 polygons = (u32)*input++;
	for (u32 i = 0; i < polygons; i++) {
		const u32 rings = (u32)*input++;
		if (rings == 0) fail(FAIL_INPUT, 0, 0, 0, 0);
		const u32 polygon = polygonsInAdd();
		polygonsIn[polygon] = index;
		for (u32 r = 0; r < rings; r++) {
			const u32 count = (u32)*input++;
			if (count == 0) fail(FAIL_INPUT, 0, 0, 0, 0);
			const u32 ring = ringsInAdd();
			ringsIn[ring].polygon = polygon;
			ringsIn[ring].isExterior = r == 0;
			const u32 first = snappedPoint(input[0], input[1]);
			widen(box, points[first].x, points[first].y);
			u32 previous = first;
			for (u32 p = 1; p < count; p++) {
				const double x = snap(&seenX, input[p * 2]);
				const double y = snap(&seenY, input[p * 2 + 1]);
				if (x == points[previous].x && y == points[previous].y) continue;
				const u32 point = newPoint(x, y);
				addEdge(previous, point, ring);
				widen(box, x, y);
				previous = point;
			}
			if (points[first].x != points[previous].x ||
				points[first].y != points[previous].y)
				addEdge(previous, first, ring);
			input += (usize)count * 2;
		}
	}
	return input;
}

INLINE i32 boxesMeet(const Box *a, const Box *b) {
	return !(b->east < a->west || a->east < b->west || b->north < a->south ||
			 a->north < b->south);
}

// `geometries` packed geometries lie one after another at `input`, with
// `vertices` points between them; the first is the subject of a difference.
EXPORT(clip) double *clip(i32 operation, const double *input, u32 geometries,
						  u32 vertices) {
	operationType = operation;
	multiPolygonCount = geometries;
	written = 0;
	const u32 spare = vertices + (vertices >> 3) + 64;
	seenReserve(&seenX, vertices + 32);
	seenReserve(&seenY, vertices + 32);
	pointsReserve(spare);
	linksReserve(spare * 3);
	eventsReserve(spare * 2);
	segmentsReserve(spare);
	nodesReserve(spare * 2);
	sharesReserve(256);
	ringsInReserve(256);
	polygonsInReserve(256);
	freshEventsReserve(64);
	freeNode = 0;
	queue = line = (Tree){0, 0, 0};
	nodesAdd(); // the scratch head

	Box *boxes = allocate((usize)geometries * sizeof(Box));
	u32 *ends = allocate((usize)geometries * sizeof(u32));
	for (u32 i = 0; i < geometries; i++) {
		input = readMultiPolygon(input, i, &boxes[i]);
		ends[i] = segmentsCount;
	}

	if (operation == INTERSECTION)
		for (u32 i = 0; i < geometries; i++)
			for (u32 j = i + 1; j < geometries; j++)
				if (!boxesMeet(&boxes[i], &boxes[j])) {
					output = allocate(8);
					output[written++] = 0;
					return output;
				}

	u32 segment = 1;
	for (u32 i = 0; i < geometries; i++) {
		if (operation == DIFFERENCE && i > 0 &&
			!boxesMeet(&boxes[i], &boxes[0])) {
			segment = ends[i];
			continue;
		}
		for (; segment < ends[i]; segment++) {
			// Linking swaps no ends, so these are the ones it was made with.
			queueInsert(&queue, segments[segment].left, 0);
			if (queue.size > MAX_QUEUE_SIZE) fail(FAIL_QUEUE_FILL, 0, 0, 0, 0);
			queueInsert(&queue, segments[segment].right, 0);
			if (queue.size > MAX_QUEUE_SIZE) fail(FAIL_QUEUE_FILL, 0, 0, 0, 0);
		}
	}

	const u64 runaway = (u64)segmentsCount * (segmentsCount + RUNAWAY_FACTOR) +
						RUNAWAY_ALLOWANCE;
	sweptReserve(segmentsCount + (segmentsCount >> 3) + 16);
	for (u32 event = popEvent(); event; event = popEvent()) {
		if (queue.size > MAX_QUEUE_SIZE) fail(FAIL_QUEUE_SWEEP, 0, 0, 0, 0);
		if (sweptCount - 1 > MAX_SWEEPLINE_SEGMENTS)
			fail(FAIL_SEGMENTS, 0, 0, 0, 0);
		if (segmentsCount > runaway) fail(FAIL_RUNAWAY, 0, 0, 0, 0);
		sweep(event);
		for (u32 i = 1; i < freshEventsCount; i++)
			if (!events[freshEvents[i]].consumed)
				queueInsert(&queue, freshEvents[i], 0);
	}

	statesReserve(sweptCount + 16);
	coversReserve(sweptCount * 2 + 16);
	statesAdd();
	states[NOTHING_COVERED] = (State){0, 0, 0, 0};
	pendingReserve(256);
	scratchReserve(256);
	walkReserve(256);
	crossingsReserve(64);
	ringsOutReserve(64);
	ringEventsReserve(1024);
	joinRings();
	polygonsOutReserve(64);
	interiorsReserve(64);
	composePolygons();

	output = allocate(((usize)ringEventsCount * 2 + (usize)ringsOutCount * 3 +
					   (usize)polygonsOutCount + 8) * 8);
	const usize polygonsAt = written++;
	u32 polygonCount = 0;
	for (u32 i = 1; i < polygonsOutCount; i++) {
		const usize ringsAt = written++;
		if (!writeRing(polygonsOut[i].exterior)) {
			written = ringsAt;
			continue;
		}
		u32 ringCount = 1;
		for (u32 interior = polygonsOut[i].firstInterior; interior;
			 interior = interiors[interior].next)
			ringCount += writeRing(interiors[interior].ring);
		output[ringsAt] = ringCount;
		polygonCount++;
	}
	output[polygonsAt] = polygonCount;
	return output;
}

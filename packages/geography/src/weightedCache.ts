/**
 * Values by key, least recently used first, held up to a total weight. A
 * count alone bounds nothing when one value can be a thousand times the size
 * of another: a coastline against a ward, a national table against a council's.
 *
 * The newest value is kept whatever it weighs, so a value too heavy to share
 * the cache is still reused while requests keep asking for it.
 */
export class WeightedCache<Key, Value> {
	private readonly entries = new Map<Key, { value: Value; weight: number }>();
	private held = 0;
	private readonly maxWeight: number;

	constructor(maxWeight: number) {
		this.maxWeight = maxWeight;
	}

	get size() {
		return this.entries.size;
	}

	get weight() {
		return this.held;
	}

	keys() {
		return this.entries.keys();
	}

	get(key: Key): Value | undefined {
		const entry = this.entries.get(key);
		if (!entry) return undefined;
		this.entries.delete(key);
		this.entries.set(key, entry);
		return entry.value;
	}

	set(key: Key, value: Value, weight: number) {
		this.delete(key);
		this.entries.set(key, { value, weight });
		this.held += weight;
		for (const oldest of this.entries.keys()) {
			if (this.held <= this.maxWeight || oldest === key) break;
			this.delete(oldest);
		}
	}

	delete(key: Key) {
		const entry = this.entries.get(key);
		if (!entry) return;
		this.entries.delete(key);
		this.held -= entry.weight;
	}
}

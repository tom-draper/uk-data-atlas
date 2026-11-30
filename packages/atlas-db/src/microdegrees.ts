/**
 * WGS 84 coordinates that atlas.sqlite stores as whole microdegrees in an
 * INTEGER column, named with a `_microdegrees` suffix. A microdegree is about
 * 0.11 m, finer than the five decimal places (about 1.1 m) stored geometry is
 * rounded to. SQLite keeps a UK coordinate in 4 bytes this way, not the 8 of a
 * REAL.
 *
 * Writers turn degrees into microdegrees with `toMicrodegrees`, readers turn
 * them back with `fromMicrodegrees`, and SQL uses `microdegreesSql` where a
 * view shows degrees. Both decoders divide by the same double, so they give
 * the same value.
 */

/** Microdegrees in a degree. */
export const MICRODEGREES_PER_DEGREE = 1_000_000;

/**
 * `degrees` as whole microdegrees, to the nearest by default. Pass
 * `Math.floor` or `Math.ceil` to round a bound outward.
 */
export const toMicrodegrees = (
	degrees: number,
	round: (value: number) => number = Math.round,
): number => {
	if (!Number.isFinite(degrees))
		throw new Error(`Cannot store ${degrees} as microdegrees`);
	return round(degrees * MICRODEGREES_PER_DEGREE);
};

/** Degrees for a stored microdegree value. */
export const fromMicrodegrees = (microdegrees: number): number =>
	microdegrees / MICRODEGREES_PER_DEGREE;

/** A SQL expression giving degrees for the microdegrees in `expression`. */
export const microdegreesSql = (expression: string) =>
	`${expression} / ${MICRODEGREES_PER_DEGREE}.0`;

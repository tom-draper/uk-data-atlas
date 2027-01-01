/**
 * A code-only repair is safe only where the official geometries are identical.
 * Temple Newsam's December 2020 and December 2021 ward geometries are
 * identical, while Garforth & Swillington's are not and must stay on the
 * publisher's later code.
 */
export const HOUSE_PRICE_SERVED_WARD_CODES: ReadonlyMap<string, string> =
	new Map([
		["E05013831", "E05011412"], // Temple Newsam, December 2021 -> December 2020
	]);

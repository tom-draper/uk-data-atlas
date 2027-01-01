/**
 * Two Leeds wards the publisher lists under their December 2021 codes among
 * otherwise December 2020 ones. Each covers the same ground in both releases
 * under the Atlas's published 99% overlap rule: Temple Newsam's geometries are
 * identical, and Garforth & Swillington's overlap by 99.9%.
 */
export const HOUSE_PRICE_SERVED_WARD_CODES: ReadonlyMap<string, string> =
	new Map([
		["E05013830", "E05011393"], // Garforth & Swillington, December 2021 -> December 2020
		["E05013831", "E05011412"], // Temple Newsam, December 2021 -> December 2020
	]);

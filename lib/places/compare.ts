/** "/places/compare/E08000035-vs-E08000003", the lower code first. */
export const compareHref = (a: string, b: string) =>
	`/places/compare/${[a, b].sort().join("-vs-")}`;

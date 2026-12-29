/**
 * The subjects the download page compares councils on: how each is read from
 * the database, how it is written, and the sums the comparisons rest on. The
 * page reads its figures with the same queries it shows.
 */

export type SubjectId =
	| "degree"
	| "remain"
	| "homes"
	| "pay"
	| "life"
	| "gcse"
	| "remote"
	| "car"
	| "poverty"
	| "renting"
	| "claimants"
	| "density";

export interface Subject {
	/** As an axis or a menu names it. */
	label: string;
	/** As the fingerprint names it, where there is less room. */
	short: string;
	when: string;
	/** What a council high, or low, on this has: "more graduates". */
	more: string;
	less: string;
	format: (value: number) => string;
	/** Returns `area_code` and `value` for each council. */
	sql: string;
}

const COUNCILS = `geography = 'localAuthority'
  AND release = '2026-05-uk-bgc' AND area_code LIKE 'E%'`;

const figure = (measure: string, period: string, members?: string) =>
	`SELECT area_code, value FROM v_observation_default
WHERE ${COUNCILS}
  AND measure = '${measure}' AND period = '${period}'${
		members ? `\n  AND members = '${members}'` : ""
  }`;

/** One answer as a percentage of the total, or of the answers listed. */
const share = (
	dataset: string,
	measure: string,
	part: string,
	whole: readonly string[],
) =>
	`SELECT area_code, 100.0 * sum(iif(members = '${part}', value, 0))
  / sum(iif(members IN (${whole.map((members) => `'${members}'`).join(", ")}), value, 0)) AS value
FROM v_observation
WHERE ${COUNCILS}
  AND dataset = '${dataset}' AND measure = '${measure}'
GROUP BY area_code`;

const percent = (value: number) => `${Math.round(value)}%`;

export const SUBJECTS: Readonly<Record<SubjectId, Subject>> = {
	degree: {
		label: "Adults with a degree-level qualification",
		short: "Graduates",
		when: "2021 census",
		more: "more graduates",
		less: "fewer graduates",
		format: percent,
		sql: share(
			"qualification",
			"usual-residents-16-plus",
			"highest-qualification=level-4-plus",
			["highest-qualification=total"],
		),
	},
	remain: {
		label: "Voted Remain",
		short: "Remain vote",
		when: "2016",
		more: "a bigger Remain vote",
		less: "a smaller Remain vote",
		format: percent,
		sql: share("brexit", "referendum-votes", "referendum-answer=remain", [
			"referendum-answer=remain",
			"referendum-answer=leave",
		]),
	},
	homes: {
		label: "Home price to yearly pay",
		short: "Home price to pay",
		when: "2025",
		more: "less affordable homes",
		less: "more affordable homes",
		format: (value) => `${value.toFixed(1)}×`,
		sql: figure("house-price-to-earnings-ratio", "2025"),
	},
	pay: {
		label: "Typical yearly pay",
		short: "Yearly pay",
		when: "2025",
		more: "higher pay",
		less: "lower pay",
		format: (value) => `£${(value / 1000).toFixed(1)}k`,
		sql: figure(
			"gross-annual-pay",
			"2025",
			"pay-statistic=median; earnings-place=residence",
		),
	},
	life: {
		label: "Women's life expectancy",
		short: "Women's lifespan",
		when: "2022 to 2024",
		more: "longer lives",
		less: "shorter lives",
		format: (value) => `${value.toFixed(1)} years`,
		sql: figure("life-expectancy", "2022-2024", "sex=female"),
	},
	gcse: {
		label: "Pupils passing English and maths",
		short: "GCSE passes",
		when: "2024/25",
		more: "more pupils passing GCSEs",
		less: "fewer pupils passing GCSEs",
		format: percent,
		sql: figure("gcse-english-maths-grade-4", "2024/25"),
	},
	remote: {
		label: "Working from home",
		short: "Home working",
		when: "2021 census",
		more: "more home working",
		less: "less home working",
		format: percent,
		sql: share(
			"travel-to-work",
			"people-in-employment",
			"travel-method=home",
			["travel-method=total"],
		),
	},
	car: {
		label: "Driving to work",
		short: "Drive to work",
		when: "2021 census",
		more: "more driving to work",
		less: "less driving to work",
		format: percent,
		sql: share(
			"travel-to-work",
			"people-in-employment",
			"travel-method=car",
			["travel-method=total"],
		),
	},
	poverty: {
		label: "Children in low-income families",
		short: "Child poverty",
		when: "2024-25",
		more: "more children in low-income families",
		less: "fewer children in low-income families",
		format: percent,
		sql: figure("children-in-relative-low-income-rate", "2024-25"),
	},
	renting: {
		label: "Homes rented privately",
		short: "Private renting",
		when: "2021 census",
		more: "more private renting",
		less: "less private renting",
		format: percent,
		sql: share("housing-tenure", "households", "tenure=private-rented", [
			"tenure=total",
		]),
	},
	claimants: {
		label: "Claiming unemployment benefits",
		short: "Claimants",
		when: "October 2026",
		more: "more people claiming benefits",
		less: "fewer people claiming benefits",
		format: (value) => `${value.toFixed(1)}%`,
		sql: figure("claimant-rate", "2026-10"),
	},
	density: {
		label: "Residents per square kilometre",
		short: "Density",
		when: "2024",
		more: "more people per square kilometre",
		less: "fewer people per square kilometre",
		format: (value) => `${Math.round(value).toLocaleString("en-GB")}/km²`,
		// Land is held in hectares, a hundred to the square kilometre.
		sql: `SELECT area_code, 100 * sum(iif(measure = 'population', value, 0))
  / sum(iif(measure = 'area', value, 0)) AS value
FROM v_observation_default
WHERE ${COUNCILS} AND period = '2024'
  AND ((measure = 'population' AND members = 'sex=all')
    OR (measure = 'area' AND members = 'surface=land'))
GROUP BY area_code`,
	},
};

export const SUBJECT_IDS = Object.keys(SUBJECTS) as SubjectId[];

export interface Council {
	code: string;
	name: string;
	population: number;
	/** Kilometres east and north on the British National Grid. */
	at: readonly [number, number];
	/** One figure per entry of `SUBJECT_IDS`, null where none is held. */
	values: readonly (number | null)[];
}

export const figureOf = (council: Council, id: SubjectId) =>
	council.values[SUBJECT_IDS.indexOf(id)];

/** The questions the scatter plot starts from, as the two subjects each needs. */
export const HUNCHES: readonly {
	question: string;
	x: SubjectId;
	y: SubjectId;
}[] = [
	{
		question: "Did places with more graduates vote Remain?",
		x: "degree",
		y: "remain",
	},
	{
		question: "Are lives shorter where more children are poor?",
		x: "poverty",
		y: "life",
	},
	{
		question: "Does home working follow higher pay?",
		x: "pay",
		y: "remote",
	},
	{
		question: "Are lives shorter in crowded places?",
		x: "density",
		y: "life",
	},
];

const indented = (sql: string, by: string) => sql.replaceAll("\n", `\n${by}`);

export interface Point {
	council: Council;
	x: number;
	y: number;
}

/** The councils with a figure for both subjects. */
export const pointsOf = (
	councils: readonly Council[],
	x: SubjectId,
	y: SubjectId,
): Point[] =>
	councils.flatMap((council) => {
		const [across, up] = [figureOf(council, x), figureOf(council, y)];
		return across === null || up === null
			? []
			: [{ council, x: across, y: up }];
	});

export interface Fit {
	/** Pearson's correlation, from -1 to 1. */
	r: number;
	slope: number;
	intercept: number;
	/** The council furthest above or below the line. */
	exception: Council;
}

export const fitOf = (points: readonly Point[]): Fit => {
	const mean = (values: number[]) =>
		values.reduce((sum, value) => sum + value, 0) / values.length;
	const [mx, my] = [
		mean(points.map(({ x }) => x)),
		mean(points.map(({ y }) => y)),
	];
	let [xx, yy, xy] = [0, 0, 0];
	for (const { x, y } of points) {
		xx += (x - mx) ** 2;
		yy += (y - my) ** 2;
		xy += (x - mx) * (y - my);
	}
	const slope = xy / xx;
	const intercept = my - slope * mx;
	const miss = ({ x, y }: Point) => Math.abs(y - intercept - slope * x);
	return {
		r: xy / Math.sqrt(xx * yy),
		slope,
		intercept,
		exception: points.reduce((worst, point) =>
			miss(point) > miss(worst) ? point : worst,
		).council,
	};
};

export const connectionSql = (x: SubjectId, y: SubjectId) =>
	`WITH across AS (
  ${indented(SUBJECTS[x].sql, "  ")}
), up AS (
  ${indented(SUBJECTS[y].sql, "  ")}
)
SELECT area_code, across.value AS x, up.value AS y
FROM across JOIN up USING (area_code)
WHERE across.value IS NOT NULL AND up.value IS NOT NULL;`;

/** The subjects a council's fingerprint is drawn from, clockwise. */
export const FINGERPRINT: readonly SubjectId[] = [
	"density",
	"renting",
	"homes",
	"pay",
	"degree",
	"gcse",
	"life",
	"poverty",
];

/**
 * Where each council stands on each fingerprint subject, from 0 for the
 * lowest in England to 1 for the highest. Leaves out a council missing one.
 */
export const fingerprintsOf = (
	councils: readonly Council[],
): Map<string, readonly number[]> => {
	const ranks = FINGERPRINT.map((id) => {
		const values = councils
			.map((council) => figureOf(council, id))
			.filter((value) => value !== null)
			.sort((a, b) => a - b);
		const first = new Map<number, number>();
		values.forEach((value, index) => {
			if (!first.has(value)) first.set(value, index);
		});
		return (council: Council) => {
			const value = figureOf(council, id);
			return value === null
				? null
				: first.get(value)! / (values.length - 1);
		};
	});
	return new Map(
		councils.flatMap((council) => {
			const ranked = ranks.map((rank) => rank(council));
			return ranked.every((rank) => rank !== null)
				? [[council.code, ranked] as const]
				: [];
		}),
	);
};

export interface Match {
	code: string;
	/** The average gap between the two fingerprints, from 0 to 1. */
	gap: number;
}

export const matchesOf = (
	prints: ReadonlyMap<string, readonly number[]>,
	code: string,
	count = 5,
): Match[] => {
	const own = prints.get(code)!;
	return [...prints]
		.filter(([other]) => other !== code)
		.map(([other, print]) => ({
			code: other,
			gap:
				print.reduce(
					(sum, rank, index) => sum + Math.abs(rank - own[index]),
					0,
				) / own.length,
		}))
		.sort((a, b) => a.gap - b.gap)
		.slice(0, count);
};

export const matchSql = (code: string) =>
	`WITH figures AS (
${FINGERPRINT.map(
	(id) => `  SELECT '${id}' AS subject, * FROM (
    ${indented(SUBJECTS[id].sql, "    ")}
  )`,
).join("\n  UNION ALL\n")}
), ranked AS (
  SELECT subject, area_code,
    percent_rank() OVER (PARTITION BY subject ORDER BY value) AS standing
  FROM figures WHERE value IS NOT NULL
)
SELECT other.area_code, avg(abs(other.standing - own.standing)) AS gap
FROM ranked own JOIN ranked other USING (subject)
WHERE own.area_code = '${code}' AND other.area_code <> '${code}'
GROUP BY other.area_code HAVING count(*) = ${FINGERPRINT.length}
ORDER BY gap LIMIT 5;`;

/** Miles between the middles of two councils. */
export const milesBetween = (a: Council, b: Council) =>
	Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) / 1.609344;

import { existsSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { formatPeriod } from "@/lib/docs/catalogue";

const ATLAS = join(
	/* turbopackIgnore: true */ process.cwd(),
	"data/build/atlas.sqlite",
);

/** Regularly published datasets a reader will recognise. */
const SHOWN: Readonly<Record<string, string>> = {
	"claimant-count-history": "Claimant count",
	"council-tax": "Council tax",
	crime: "Recorded crime",
	"electric-vehicle-chargers": "Public EV chargers",
	homelessness: "Temporary accommodation",
	"housing-affordability": "House prices to earnings",
	"nhs-waiting": "NHS waiting times",
	"planning-applications": "Planning applications",
};

export interface LatestFigures {
	dataset: string;
	label: string;
	publisher: string;
	/** The newest period held, as a reader would say it. */
	period: string;
}

/** The newest published period of each dataset shown, or null with no build. */
export const readLatestFigures = (): LatestFigures[] | null => {
	if (!existsSync(ATLAS)) return null;
	const db = new DatabaseSync(ATLAS, { readOnly: true });
	try {
		const slugs = Object.keys(SHOWN);
		const rows = db
			.prepare(
				`SELECT dataset, period, publisher FROM (
				   SELECT c.dataset, c.period, c.period_end, src.publisher,
				     row_number() OVER (
				       PARTITION BY c.dataset ORDER BY c.period_end DESC
				     ) AS position
				   FROM v_coverage c
				   JOIN dataset d ON d.slug = c.dataset
				   JOIN source src ON src.id = d.source_id
				   WHERE c.method = 'published'
				     AND c.dataset IN (${slugs.map(() => "?").join(", ")})
				 ) WHERE position = 1 ORDER BY period_end DESC, dataset`,
			)
			.all(...slugs) as {
			dataset: string;
			period: string;
			publisher: string;
		}[];
		return rows.map(({ dataset, period, publisher }) => ({
			dataset,
			label: SHOWN[dataset],
			publisher,
			period: formatPeriod(period),
		}));
	} catch {
		return null;
	} finally {
		db.close();
	}
};

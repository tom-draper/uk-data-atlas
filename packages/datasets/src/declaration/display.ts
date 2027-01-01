import type { BoundaryType } from "../data/boundaries/catalog.ts";

/**
 * How the website shows a dataset, as data. The website builds the chart
 * card, map colouring, legend, measure toggle and default options from this,
 * so a dataset that fits needs no website code.
 */

/** A number's text. Each kind is written once, by the website. */
export type DisplayFormat =
	| {
			kind: "decimal";
			digits: number;
			prefix?: string;
			/** Text after the number, such as `%`. */
			suffix?: string;
	  }
	| {
			/** A whole number with thousands separators. */
			kind: "count";
			locale?: string;
			/** Round to a whole number first. */
			round?: true;
			/** Always write this many decimal places, grouped like the rest. */
			digits?: number;
			/** Multiply the value first, where the source is in thousands. */
			scale?: number;
			prefix?: string;
			suffix?: string;
	  }
	| { kind: "compact"; suffix?: string }
	| {
			/**
			 * A rank out of `of`, where a low value is the most deprived but is
			 * drawn at the high end of the scale: written as "Most deprived",
			 * "Least deprived" or "Rank n".
			 */
			kind: "rank";
			of: number;
	  }
	| {
			/**
			 * A sum of money in millions, written as `£1.2bn` from a thousand
			 * million up and `£340m` below.
			 */
			kind: "millions";
			prefix?: string;
			suffix?: string;
	  }
	| {
			/** A value in whole thousands, written as `£250k`. */
			kind: "thousands";
			prefix?: string;
			suffix?: string;
	  };

/** How a measure's headline value is drawn on the shared chart card. */
export type DisplayMeasureCard = {
	/** The unit shown under the headline value. */
	unit?: string;
	prefix?: string;
	/** Decimal places of the headline value. */
	digits?: number;
	/** Writes the headline value, replacing `prefix` and `digits`. */
	format?: DisplayFormat;
	/**
	 * Where the headline value comes from, when it is not the measure's own
	 * field. A card also draws an aggregate, which may hold fewer fields than a
	 * record does.
	 */
	field?: DisplayField;
	/** The value that fills the card's bar. */
	maximum: number;
	/** Replaces the card's heading for this measure. */
	heading?: string;
	/** Replaces the card's period for this measure. */
	period?: string;
	/** A fixed note under the headline for this measure. */
	note?: string;
	/** A note from another field of the record, for this measure only. */
	secondary?: { field: string; format: DisplayFormat; versus?: string };
	/** Treat a value of zero as missing, where the source writes zero for "not attributed". */
	zeroIsMissing?: true;
};

/**
 * Where a measure's value comes from in a record: a field's path, `of` as a
 * percentage of `over`, or `amount` apportioned to the share `part` is of
 * `whole` (`amount × part ÷ whole`), such as a rate for the whole area applied
 * to one part of it. An apportioned part of nothing is zero when the part is
 * zero, and missing otherwise. `mean` is the plain mean of several fields,
 * missing unless every one exists.
 */
export type DisplayField =
	| string
	| { share: { of: string; over: string } }
	| { apportion: { amount: string; part: string; whole: string } }
	| { mean: readonly string[] };

/** One way to read the dataset, shown as a choice when there is more than one. */
export type DisplayMeasure = {
	/** Stored in the URL and map options; the first measure is the default. */
	id: string;
	/** The choice's label. */
	label: string;
	/**
	 * Where the value comes from: the path of a record field, or a share of
	 * one field over another, as a percentage.
	 */
	field: DisplayField;
	/** The colour range the map starts with. */
	colorRange: { min: number; max: number };
	/**
	 * Colour the map over the lowest and highest value in the dataset, not the
	 * range above, which then only starts the range control.
	 */
	rangeFromData?: true;
	/** The legend's full range and the text of its labels. */
	legend: { min: number; max: number; format: DisplayFormat };
	/** Needed when the dataset is drawn by the shared chart card. */
	card?: DisplayMeasureCard;
	/**
	 * Set to false where a low value should take the low end of the colour
	 * scale, as for a rank. The first measure decides for the dataset.
	 */
	invertColor?: false;
};

/** A small labelled figure drawn beside the headline of a pill card. */
export type DisplayPill = {
	label: string;
	/** The record field the figure reads. */
	field: string;
	unit: string;
	/** Decimal places of the figure. */
	digits: number;
};

export type DisplayCard = {
	heading: string;
	/** Shown in brackets after the heading; defaults to the dataset's year. */
	period?: string;
	/** The source and method note shown as the card's tooltip. */
	source: string;
	/** The nations the source covers, when the compiled dataset does not say. */
	coverage?: string;
	/**
	 * A note under the headline, from another field of the record. With
	 * `versus`, the note reads `field vs versus`, and is omitted unless both exist.
	 */
	secondary?: { field: string; format: DisplayFormat; versus?: string };
	/** Small figures beside the headline, for the `pills` layout. */
	pills?: DisplayPill[];
	/** A fixed note beside the value. */
	secondaryText?: string;
	/** Leave out the fixed note when this record field is true, as on an average. */
	secondaryHiddenWhen?: string;
	/** Use a hovered map record when no matching area record is available. */
	hoverRecord?: boolean;
	/**
	 * For a dataset held by LSOA: a ward or local authority shows its
	 * authority's LSOAs combined by the dataset's aggregation, not one record.
	 */
	summariseLsoas?: "localAuthority";
	/** Keep the card on this measure when the map switches measures. */
	fixedMeasure?: string;
	/** How the card looks, where it differs from the standard card. */
	appearance?: {
		/** The decorative background the income chart also uses. */
		background?: "income";
		/**
		 * Centres the headline value without a bar or note (`centered`), or
		 * draws the headline beside the card's `pills` instead of a bar (`pills`).
		 */
		layout?: "centered" | "pills";
		/** A fixed highlight colour, instead of the map's colour scale. */
		accent?: string;
	};
};

/**
 * Where a card's measures are published when that is not the dataset's own
 * declared dataset id or boundary year, which the measures are otherwise
 * matched against exactly.
 */
export type DisplayRelease = {
	datasetId?: string;
	geography?: string;
	boundaryYear?: number;
};

/**
 * A measure a history card reads: its id, or its id with the member of each
 * dimension to read where the total or default member is not the one wanted.
 */
export type DisplaySeriesMeasure =
	string | { measure: string; dimensions: Record<string, string[]> };

/** A period from which the series is not directly comparable with the periods before it. */
export type DisplaySeriesBreak = {
	/** The first period after the break. */
	period: string;
	/** What changed, for the card's note. */
	label: string;
};

/**
 * A history card: one area's latest value over a line of the periods before
 * it, read from the statistics of a measure. Drawn by the shared series card
 * so a dataset with a history needs no chart component of its own.
 */
export type DisplaySeries = {
	heading: string;
	/** Shown in brackets after the heading. */
	period: string;
	/** The source and method note shown as the card's tooltip. */
	source: string;
	/** The card's highlight colour. */
	accent: string;
	/** The line's colour; the accent when absent. */
	line?: string;
	/** The measure to draw for each of the dataset's measures, by id. */
	measures: Record<string, DisplaySeriesMeasure>;
	/**
	 * For a measure that is a percentage rate, the measure of the people it
	 * counts, keyed by the rate's measure id, so the card can combine areas:
	 * rates cannot be averaged, but each area's count over its rate gives the
	 * base the rate is of. Without it a rate shows nothing until an area is
	 * chosen.
	 */
	countOf?: Record<string, DisplaySeriesMeasure>;
	/**
	 * For a measure that is a mean, the measure of what it is taken over, keyed
	 * by the mean's measure id, so the card weights each area by it. Used in
	 * place of `combine`.
	 */
	weightOf?: Record<string, string>;
	/** Where the series breaks, marked on the line. */
	breaks?: DisplaySeriesBreak[];
	/**
	 * How the areas in scope combine before one is chosen. Absent, a measure
	 * that adds up is summed; `mean` takes each area's value once, for a
	 * measure such as a price that cannot be added up.
	 */
	combine?: "mean";
	/** A heading for each of the dataset's measures, by id, where it differs from `heading`. */
	headings?: Record<string, string>;
	/** Where the measures are published, where that is not the dataset's own boundary. */
	release?: DisplayRelease;
};

/**
 * A breakdown card: one area's total split into parts, read from the
 * statistics of a measure by the members of one of its dimensions. Drawn by
 * the shared breakdown chart so a dataset that splits a total needs no chart
 * component of its own.
 */
export type DisplayBreakdown = {
	heading: string;
	/** Shown in brackets after the heading. */
	period: string;
	/** The source and method note shown as the card's tooltip. */
	source: string;
	/** The nations the source covers. */
	coverage?: string;
	/** The measure whose rows are split. */
	measure: string;
	/** The slug of the dimension the total splits across. */
	dimension: string;
	/**
	 * The code of the member that is the total, the denominator of every
	 * share. Absent, the total is the sum of the parts.
	 */
	total?: string;
	/** The parts, in the order they are drawn. */
	parts: readonly {
		/** The member's code in the dimension. */
		code: string;
		color: string;
		/** Shorter wording than the member's own label, where the key is tight. */
		label?: string;
	}[];
	/** The code of the part whose colour highlights the card; absent, the largest. */
	accent?: string;
	/** Draw the largest part first, rather than in the declared order. */
	order?: "largest";
};

/**
 * A card of bars on one shared scale, one for each member of a dimension of a
 * measure, read from the statistics. Drawn by the shared bars chart, with
 * `component` set to `@/components/measures/MeasureBarsChart`. A dataset of
 * several editions, such as life expectancy and healthy life expectancy,
 * names the measure each edition's bars read; the first edition is shown first.
 */
export type DisplayBars = {
	heading: string;
	/** The measure to read for each edition of the dataset, by the edition's id. */
	measures: Record<string, string>;
	/** The map view each edition selects when the card is clicked, where it has one. */
	views?: Record<string, string>;
	/** The slug of the dimension whose members each get a bar. */
	dimension: string;
	/** The members drawn, in order, with the short label beside each bar. */
	bars: readonly { code: string; label: string }[];
	/** How areas combine before one is chosen: added up, or a plain mean. */
	combine: "sum" | "mean";
	/** Pale to deep, the colours a bar runs through from the scale's low to its high. */
	ramp: { low: string; high: string };
	/** Decimal places of each value. */
	digits: number;
	/** Where the measures are published, where that is not the dataset's own boundary. */
	release?: DisplayRelease;
	/** A different release for a particular edition, keyed by edition id. */
	releases?: Record<string, DisplayRelease>;
};

/**
 * The card of a national deprivation index. One small area shows its own rank
 * or score and decile; any larger area is summarised by its share in the most
 * deprived tenth, or by its average score where the index publishes scores.
 * Drawn by the shared deprivation chart, with `component` set to
 * `@/components/measures/MeasureDeprivationChart`.
 */
export type DisplayDeprivation = {
	/** Short name shown in the heading, such as "IMD". */
	label: string;
	region: string;
	attribution: string;
	/** What one small area shows beneath its decile: its rank or its score. */
	metric: "rank" | "score";
	/** Highest value in this fixed release, which normalises the bar. */
	metricMaximum: number;
	/** What the index calls its small areas, such as "LSOAs". */
	areaNoun: string;
	/** The index's small-area geography, as a selected area's type. */
	areaType: "lsoa" | "superOutputArea" | "dataZone";
	/** The compiled dataset field holding each authority's summary. */
	summaryField: string;
	/** The record field behind `metric`. */
	metricField: string;
	/** The record field holding the published decile, where there is one. */
	decileField?: string;
	/**
	 * Measures after the first are domain scores, read from a small area's
	 * record or from its summary's `domainScores`.
	 */
	domains?: { attribution: string };
	/**
	 * Earlier editions held in the same payload, each shown on a card of its
	 * own as its position in its own year. They are never drawn as a trend,
	 * since each edition ranks its areas against each other at the time.
	 */
	earlierEditions?: DisplayDeprivationEditions;
};

/**
 * The earlier editions of a deprivation index. A small area is matched to an
 * earlier edition only by an identical code: a statistical geography keeps its
 * code only while its boundary is unchanged, so a split, merged or redrawn
 * area has no match. A larger area shows only the edition's published share
 * of its small areas in the most deprived tenth.
 */
export type DisplayDeprivationEditions = {
	/** The record field holding each small area's published rank. */
	rankField: string;
	/** Each earlier edition with how many small areas it ranks and its source. */
	editions: { year: number; areaCount: number; attribution: string }[];
};

/**
 * A figure worked out from a record of people counted by age and sex. Each is
 * written once, by the website: `total` is everyone, `medianAge` the age half
 * of them are under, and `genderBalance` the surplus of males over females as
 * a share of females.
 */
export type DisplayComputed = "total" | "medianAge" | "genderBalance";

/**
 * How a dataset reads in a table of its areas ranked: what the value column
 * measures, and its format where the map's card or legend format is too
 * coarse for a table.
 */
export type DisplayRanking = {
	/** Where the dataset's name does not say; the name is used without it. */
	label?: string;
	format?: DisplayFormat;
};

/**
 * One way a map colours a dataset whose several views each have a chart of
 * their own, chosen by the `view` in a link. The website draws the fill, the
 * legend and the colour range control from it.
 */
export type DisplayMapView = {
	/** The `view` in a link that selects it. */
	id: string;
	/** The name of this view's map as people search for it, on its atlas page. */
	name: string;
	/** The figure each area is coloured by. */
	value: {
		computed: DisplayComputed;
		/** Divide by the area's size in square kilometres. */
		perSquareKm?: true;
	};
	/** The map options group holding the colour range the visitor adjusts. */
	optionsKey: string;
	/** The colour range the map starts with. */
	colorRange: { min: number; max: number };
	/** The full range the legend's colour range control can span. */
	legend: { min: number; max: number };
	/** Colour about zero, from one end to the other, not along the theme's ramp. */
	palette?: "gender";
	/** How this view reads in a ranking, instead of the dataset's own. */
	ranking?: DisplayRanking;
};

/** Combining records over the areas a place is made of. */
export type DisplayAggregation = {
	scope: BoundaryType | "any";
	/** Count an area once however many boundary features carry its code. */
	distinct?: true;
	/** Pure, so a worker can run it. Returns null when no record counts. */
	aggregate: (records: never[]) => unknown;
};

export type DatasetDisplay = {
	/** The chart's label in the data list. */
	label: string;
	/** The edition shown first. */
	year: number;
	/**
	 * The shared chart card. Absent when `component` draws the chart, which a
	 * dataset needs only when its chart is more than one headline value.
	 */
	card?: DisplayCard;
	/**
	 * The website module of a chart component of its own, such as
	 * `@/components/datasets/infrastructure/digital-connectivity/broadband/BroadbandChart`.
	 */
	component?: string;
	/**
	 * The history card, with `component` set to the shared series chart,
	 * `@/components/measures/MeasureSeriesChart`.
	 */
	series?: DisplaySeries;
	/**
	 * The breakdown card, with `component` set to the shared breakdown chart,
	 * `@/components/measures/MeasureBreakdownChart`.
	 */
	breakdown?: DisplayBreakdown;
	/** The bars card, with `component` set to the shared bars chart. */
	bars?: DisplayBars;
	/** The deprivation card, with `component` set to the shared deprivation chart. */
	deprivation?: DisplayDeprivation;
	/**
	 * Name of a compiled dataset field mapping an area code to the key of the
	 * record that describes it, for a dataset published for larger areas than
	 * the map's, such as NHS boards. Absent, records are keyed by area code.
	 */
	recordsVia?: string;
	/** Never empty; the first is the default. */
	measures: readonly [DisplayMeasure, ...DisplayMeasure[]];
	aggregation: DisplayAggregation;
};

/**
 * A dataset that splits its people into groups, mapped by the largest group
 * in each area or by one group's share, with a legend that isolates or
 * crosses out groups. The record shape is `data[area][parent][group]`, each
 * group holding `population`, and `results[area]` names the largest group.
 * The website draws the map, legend, link options and breakdown card from it.
 */
export type DisplayCategories = {
	/** The chart's label in the data list. */
	label: string;
	/** The edition shown first. */
	year: number;
	/** Each group's colour, by its name; groups without one are grey. */
	colors: Readonly<Record<string, string>>;
	/** The breakdown card, drawn by the shared breakdown chart. */
	breakdown: DisplayBreakdown;
};

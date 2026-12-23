export type AreaSourceAdapter = {
	source: {
		geography: string;
		boundaryRelease: string;
	};
	filter: {
		property: string;
		startsWith: string;
	};
};

export type AreaRecord = {
	code: string;
	name: string;
	aliases?: string[];
};

export type AreaReleaseArtifact = {
	schemaVersion: 1;
	contentHash: string;
	geography: string;
	boundaryRelease: string;
	codeProperty: string;
	nameProperty: string;
	derivedFrom?: AreaSourceAdapter;
	areas: AreaRecord[];
};

type AvailableAreaRelease = {
	id: string;
	geography: string;
	status: "available";
	recordCount: number;
	artifact: string;
	contentHash: string;
	codeProperty: string;
	nameProperty: string;
	derivedFrom?: AreaSourceAdapter;
};

export type UnavailableAreaRelease = {
	id: string;
	geography: string;
	status: "not-compiled";
	reason: string;
};

export type AreaInventory = {
	schemaVersion: 1;
	contentHash: string;
	boundaryRegistryHash: string;
	releases: Array<AvailableAreaRelease | UnavailableAreaRelease>;
};

export type ReleaseAreaCodes = Pick<
	ReadonlySet<string>,
	"keys" | "has" | "size"
>;

export type AreaLookup = Map<string, Map<string, AreaRecord>> & {
	codesForRelease?: (key: string) => ReleaseAreaCodes | undefined;
	/** `areaRecordsOf` read without parsing the releases themselves. */
	recordsOf?: (code: string) => Map<string, AreaRecord>;
};

/**
 * The releases of every geography that hold a code, in the lookup's order, and
 * its record in each. Asking each release in turn parses all of them.
 */
export const areaRecordsOf = (
	lookup: AreaLookup,
	code: string,
): Map<string, AreaRecord> => {
	if (lookup.recordsOf) return lookup.recordsOf(code);
	const found = new Map<string, AreaRecord>();
	for (const [key, areas] of lookup) {
		const area = areas.get(code);
		if (area) found.set(key, area);
	}
	return found;
};

export const releaseAreaCodes = (
	lookup: AreaLookup | undefined,
	key: string,
) => (lookup?.codesForRelease ? lookup.codesForRelease(key) : lookup?.get(key));

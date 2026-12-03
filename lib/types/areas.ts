// lib/types/areas.ts
import {
	type LocalElectionWardData,
	type GeneralElectionConstituencyData,
	type LocalAuthorityData,
	type RegionalGdpAreaData,
} from "@uk-data-atlas/datasets";

type LsoaAreaData = {
	lsoaCode?: string;
	lsoaName?: string;
	ladCode?: string;
	ladName?: string;
};

type AreaMap = {
	ward: LocalElectionWardData;
	constituency: GeneralElectionConstituencyData;
	localAuthority: LocalAuthorityData;
	lsoa: LsoaAreaData;
	dataZone: null;
	superOutputArea: null;
	countyAndUnitaryAuthority: null;
	itl1: RegionalGdpAreaData;
	itl2: RegionalGdpAreaData;
	itl3: RegionalGdpAreaData;
};

export type ItlBoundary = "itl1" | "itl2" | "itl3";

export const isItlBoundary = (type: string): type is ItlBoundary =>
	type === "itl1" || type === "itl2" || type === "itl3";

type AreaSelection<K extends keyof AreaMap> = {
	type: K;
	code: string;
	name: string;
	data: AreaMap[K] | null;
	/** The vintage the area was picked from, for matching across years. */
	boundaryYear?: number;
};

export type SelectedLocalAuthority = AreaSelection<"localAuthority">;

export type SelectedArea = {
	[K in keyof AreaMap]: AreaSelection<K> &
		(K extends ItlBoundary
			? { localAuthority?: SelectedLocalAuthority }
			: object);
}[keyof AreaMap];

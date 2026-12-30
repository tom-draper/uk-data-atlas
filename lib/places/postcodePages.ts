/** A postcode, or the start of one, as typed: "ls6 1aa", "ls6 1" or "ls6". */
export function parsePostcode(query: string) {
	const match = /^([a-z]{1,2}\d[a-z\d]?)(?:\s*(\d)([a-z]{2})?)?$/i.exec(
		query.trim(),
	);
	if (!match) return undefined;
	return {
		district: match[1]!.toUpperCase(),
		sector: match[2],
		unit: match[3]?.toUpperCase(),
	};
}

/** A parsed postcode as it is written, "LS6 1AA". */
export const writtenPostcode = ({
	district,
	sector = "",
	unit = "",
}: NonNullable<ReturnType<typeof parsePostcode>>) =>
	`${district} ${sector}${unit}`.trim();

/**
 * The postcode pages a query names, most specific first: "ls6 1aa" or
 * "ls6 1" gives the LS6 1 sector and the LS6 district, "ls6" the district.
 */
export function postcodePages(query: string) {
	const postcode = parsePostcode(query);
	if (!postcode) return [];
	const { district, sector, unit } = postcode;
	return [
		...(sector && unit
			? [
					{
						label: `The ${district} ${sector}${unit} postcode`,
						href: `/places/postcodes/${district}/${sector}${unit}`,
					},
				]
			: []),
		...(sector
			? [
					{
						label: `The ${district} ${sector} postcode sector`,
						href: `/places/postcodes/${district}/${sector}`,
					},
				]
			: []),
		{
			label: `The ${district} postcode district`,
			href: `/places/postcodes/${district}`,
		},
	];
}

import { DocPage, EndpointRef, H2, List, P } from "@/components/docs/Content";
import { docsMetadata } from "@/lib/docs/metadata";

export const metadata = docsMetadata(
	"Atlas releases",
	"How the UK Data Atlas API identifies the data behind each response, how to tell when it has changed, and how to keep a copy.",
	"/docs/v1/concepts/releases",
);

export default function ReleasesPage() {
	return (
		<DocPage
			href="/docs/v1/concepts/releases"
			eyebrow="Concepts"
			title="Atlas releases"
			lede="Everything behind the API, from datasets and boundaries to crosswalks, is built together into one release with its own id. The id tells you which data an answer came from, and when that data has changed."
			toc={[
				{ id: "what", title: "What a release is" },
				{ id: "why", title: "Why it matters" },
				{ id: "availability", title: "Keeping a copy" },
				{ id: "endpoints", title: "Useful endpoints" },
			]}
		>
			<H2 id="what">What a release is</H2>
			<P>
				A release's id is a fingerprint of its files, like
				`sha256:a1d2505a…`. Change any value, boundary or crosswalk and
				the id changes too. Every response includes the release that
				produced it, as `atlasRelease` and in the `Atlas-Release`
				header.
			</P>

			<H2 id="why">Why it matters</H2>
			<List
				items={[
					"**Consistency.** If two responses share an `atlasRelease`, they came from exactly the same data.",
					"**Provenance.** Record the release alongside a chart or report, so you can tell later whether the data behind it has changed since.",
					"**Knowing when to update.** While the release stays the same, nothing you've already fetched has changed.",
				]}
			/>

			<H2 id="availability">Keeping a copy</H2>
			<P>
				The API only serves the current release. New data or a
				correction replaces it, and earlier releases can't be asked for
				again. If you need to reproduce a result exactly, save the
				responses you used, or take a [bulk download](/docs/v1/formats),
				and store the release id with them.
			</P>

			<H2 id="endpoints">Useful endpoints</H2>
			<EndpointRef id="getAtlasRelease" />
		</DocPage>
	);
}

import { DocPage, H2, List, P } from "@/components/docs/Content";
import { CHANGELOG } from "@/lib/docs/content/changelog";
import { docsMetadata } from "@/lib/docs/metadata";

export const metadata = docsMetadata(
	"Changelog",
	"Changes to the UK Data Atlas API that clients might notice, newest first, with breaking changes marked.",
	"/docs/v1/changelog",
);

const DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "long",
	year: "numeric",
	timeZone: "UTC",
});

/**
 * Several entries can share a day. Counting from the oldest keeps a link to an
 * entry right when another is added that day.
 */
const ENTRIES = CHANGELOG.map((entry, index) => {
	const earlier = CHANGELOG.slice(index + 1).filter(
		({ date }) => date === entry.date,
	).length;
	return {
		...entry,
		id: earlier ? `${entry.date}-${earlier + 1}` : entry.date,
	};
});

export default function ChangelogPage() {
	return (
		<DocPage
			href="/docs/v1/changelog"
			eyebrow="Get started"
			title="Changelog"
			lede="Changes to the API that you might notice, newest first. During early access some will break existing requests, and those are marked. An entry may name the `atlas-release` id of the build that first carried it, the id every response sends in its `atlas-release` header."
			toc={ENTRIES.map((entry) => ({
				id: entry.id,
				title: entry.title,
			}))}
		>
			{ENTRIES.map((entry) => (
				<section key={entry.id}>
					<H2 id={entry.id}>{entry.title}</H2>
					<P>
						{`${DATE_FORMAT.format(new Date(entry.date))}${entry.breaking ? ". **Breaking.**" : ""}${entry.release ? `. Release \`${entry.release}\`` : ""}`}
					</P>
					<List items={entry.changes} />
				</section>
			))}
		</DocPage>
	);
}

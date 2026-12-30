import { CardGrid, DocPage, H2, LinkCard, P } from "@/components/docs/Content";
import { docsMetadata } from "@/lib/docs/metadata";
import { GUIDE_GROUPS, GUIDES_HREF } from "@/lib/docs/navigation";

export const metadata = docsMetadata(
	"Guides",
	"Step-by-step guides to the UK Data Atlas API: work with your own data, look up places, draw maps and trends, and write local briefings.",
	GUIDES_HREF,
);

export default function GuidesPage() {
	return (
		<DocPage
			href={GUIDES_HREF}
			eyebrow="Guides"
			title="Guides"
			lede="Each guide takes one job from start to finish, with requests you can copy and the answers they give."
			toc={GUIDE_GROUPS.map(({ id, title }) => ({ id, title }))}
		>
			{GUIDE_GROUPS.map((group) => (
				<section key={group.id}>
					<H2 id={group.id}>{group.title}</H2>
					<CardGrid>
						{group.guides.map(({ href, title, summary }) => (
							<LinkCard key={href} href={href} title={title}>
								{summary}
							</LinkCard>
						))}
					</CardGrid>
				</section>
			))}
			<P>
				Just need one request? See [Which endpoint do I
				need?](/docs/v1/which-endpoint)
			</P>
		</DocPage>
	);
}

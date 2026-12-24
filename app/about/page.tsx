import type { Metadata } from "next";
import Navigation from "@/components/navigation/Navigation";
import { SectionHeading, Sheet } from "@/components/docs/Page";
import { TextLink } from "@/components/docs/Prose";
import {
	CONTACT_EMAIL,
	pageMetadata,
	REPOSITORY_URL,
	SITE_NAME,
} from "@/lib/site";

export const metadata: Metadata = pageMetadata({
	subject: "About",
	description:
		"What the UK Data Atlas is, where its figures come from, how they are prepared and how to get in touch.",
	path: "/about",
});

export default function AboutPage() {
	return (
		<div className="min-h-screen bg-page text-slate-700">
			<Navigation />
			<main className="mx-auto max-w-[1480px] px-3 sm:px-4">
				<Sheet>
					<div className="max-w-[760px] text-[16px] leading-[1.7] text-slate-600">
						<h1 className="text-[32px] leading-[1.15] font-semibold tracking-tight text-slate-900 sm:text-[38px]">
							About
						</h1>
						<p className="mt-4 text-[17px]">
							{SITE_NAME} brings official statistics for the UK
							together in one place, so you can look up an area,
							see it on a map and compare it with others.
						</p>
						<p className="mt-4">
							It is an independent project. It is not part of any
							government department.
						</p>

						<section className="mt-10">
							<SectionHeading id="data">
								Where the figures come from
							</SectionHeading>
							<p>
								Official publishers, such as the Office for
								National Statistics, government departments and
								the UK Parliament. Each{" "}
								<TextLink href="/datasets">dataset</TextLink>{" "}
								lists its source, dates and licence.
							</p>
							<p className="mt-4">
								Areas change over time, so some figures are
								converted from the boundaries they were
								published on to newer ones. Converted figures
								are estimates.
							</p>
						</section>

						<section className="mt-10">
							<SectionHeading id="reuse">
								Using the data
							</SectionHeading>
							<p>
								You can get the data through the{" "}
								<TextLink href="/docs/v1">API</TextLink> or as{" "}
								<TextLink href="/download">files</TextLink>.
								Each dataset keeps its publisher&apos;s licence.
								The code is open source on{" "}
								<TextLink href={REPOSITORY_URL}>
									GitHub
								</TextLink>
								.
							</p>
						</section>

						<section className="mt-10">
							<SectionHeading id="contact">
								Contact
							</SectionHeading>
							<p>
								For questions, corrections or ideas, email{" "}
								<TextLink href={`mailto:${CONTACT_EMAIL}`}>
									{CONTACT_EMAIL}
								</TextLink>
								. You can also report a problem on{" "}
								<TextLink href={`${REPOSITORY_URL}/issues`}>
									GitHub
								</TextLink>
								.
							</p>
						</section>
					</div>
				</Sheet>
			</main>
		</div>
	);
}

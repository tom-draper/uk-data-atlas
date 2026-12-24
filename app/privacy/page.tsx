import type { Metadata } from "next";
import Navigation from "@/components/navigation/Navigation";
import { SectionHeading, Sheet } from "@/components/docs/Page";
import { TextLink } from "@/components/docs/Prose";
import { CONTACT_EMAIL, pageMetadata, SITE_NAME } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
	subject: "Privacy",
	description:
		"What the UK Data Atlas does and does not record when you use the website, the interactive map, the data tools and the API.",
	path: "/privacy",
});

export default function PrivacyPage() {
	return (
		<div className="min-h-screen bg-page text-slate-700">
			<Navigation />
			<main className="mx-auto max-w-[1480px] px-3 sm:px-4">
				<Sheet>
					<div className="max-w-[760px] text-[16px] leading-[1.7] text-slate-600">
						<h1 className="text-[32px] leading-[1.15] font-semibold tracking-tight text-slate-900 sm:text-[38px]">
							Privacy
						</h1>
						<p className="mt-4 text-[17px]">
							{SITE_NAME} has no accounts, adverts, analytics or
							tracking cookies.
						</p>
						<p className="mt-4">
							Tom Draper runs the site and is responsible for any
							personal data it handles. Email{" "}
							<TextLink href={`mailto:${CONTACT_EMAIL}`}>
								{CONTACT_EMAIL}
							</TextLink>
							.
						</p>

						<section className="mt-10">
							<SectionHeading id="browser">
								Saved in your browser
							</SectionHeading>
							<p>
								Your choice of light or dark mode, the charts
								you show on the map and the code language you
								pick in the API docs. These stay on your device.
								Clearing your browser&apos;s site data removes
								them.
							</p>
						</section>

						<section className="mt-10">
							<SectionHeading id="logs">
								Server logs
							</SectionHeading>
							<p>
								The website&apos;s server logs each request:
								your IP address, the page, the time and your
								browser type. The logs are used to keep the site
								secure and fix faults, which is a legitimate
								interest under UK data protection law.
							</p>
							<p className="mt-4">
								The API&apos;s request log leaves out IP
								addresses and what was asked for. The API uses
								your IP address to limit how many requests one
								person can make, and holds it only in memory.
							</p>
						</section>

						<section className="mt-10">
							<SectionHeading id="fix">
								Files you check
							</SectionHeading>
							<p>
								<TextLink href="/fix">Fix your data</TextLink>{" "}
								reads your file in your browser. Only the
								columns it needs to check or convert are sent to
								our API, which doesn&apos;t store them.
							</p>
						</section>

						<section className="mt-10">
							<SectionHeading id="others">
								Other companies
							</SectionHeading>
							<p>
								The background of the interactive maps comes
								from CARTO, so CARTO receives your IP address
								when you open one. See{" "}
								<TextLink href="https://carto.com/privacy">
									CARTO&apos;s privacy notice
								</TextLink>
								.
							</p>
						</section>

						<section className="mt-10">
							<SectionHeading id="rights">
								Your rights
							</SectionHeading>
							<p>
								You can ask what is held about you, or ask for
								it to be corrected or deleted, by emailing{" "}
								<TextLink href={`mailto:${CONTACT_EMAIL}`}>
									{CONTACT_EMAIL}
								</TextLink>
								. You can also complain to the{" "}
								<TextLink href="https://ico.org.uk/make-a-complaint/">
									Information Commissioner&apos;s Office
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

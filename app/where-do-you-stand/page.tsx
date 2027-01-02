import type { Metadata } from "next";
import { Eyebrow, Sheet } from "@/components/docs/Page";
import SunlitBackdrop from "@/components/docs/SunlitBackdrop";
import Navigation from "@/components/navigation/Navigation";
import Answers from "@/components/standing/Answers";
import StandingExplorer from "@/components/standing/StandingExplorer";
import { pageMetadata } from "@/lib/site";
import { readView, sharePath, STANDING_PATH } from "@/lib/standing/view";
import { ageHeadline, payHeadline } from "@/lib/standing/words";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function readAddress(searchParams: SearchParams) {
	const params = await searchParams;
	return readView({
		get: (name) => [params[name]].flat()[0] ?? null,
	});
}

export async function generateMetadata({
	searchParams,
}: {
	searchParams: SearchParams;
}): Promise<Metadata> {
	const { view, answered } = await readAddress(searchParams);
	return pageMetadata({
		subject: "Where do you stand? UK salary and wealth percentiles by age",
		description: answered
			? `${payHeadline(view)} ${ageHeadline(view)}`
			: "See how your salary compares with other UK employees and people your age, and how your household's wealth compares, from official figures.",
		path: STANDING_PATH,
	});
}

export default async function WhereDoYouStandPage({
	searchParams,
}: {
	searchParams: SearchParams;
}) {
	const { view, answered } = await readAddress(searchParams);
	return (
		<div className="relative min-h-screen text-slate-700">
			<SunlitBackdrop />
			<div className="relative z-10">
				<Navigation />
				<main className="mx-auto max-w-[1480px] px-3 sm:px-4">
					<Sheet>
						<div className="max-w-[1240px]">
							<Eyebrow>Tools</Eyebrow>
							<h1 className="text-[32px] leading-[1.15] font-semibold tracking-tight text-slate-900 sm:text-[38px]">
								Where do you stand?
							</h1>
							<p className="mt-4 max-w-[760px] text-[17px] leading-[1.7] text-slate-600">
								See how your pay and wealth compare with
								everyone else&apos;s.
							</p>
							<div className="mt-7">
								<StandingExplorer
									// Following a link to other figures starts again.
									key={`${answered}${sharePath(view)}`}
									initial={view}
									answered={answered}
								/>
							</div>
							<Answers />
						</div>
					</Sheet>
				</main>
			</div>
		</div>
	);
}

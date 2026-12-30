import CodePanel from "@/components/docs/CodePanel";
import {
	Callout,
	DocPage,
	EndpointRef,
	P,
	Step,
	Steps,
	Table,
} from "@/components/docs/Content";
import { Request } from "@/components/docs/Example";
import { docsMetadata } from "@/lib/docs/metadata";
import { API_BASE_URL } from "@/lib/docs/openapi";

const HREF = "/docs/v1/guides/spreadsheets";

export const metadata = docsMetadata(
	"Get figures into a spreadsheet",
	"Load official UK statistics into Excel, Google Sheets, pandas or R from one link, with area names, and refresh them when new figures are published.",
	HREF,
);

const API = API_BASE_URL;
const COUNCILS = `${API}/data/population?period=2024&geography=localAuthority&codeYear=2023&release=2023-05-uk-bgc-v2&include=area&limit=500&format=csv`;
const HISTORY = `${API}/exports/population-local-authority-observations?format=csv`;
const NAMES = `${API}/lookups/areas-localAuthority-2023-05-uk-bgc-v2?format=csv`;

export default function SpreadsheetsGuidePage() {
	return (
		<DocPage
			href={HREF}
			eyebrow="Guide"
			title="Get figures into a spreadsheet"
			lede="One link gives you every council's population, with names, as a table. Paste it into Google Sheets, Excel, pandas or R, and refresh it later instead of downloading it again. There's no key to set up."
			toc={[
				{ id: "link", title: "Build the link" },
				{ id: "sheets", title: "Google Sheets" },
				{ id: "excel", title: "Excel" },
				{ id: "pandas", title: "pandas" },
				{ id: "r", title: "R" },
				{ id: "years", title: "Get every year" },
			]}
		>
			<Steps>
				<Step id="link" title="Build the link">
					<P>
						This link is the 2024 population of all 361 councils in
						the UK. Open it in a browser and it downloads as a CSV
						file:
					</P>
					<Request url={COUNCILS} />
					<P>To get something else, change these parts:</P>
					<Table
						head={["Part", "What it does"]}
						rows={[
							[
								"`population`",
								"The measure. [Browse the datasets](/docs/v1/datasets) to find others.",
							],
							[
								"`period`",
								"The year or quarter. Leave it out to always get the latest.",
							],
							[
								"`geography` and `codeYear`",
								"The kind of area, and the year of its codes. Each measure lists the ones it has under `sources`.",
							],
							[
								"`release` and `include=area`",
								"Fill in the `areaName` column. Without them you get codes only.",
							],
							["`format=csv`", "A table rather than JSON."],
						]}
					/>
					<Callout tone="note">
						One link returns up to 500 rows. For wards and smaller
						areas, download the whole measure instead, as in [Get
						every year](#years).
					</Callout>
				</Step>

				<Step id="sheets" title="Google Sheets">
					<P>
						Paste the link into cell `A1`, then put this formula in
						`A2`. It keeps the three columns most people want: the
						code, the name and the value.
					</P>
					<CodePanel
						title="Cell A2"
						code="=CHOOSECOLS(IMPORTDATA(A1), 11, 13, 15)"
					/>
					<P>
						Google Sheets fetches the link again about [once an
						hour](https://support.google.com/docs/answer/58515), so
						the sheet keeps itself up to date.
					</P>
				</Step>

				<Step id="excel" title="Excel">
					<P>
						In Excel for Windows, open the `Data` tab and choose
						`From Web`. Paste the link and select `OK`. If Excel
						asks how to connect, choose `Anonymous`. Then select
						`Load`, or `Transform Data` to pick columns first.
					</P>
					<P>
						To update it, select `Refresh All` on the `Data` tab. To
						do that every time you open the file, go to `Queries &
						Connections`, right-click the query, choose
						`Properties`, and tick `Refresh data when opening the
						file`.
					</P>
					<Callout tone="note">
						Excel for Mac and Excel on the web don't list `From Web`
						as a source. There, download the CSV file and open it.
					</Callout>
				</Step>

				<Step id="pandas" title="pandas">
					<P>pandas reads the link directly:</P>
					<CodePanel
						title="Python"
						language="python"
						code={`import pandas as pd

url = "${COUNCILS}"
councils = pd.read_csv(url)[["areaCode", "areaName", "value"]]

print(councils.nlargest(3, "value"))
#       areaCode      areaName    value
# 250  E08000025    Birmingham  1183618
# 260  E08000035         Leeds   845189
# 337  S12000049  Glasgow City   650300`}
					/>
				</Step>

				<Step id="r" title="R">
					<P>So does R, with nothing to install:</P>
					<CodePanel
						title="R"
						code={`url <- "${COUNCILS}"
councils <- read.csv(url)[, c("areaCode", "areaName", "value")]

head(councils[order(-councils$value), ], 3)`}
					/>
				</Step>

				<Step id="years" title="Get every year">
					<P>
						A download holds every period in one file. This one is
						every council's population from 2011 to 2024. Downloads
						carry codes without names, so fetch the names as a
						second table and match them on the code:
					</P>
					<CodePanel
						title="Python"
						language="python"
						code={`import pandas as pd

history = pd.read_csv("${HISTORY}")
names = pd.read_csv("${NAMES}")

table = history.merge(names, left_on="areaCode", right_on="code")
by_year = table.pivot(index="name", columns="period", values="value")

print(by_year.loc["Leeds", [2011, 2024]])
# period
# 2011    750683
# 2024    845189`}
					/>
					<P>
						Excel loads both links the same way as before. [CSV and
						bulk downloads](/docs/v1/formats) lists what else you
						can get as a file.
					</P>
					<Callout tone="tip">
						Match tables on the code, never on the name. Names
						repeat, and publishers spell them differently.
					</Callout>
				</Step>
			</Steps>

			<EndpointRef id="getMeasureObservations" />
			<EndpointRef id="listBulkExports" />
			<EndpointRef id="downloadBulkLookup" />
		</DocPage>
	);
}

import CodePanel from "@/components/docs/CodePanel";
import {
	Callout,
	DocPage,
	H2,
	H3,
	List,
	P,
	Table,
} from "@/components/docs/Content";
import { docsMetadata } from "@/lib/docs/metadata";
import { API_BASE_URL } from "@/lib/docs/openapi";
import { REPOSITORY_URL, SITE_URL } from "@/lib/site";

const HREF = "/docs/v1/ai";

export const metadata = docsMetadata(
	"Use it with your AI",
	"Connect Claude, Cursor, VS Code or another AI assistant to official UK statistics with the UK Data Atlas MCP server, or give it the API docs as plain text.",
	HREF,
);

const INSTALL = `git clone --depth 1 --filter=blob:none --sparse ${REPOSITORY_URL}
cd uk-data-atlas
git sparse-checkout set services/mcp patches
pnpm install --prod --filter ./services/mcp`;

const FOLDER = "/path/to/uk-data-atlas/services/mcp";

const CLAUDE_CODE = `claude mcp add uk-data-atlas -- \\
  ${FOLDER}/node_modules/.bin/tsx \\
  ${FOLDER}/src/cli.ts`;

const server = {
	command: `${FOLDER}/node_modules/.bin/tsx`,
	args: [`${FOLDER}/src/cli.ts`],
};

const config = (value: unknown) => JSON.stringify(value, null, 2);

const MCP_SERVERS = config({ mcpServers: { "uk-data-atlas": server } });

const VS_CODE = config({
	servers: { "uk-data-atlas": { type: "stdio", ...server } },
});

const PROMPT = `Read ${SITE_URL}/llms-full.txt, then write a script that
charts the population of Manchester and Leeds since 2011.`;

export default function AiPage() {
	return (
		<DocPage
			href={HREF}
			eyebrow="Get started"
			title="Use it with your AI"
			lede="Ask an AI about a place and it may answer from memory. Connect it to the Atlas and it looks the figure up, then tells you the period and the source."
			toc={[
				{ id: "ask", title: "What you can ask" },
				{ id: "connect", title: "Connect your assistant" },
				{ id: "tools", title: "What it can do" },
				{ id: "code", title: "Help it write code" },
			]}
		>
			<H2 id="ask">What you can ask</H2>
			<List
				items={[
					"“What's the population of North Wales?”",
					"“How many burglaries were there in Leeds last year?”",
					"“How has Manchester grown since 2011?”",
					"“Which ward and constituency is M2 5DB in?”",
					"“What replaced Allerdale council?”",
				]}
			/>
			<P>
				If a name could mean more than one place, it's asked to check
				with you rather than guess.
			</P>

			<H2 id="connect">Connect your assistant</H2>
			<P>
				The Atlas has a small server that speaks MCP, the standard way
				to give an assistant new tools. It runs on your computer and
				only reads from the API. There's no account or key.
			</P>
			<P>
				You'll need Git, Node 24 or later and pnpm. Download the server
				and install it:
			</P>
			<CodePanel title="Terminal" language="shell" code={INSTALL} />
			<P>
				Then add it to your assistant, with your own folder in place of
				`/path/to`.
			</P>

			<H3 id="claude-code">Claude Code</H3>
			<CodePanel title="Terminal" language="shell" code={CLAUDE_CODE} />

			<H3 id="claude-desktop">Claude Desktop and Cursor</H3>
			<P>
				In Claude Desktop, open Settings, Developer, Edit Config. In
				Cursor, use `.cursor/mcp.json`. Both take the same block:
			</P>
			<CodePanel
				title="claude_desktop_config.json"
				language="json"
				code={MCP_SERVERS}
			/>
			<P>Restart Claude Desktop to pick it up.</P>

			<H3 id="vs-code">VS Code</H3>
			<CodePanel
				title=".vscode/mcp.json"
				language="json"
				code={VS_CODE}
			/>
			<P>
				Any other assistant that can start a local MCP server takes the
				same command. One that only runs in a browser can't reach it
				yet.
			</P>
			<P>
				Rather work offline? The [Atlas database](/download) is a single
				file your AI can query with SQL.
			</P>

			<H2 id="tools">What it can do</H2>
			<Table
				head={["Tool", "What it's for"]}
				rows={[
					["`find_place`", "Every place a name or code could mean"],
					["`find_measures`", "Measures that match everyday words"],
					["`get_value`", "One figure for one place"],
					["`get_series`", "A figure over time"],
					["`locate`", "The areas a postcode or point is in"],
					[
						"`get_area`",
						"An area, its history, and what it's part of",
					],
					["`convert_code`", "An old code's match in a newer set"],
					[
						"`boundary_releases`",
						"Which boundaries applied on a date",
					],
					[
						"`where_do_i_stand`",
						"How a salary or a household's wealth compares",
					],
				]}
			/>
			<P>
				Your assistant shares the usual [rate
				limit](/docs/v1/rate-limits), so a long session may have to wait
				now and then. Rankings, maps and your own data aren't covered by
				the tools yet. Have it write code for those.
			</P>

			<H2 id="code">Help it write code</H2>
			<P>
				Coding assistants write better requests when they've read the
				docs. These are the docs as plain text, kept in step with this
				site:
			</P>
			<Table
				head={["File", "What's in it"]}
				rows={[
					[
						`[llms.txt](${SITE_URL}/llms.txt)`,
						"A short index of the docs, main routes and datasets",
					],
					[
						`[llms-full.txt](${SITE_URL}/llms-full.txt)`,
						"The same, with every main route's parameters and an example",
					],
					[
						`[openapi.yaml](${API_BASE_URL}/openapi.yaml)`,
						"Every route in full, for tools and client generators",
					],
				]}
			/>
			<P>If your assistant can open links, name one in your prompt:</P>
			<CodePanel title="Prompt" language="text" code={PROMPT} />
			<Callout tone="tip">
				Check a figure before you publish it. Every answer carries the
				request that produced it in `via`, so ask for that and open it
				yourself.
			</Callout>
		</DocPage>
	);
}

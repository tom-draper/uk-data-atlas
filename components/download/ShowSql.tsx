import { paperCard } from "@/lib/docs/theme";

/** The query behind an example, folded so the result leads. */
export default function ShowSql({ sql }: { sql: string }) {
	return (
		<details className="group mt-4">
			<summary className="w-fit cursor-pointer list-none rounded text-[13px] font-medium text-slate-600 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 [&::-webkit-details-marker]:hidden">
				<span
					aria-hidden
					className="mr-1.5 inline-block text-slate-500 transition-transform group-open:rotate-90"
				>
					›
				</span>
				Show the SQL
			</summary>
			<pre
				className="docs-scroll mt-2.5 overflow-auto rounded-lg px-4 py-3 font-mono text-[12px] leading-[1.65] text-slate-800"
				style={paperCard}
			>
				<code>{sql}</code>
			</pre>
		</details>
	);
}

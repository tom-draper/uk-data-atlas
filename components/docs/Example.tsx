import CodePanel, { RequestSamples } from "./CodePanel";
import {
	findOperationById,
	loadApiContract,
	type DocsRequestBody,
} from "@/lib/docs/openapi";
import { operationExample, requestSamples } from "@/lib/docs/samples";

/** An endpoint's worked example from the spec: the request, then its response. */
export function SpecExample({
	id,
	showResponse = true,
}: {
	id: string;
	showResponse?: boolean;
}) {
	const example = operationExample(findOperationById(loadApiContract(), id));
	return (
		<div className="my-5 space-y-3">
			<RequestSamples samples={example.samples} />
			{showResponse && example.response && (
				<CodePanel
					title="Response"
					language={example.response.isJson ? "json" : "text"}
					code={example.response.body}
					maxHeight="280px"
					badge={
						<span className="font-mono text-[10.5px] text-emerald-300/90">
							{example.response.status}
						</span>
					}
				/>
			)}
		</div>
	);
}

/**
 * A request written for a guide, optionally paired with its spec example
 * response. With a `body`, it is POSTed. A request the guide shows being turned
 * down names the problem code it gets in `refusal`; tests/built/docs replays
 * every request and expects each to answer, or to be refused, as written.
 */
export function Request({
	url,
	operationId,
	body,
}: {
	url: string;
	operationId?: string;
	body?: DocsRequestBody;
	refusal?: string;
}) {
	const response = operationId
		? operationExample(findOperationById(loadApiContract(), operationId))
				.response
		: null;

	return (
		<div className="my-5 space-y-3">
			<RequestSamples samples={requestSamples(url, "envelope", body)} />
			{response && (
				<CodePanel
					title="Example response"
					language={response.isJson ? "json" : "text"}
					code={response.body}
					maxHeight="280px"
					badge={
						<span className="font-mono text-[10.5px] text-emerald-300/90">
							{response.status}
						</span>
					}
				/>
			)}
		</div>
	);
}

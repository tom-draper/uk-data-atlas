import { routingUrl } from "./http/routingPath";
import Fastify, {
	type FastifyReply,
	type FastifyRequest,
	type FastifyServerFactory,
} from "fastify";
import { registerApiRoutes } from "./registerApiRoutes";
import { sendFile } from "./http/sendFile";
export { sendFile } from "./http/sendFile";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { sha256 } from "@uk-data-atlas/artifacts";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import {
	createServer,
	type IncomingMessage,
	type Server,
	type ServerResponse,
} from "node:http";
import { ApiMetrics } from "./usage/apiMetrics";
import { classifyUsage, usageVocabulary } from "./usage/usageLabels";
import { UsageRecorder } from "./usage/usageRecorder";
import { UsageStore, utcDay } from "./usage/usageStore";
import {
	acceptsGzip,
	bodyBytes,
	conditionalHttpResponse,
	httpResponse,
	preflightResponse,
	type HttpResponse,
} from "./http/httpResponse";
import {
	deprecationHeaders,
	type MatchedOperation,
	unexpectedQueryParameter,
} from "./runtime/index.ts";
import { DEFAULT_POSTCODE_GEOGRAPHIES } from "./places/postcodeRoutes";
import { clientAddress, clientKey, RateLimiter } from "./http/rateLimit";
import { ResponseCache, type CachedAnswer } from "./http/responseCache";
import { isStoredFile, problem, type ApiResponse } from "./runtime/index.ts";
import { notFound, routeAsync } from "./routes";
import { dimensionCatalogue } from "@uk-data-atlas/measures";
import type { RequestBody, RouteContext } from "./runtime/index.ts";
import {
	DEFAULT_MAX_URL_LENGTH,
	DEFAULT_MAX_CONCURRENT_REQUESTS,
	DEFAULT_MAX_QUEUED_REQUESTS,
	DEFAULT_QUEUE_TIMEOUT_MS,
	errorFields,
	requestErrorFields,
	type ServerOptions,
} from "./serverOptions";

/**
 * Endpoints for whoever runs the server rather than whoever uses the API.
 * They sit outside `/v1`, are not part of the versioned contract, are never
 * cached and are never rate limited: a probe that is refused would take a
 * healthy instance out of service.
 */
export const OPERATIONS_PATHS = ["/healthz", "/readyz", "/metrics"] as const;

// A well-formed client id can be echoed in a response. Log its fingerprint
// because callers can put location identifiers in this header too.
const REQUEST_ID = /^[A-Za-z0-9._:-]{1,128}$/;

// Slow headers and bodies are cut off. Handlers run synchronously, so these
// bound a slow client, not a slow handler.
const HEADERS_TIMEOUT_MS = 15_000;
const REQUEST_TIMEOUT_MS = 30_000;
const KEEP_ALIVE_TIMEOUT_MS = 5_000;

const MAX_PARAM_LENGTH = 16_384;

/**
 * The largest POST body read. A column of every output area's code with a
 * value is under 5 MB, so this holds any one release's worth of rows; a
 * larger body is refused before it is buffered.
 */
export const MAX_BODY_BYTES = 8 * 1024 * 1024;

/**
 * The gzip level for a body built per request. On a 2.7 MB country boundary
 * level 4 takes 38 ms against 106 ms at zlib's default of 6, for 3% more
 * bytes; levels above 6 cost several times more for under 1% fewer. Stored
 * files are compressed once at build time, at whatever level that picked.
 */
const GZIP_LEVEL = 4;

const gzipAsync = (body: string | Buffer) =>
	promisify(gzip)(body, { level: GZIP_LEVEL });

/** Encode off the event loop, before sharing or writing the response. */
const encodeGzip = async (
	result: HttpResponse,
	uncompressed: string | Buffer,
) => {
	const body = await gzipAsync(uncompressed);
	return {
		...result,
		body,
		gzip: false,
		headers: { ...result.headers, "content-length": String(body.length) },
	};
};

type BodyRead =
	{ text: string } | { tooLarge: true; bytes: number } | { aborted: true };

/**
 * A request stream only errors when its connection does, so a failure here is
 * the client going away mid-body, not something the server did wrong.
 */
const readBody = (request: IncomingMessage): Promise<BodyRead> =>
	new Promise((resolve) => {
		const declared = Number(request.headers["content-length"]);
		if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
			request.resume();
			resolve({ tooLarge: true, bytes: declared });
			return;
		}
		const chunks: Buffer[] = [];
		let bytes = 0;
		request.on("data", (chunk: Buffer) => {
			bytes += chunk.length;
			if (bytes > MAX_BODY_BYTES) {
				request.removeAllListeners("data");
				request.resume();
				resolve({ tooLarge: true, bytes });
				return;
			}
			chunks.push(chunk);
		});
		request.on("end", () =>
			resolve({ text: Buffer.concat(chunks).toString("utf8") }),
		);
		request.on("error", () => resolve({ aborted: true }));
	});

export type ApiServer = Server & {
	/**
	 * Stop reporting ready and close each connection after its current
	 * response, so a load balancer moves traffic away before the process ends.
	 */
	beginDrain(): void;
	readonly metrics: ApiMetrics;
	/** Write buffered usage counts now, for a shutdown that cannot wait. */
	flushUsage(): void;
};

const json = (status: number, body: unknown): HttpResponse => {
	const text = `${JSON.stringify(body)}\n`;
	return {
		status,
		headers: {
			"content-type": "application/json",
			"cache-control": "no-store",
			"content-length": String(Buffer.byteLength(text)),
		},
		body: text,
	};
};

const bearerMatches = (header: string | undefined, token: string) => {
	const presented = Buffer.from(
		/^Bearer (.+)$/i.exec(header ?? "")?.[1] ?? "",
	);
	const expected = Buffer.from(token);
	return (
		presented.length === expected.length &&
		timingSafeEqual(presented, expected)
	);
};

/**
 * Point lookups do one spatial search per requested geography. Their declared
 * operation cost covers request shape (for example, a batch); multiply it by
 * the distinct releases a caller asks to search so rotating wide requests
 * cannot evade the cost of their geometry work.
 */
const pointLookupCost = (matched: MatchedOperation, target: string) => {
	const route = matched.route;
	if (
		route !== "/v1/areas:contains" &&
		route !== "/v1/areas:containsBatch" &&
		route !== "/v1/postcodes/{postcode}" &&
		route !== "/v1/postcodes:batch"
	)
		return matched.operation?.cost;
	const query = new URL(target, "http://localhost").searchParams;
	const geographies = new Set(
		query
			.getAll("geography")
			.flatMap((value) => value.split(","))
			.map((value) => value.trim())
			.filter(Boolean),
	);
	for (const value of query.getAll("release")) {
		const slash = value.indexOf("/");
		if (slash > 0) geographies.add(value.slice(0, slash));
	}
	const count =
		geographies.size ||
		(route.startsWith("/v1/postcodes") || route === "/v1/areas:contains"
			? DEFAULT_POSTCODE_GEOGRAPHIES.length
			: 1);
	return (matched.operation?.cost ?? 1) * count;
};

export const createApiServer = (
	catalogues: RouteContext,
	options: ServerOptions = {},
): ApiServer => {
	const maxConcurrentRequests =
		options.maxConcurrentRequests ?? DEFAULT_MAX_CONCURRENT_REQUESTS;
	if (
		!Number.isSafeInteger(maxConcurrentRequests) ||
		maxConcurrentRequests < 1 ||
		maxConcurrentRequests > 1024
	)
		throw new Error(
			"maxConcurrentRequests must be an integer between 1 and 1024",
		);
	const maxQueuedRequests =
		options.maxQueuedRequests ?? DEFAULT_MAX_QUEUED_REQUESTS;
	if (
		!Number.isSafeInteger(maxQueuedRequests) ||
		maxQueuedRequests < 0 ||
		maxQueuedRequests > 4096
	)
		throw new Error(
			"maxQueuedRequests must be an integer between 0 and 4096",
		);
	const queueTimeoutMs = options.queueTimeoutMs ?? DEFAULT_QUEUE_TIMEOUT_MS;
	if (
		!Number.isSafeInteger(queueTimeoutMs) ||
		queueTimeoutMs < 1 ||
		queueTimeoutMs > 30_000
	)
		throw new Error(
			"queueTimeoutMs must be an integer between 1 and 30000",
		);
	let activeRequests = 0;
	// Requests waiting for a slot, oldest first. Each entry starts its request.
	const queued = new Set<() => void>();
	const releaseId =
		catalogues.atlasRelease?.releaseId ??
		catalogues.boundaryRegistry.contentHash;
	const matchOperation =
		catalogues.operationMatcher ?? (() => ({ route: "unmatched" }));
	// Dimension filters are query parameters named after each dimension.
	const dimensionIds =
		catalogues.dataCatalog && catalogues.measureDimensions
			? dimensionCatalogue(
					catalogues.dataCatalog,
					catalogues.measureDimensions,
				).dimensionIds
			: undefined;
	const responseCache = options.responseCacheBytes
		? new ResponseCache(options.responseCacheBytes, maxConcurrentRequests)
		: undefined;
	const metrics = new ApiMetrics(
		releaseId,
		() => catalogues.areaGeometryCache?.stats(),
		() => catalogues.locationProjectionStore?.stats(),
		() => responseCache?.stats(),
		() => ({
			observation: catalogues.observationCache?.stats(),
			crosswalk: catalogues.crosswalkLookup?.stats?.(),
			download: catalogues.fullDetailDownloads?.stats?.(),
		}),
	);
	const vocabulary = usageVocabulary(
		catalogues.dataCatalog,
		catalogues.boundaryRegistry,
	);
	// A store that cannot be opened must not stop the API answering: counts
	// then live only in /metrics, and the failure is logged.
	let usage: UsageRecorder | undefined;
	if (options.usage)
		try {
			const store = UsageStore.open(options.usage.directory);
			store.prune(
				utcDay(Date.now() - options.usage.retentionDays * 86_400_000),
			);
			usage = new UsageRecorder(store, {
				onError: (error) =>
					options.log?.({
						level: "error",
						event: "usage.flush_failed",
						error: errorFields(error),
					}),
			});
			usage.start(options.usage.flushIntervalMs);
		} catch (error) {
			options.log?.({
				level: "error",
				event: "usage.store_unavailable",
				error: errorFields(error),
			});
		}
	const limiter = options.rateLimit
		? new RateLimiter(options.rateLimit)
		: undefined;
	const maxUrlLength = options.maxUrlLength ?? DEFAULT_MAX_URL_LENGTH;
	const log = options.log;
	const started = Date.now();
	let draining = false;

	const operations = async (
		request: IncomingMessage,
		pathname: string,
	): Promise<HttpResponse | undefined> => {
		if (!(OPERATIONS_PATHS as readonly string[]).includes(pathname))
			return undefined;
		if (request.method !== "GET" && request.method !== "HEAD")
			return json(405, { status: "method-not-allowed" });
		if (pathname === "/healthz") return json(200, { status: "ok" });
		if (pathname === "/readyz")
			return json(draining ? 503 : 200, {
				status: draining ? "draining" : "ready",
				apiVersion: "v1",
				atlasRelease: releaseId,
				uptimeSeconds: Math.round((Date.now() - started) / 1000),
				geometryCache: catalogues.areaGeometryCache?.stats() ?? null,
			});
		if (!options.metrics) return json(404, { status: "not-found" });
		if (
			options.metrics !== "open" &&
			!bearerMatches(request.headers.authorization, options.metrics.token)
		) {
			const refused = json(401, { status: "unauthorised" });
			refused.headers["www-authenticate"] = 'Bearer realm="metrics"';
			return refused;
		}
		const text = options.collectMetrics
			? await options.collectMetrics()
			: metrics.render();
		if (text === null) return json(503, { status: "metrics-unavailable" });
		return {
			status: 200,
			headers: {
				"content-type": "text/plain; version=0.0.4; charset=utf-8",
				"cache-control": "no-store",
				"content-length": String(Buffer.byteLength(text)),
			},
			body: text,
		};
	};

	/** What one request carries from its first byte to its last. */
	type Pipeline = {
		request: IncomingMessage;
		response: ServerResponse;
		/** The target as the client sent it, before the router rewrote it. */
		target: string;
		pathname: string;
		method: string;
		startedAt: number;
		requestId: string;
		hasClientRequestId: boolean;
		overloaded: boolean;
		matched: MatchedOperation;
		/** Health checks and scrapes are the operator's, not callers asking questions. */
		operational: boolean;
		answered?: ApiResponse;
		failure?: unknown;
		limitHeaders: Record<string, string>;
		/** Set for a GET that can use the shared response cache. */
		cacheKey?: string;
		/** The body of a POST, read once its request passed the limits. */
		posted?: RequestBody;
	};
	const pipelines = new WeakMap<IncomingMessage, Pipeline>();

	const begin = (
		request: IncomingMessage,
		response: ServerResponse,
		overloaded: boolean,
	) => {
		const incomingId = request.headers["x-request-id"];
		const hasClientRequestId =
			typeof incomingId === "string" && REQUEST_ID.test(incomingId);
		const target = request.url ?? "/";
		const pathname = target.split("?", 1)[0]!;
		const pipeline: Pipeline = {
			request,
			response,
			target,
			pathname,
			method: request.method ?? "GET",
			startedAt: performance.now(),
			requestId: hasClientRequestId ? incomingId : randomUUID(),
			hasClientRequestId,
			overloaded,
			matched: {
				route:
					OPERATIONS_PATHS.find((path) => path === pathname) ??
					"unmatched",
			},
			operational: false,
			limitHeaders: {},
		};
		pipelines.set(request, pipeline);
		return pipeline;
	};

	const answer = (
		pipeline: Pipeline,
		produce: (routedMethod?: string) => ApiResponse,
	) =>
		httpResponse(pipeline.request, (routedMethod) => {
			pipeline.answered = produce(routedMethod);
			return pipeline.answered;
		});

	/**
	 * Everything that can refuse a request before its handler runs: the
	 * operator's paths, a worker at its limit, a query the operation does not
	 * accept, a URL that is too long, an exhausted allowance, a preflight, a
	 * POST whose body is too large. Returns the
	 * answer when there is one, and leaves the handler to give it otherwise.
	 */
	const intake = async (
		pipeline: Pipeline,
	): Promise<HttpResponse | undefined> => {
		const { request, target, pathname, method } = pipeline;
		const operational = await operations(request, pathname);
		if (operational) {
			pipeline.operational = true;
			return operational;
		}
		pipeline.matched = matchOperation(pathname);
		if (pipeline.overloaded) {
			const result = httpResponse(request, () =>
				problem(
					503,
					"Server Busy",
					"This worker has reached its concurrent request limit. Retry after one second.",
				),
			);
			result.gzip = false;
			result.headers["retry-after"] = "1";
			result.headers.connection = "close";
			return result;
		}
		// `//` and the like read as a host without a name, not as a path.
		const readable = URL.canParse(target, "http://localhost");
		const unexpected = readable
			? unexpectedQueryParameter(
					pipeline.matched.operation,
					method,
					target,
					dimensionIds,
				)
			: undefined;
		const targetProblem = !readable
			? notFound()
			: unexpected
				? problem(
						400,
						"Unknown Query Parameter",
						`This operation does not accept the query parameter ${unexpected.parameter}.`,
						{ code: "unknown_query_parameter", ...unexpected },
					)
				: undefined;
		const decision =
			!targetProblem && limiter && method !== "OPTIONS"
				? limiter.take(
						clientKey(
							clientAddress(
								request,
								options.rateLimit?.trustedProxyHops,
							),
						),
						pointLookupCost(pipeline.matched, target),
					)
				: undefined;
		if (decision) pipeline.limitHeaders = limiter!.headers(decision);
		if (targetProblem) return answer(pipeline, () => targetProblem);
		if (target.length > maxUrlLength)
			return answer(pipeline, () =>
				problem(
					414,
					"URI Too Long",
					`The request target is ${target.length} characters; at most ${maxUrlLength} are served. A long list of points or codes belongs in several smaller requests.`,
				),
			);
		if (decision && !decision.allowed) {
			metrics.rateLimited.inc();
			return answer(pipeline, () =>
				problem(
					429,
					"Too Many Requests",
					`This client has exhausted its ${decision.limit}-token allowance on this worker; one token is earned back every ${(1 / options.rateLimit!.refillPerSecond).toFixed(2)} seconds. Retry after ${decision.retryAfterSeconds} seconds, and cache what you have fetched: every response carries an ETag.`,
				),
			);
		}
		if (method === "OPTIONS") return preflightResponse();
		if (method === "POST") {
			const read = await readBody(request);
			if ("aborted" in read)
				return answer(pipeline, () =>
					problem(
						499,
						"Client Closed Request",
						"The client closed the connection before sending the whole body.",
					),
				);
			if ("tooLarge" in read)
				return answer(pipeline, () =>
					problem(
						413,
						"Content Too Large",
						`The request body is ${read.bytes} bytes or more; at most ${MAX_BODY_BYTES} are read. Split the rows over several requests.`,
					),
				);
			pipeline.posted = {
				contentType: request.headers["content-type"] ?? "",
				text: read.text,
			};
			return undefined;
		}
		// An answer is a function of the release and the request, except a remote
		// terrain sample, which is the provider's to change.
		pipeline.cacheKey =
			responseCache &&
			method === "GET" &&
			request.headers.range === undefined &&
			!pathname.startsWith("/v1/terrain/")
				? `${acceptsGzip(request.headers["accept-encoding"]) ? "gzip" : "identity"} ${target}`
				: undefined;
		return undefined;
	};

	type ContractHandler = (
		body?: RequestBody,
	) => ApiResponse | Promise<ApiResponse>;

	/** The answer a handler gives, as the pipeline has read the request. */
	const produce = async (
		pipeline: Pipeline,
		contractHandler?: ContractHandler,
		prepareForCache = false,
	) => {
		const { method, target, request, posted } = pipeline;
		const answered = await (contractHandler
			? contractHandler(posted)
			: routeAsync(
					method === "HEAD" ? "GET" : method,
					target,
					catalogues,
					posted,
				));
		pipeline.answered = answered;
		return httpResponse(request, () => answered, prepareForCache);
	};

	const answerFromCache = async (
		pipeline: Pipeline,
		key: string,
		contractHandler?: ContractHandler,
	) => {
		let rendered: HttpResponse | undefined;
		const fill = async (): Promise<CachedAnswer | undefined> => {
			rendered = await produce(pipeline, contractHandler, true);
			const { body } = rendered;
			if (
				rendered.status !== 200 ||
				body === undefined ||
				isStoredFile(body) ||
				!rendered.headers.etag
			)
				return undefined;
			if (rendered.gzip) {
				const encoded = await encodeGzip(rendered, body);
				rendered = encoded;
				return {
					status: 200,
					headers: encoded.headers,
					body: encoded.body,
				};
			}
			return { status: 200, headers: rendered.headers, body };
		};
		const kept = await responseCache!.getOrFill(key, fill);
		if (pipeline.response.destroyed) return undefined;
		if (kept) return conditionalHttpResponse(pipeline.request, kept);
		if (!rendered) {
			// A failed or uncacheable fill is specific to the request that ran
			// it. Each waiting caller can still run its own handler.
			const answer = await fill();
			if (answer) responseCache!.set(key, answer);
		}
		return conditionalHttpResponse(pipeline.request, rendered!);
	};

	const failed = (pipeline: Pipeline, error: unknown) => {
		pipeline.failure = error;
		return httpResponse({ method: pipeline.method, headers: {} }, () => {
			pipeline.answered = problem(
				500,
				"Internal Server Error",
				"The server failed to answer this request. It has been logged; quote requestId when reporting it.",
				{ requestId: pipeline.requestId },
			);
			return pipeline.answered;
		});
	};

	/** Finish encoding if needed, then write and record this request's response. */
	const respond = async (pipeline: Pipeline, answered: HttpResponse) => {
		const {
			request,
			response,
			requestId,
			method,
			pathname,
			target,
			matched,
			startedAt,
		} = pipeline;
		let result = answered;
		const entryFor = (status: number, bytes: number) => {
			const code =
				pipeline.answered && "code" in pipeline.answered.body
					? pipeline.answered.body.code
					: undefined;
			return {
				requestId: pipeline.hasClientRequestId
					? sha256(requestId)
					: requestId,
				method,
				route: matched.route,
				status,
				...(status !== response.statusCode && response.headersSent
					? { httpStatus: response.statusCode }
					: {}),
				durationMs:
					Math.round((performance.now() - startedAt) * 10) / 10,
				bytes,
				...(code ? { code } : {}),
			};
		};
		const reportFailure = (
			error: unknown,
			entry: ReturnType<typeof entryFor>,
		) => {
			// Observability must not turn a recoverable request failure into a
			// process-wide one. Each sink is best effort and independent.
			try {
				metrics.failures.inc({ route: matched.route });
			} catch {}
			try {
				log?.({
					level: "error",
					event: "request.failed",
					...entry,
					error: requestErrorFields(error),
				});
			} catch {}
			try {
				options.onError?.(error, {
					requestId,
					method,
					route: matched.route,
					path: pathname,
				});
			} catch {}
		};
		try {
			if (
				result.gzip &&
				result.body !== undefined &&
				!isStoredFile(result.body)
			)
				result = await encodeGzip(result, result.body);
			const headers: Record<string, string> = {
				...result.headers,
				...pipeline.limitHeaders,
				...deprecationHeaders(matched.operation),
				"x-request-id": requestId,
				"atlas-release": releaseId,
				...(draining ? { connection: "close" } : {}),
			};
			response.writeHead(result.status, headers);
			let status = result.status;
			let bytes = result.body ? bodyBytes(result.body) : 0;
			if (isStoredFile(result.body)) {
				const file = result.body;
				const transfer = await new Promise<{
					error: Error | null | undefined;
					bytes: number;
				}>((resolve) => {
					sendFile(file, response, (error, bytes) =>
						resolve({ error, bytes }),
					);
				});
				bytes = transfer.bytes;
				if (transfer.error) {
					const cancelled =
						"code" in transfer.error &&
						[
							"ERR_STREAM_PREMATURE_CLOSE",
							"ECONNRESET",
							"EPIPE",
						].includes(String(transfer.error.code));
					status = cancelled ? 499 : 500;
					if (!cancelled) pipeline.failure = transfer.error;
				}
			} else response.end(result.body);

			const durationSeconds = (performance.now() - startedAt) / 1000;
			metrics.observe({
				route: matched.route,
				method,
				status,
				durationSeconds,
				bytes,
			});
			if (!pipeline.operational && method !== "OPTIONS")
				try {
					const event = classifyUsage(vocabulary, {
						route: matched.route,
						template: matched.operation?.path,
						pathname,
						searchParams: new URLSearchParams(
							target.slice(pathname.length + 1),
						),
						status,
						problem:
							pipeline.answered &&
							"type" in pipeline.answered.body
								? pipeline.answered.body
								: undefined,
					});
					metrics.observeUsage(event);
					usage?.record(event);
				} catch {}
			if (pipeline.failure !== undefined)
				reportFailure(pipeline.failure, entryFor(status, bytes));
			else if (status >= 500)
				log?.({
					level: "warn",
					event: "request.unavailable",
					...entryFor(status, bytes),
				});
			else if (options.accessLog)
				log?.({
					level: "info",
					event: "request",
					...entryFor(status, bytes),
				});
		} catch (error) {
			// Headers may be invalid or a client may disappear while bytes are being
			// written. A response can no longer be made trustworthy here, so close it
			// and retain the failure without letting the async request escape.
			try {
				response.destroy();
			} catch {}
			reportFailure(error, entryFor(result.status, 0));
		}
	};

	// Admission control sits in front of the router: a request waits for a
	// worker slot, or is refused with a 503 the pipeline then writes.
	const serverFactory: FastifyServerFactory = (route) => {
		const run = async (
			request: IncomingMessage,
			response: ServerResponse,
			overloaded = false,
		) => {
			let rootPath = false;
			try {
				const parts = new URL(
					request.url ?? "/",
					"http://localhost",
				).pathname
					.split("/")
					.filter(Boolean)
					.map(decodeURIComponent);
				rootPath = parts.length === 1 && parts[0] === "v1";
			} catch {}
			await ready;
			if (response.destroyed) return;
			begin(request, response, overloaded);
			if (rootPath) request.url = "/v1";
			route(request, response);
		};

		const startQueued = () => {
			for (const start of queued) {
				if (activeRequests >= maxConcurrentRequests) return;
				start();
			}
		};

		const admit = (request: IncomingMessage, response: ServerResponse) => {
			activeRequests += 1;
			let released = false;
			const release = () => {
				if (released) return;
				released = true;
				activeRequests -= 1;
				startQueued();
			};
			response.once("finish", release);
			response.once("close", release);
			run(request, response).catch(() => response.destroy());
		};

		const refuse = (request: IncomingMessage, response: ServerResponse) => {
			run(request, response, true).catch(() => response.destroy());
		};

		// A queued request's body is left unread until it is admitted, so waiting
		// holds a connection but not its upload.
		const enqueue = (
			request: IncomingMessage,
			response: ServerResponse,
		) => {
			if (queued.size >= maxQueuedRequests)
				return refuse(request, response);
			const leave = () => {
				queued.delete(start);
				clearTimeout(timer);
				response.off("close", leave);
			};
			const start = () => {
				leave();
				admit(request, response);
			};
			const timer = setTimeout(() => {
				leave();
				refuse(request, response);
			}, queueTimeoutMs);
			response.once("close", leave);
			queued.add(start);
		};

		return createServer(
			{
				headersTimeout: HEADERS_TIMEOUT_MS,
				requestTimeout: REQUEST_TIMEOUT_MS,
				keepAliveTimeout: KEEP_ALIVE_TIMEOUT_MS,
			},
			(request, response) => {
				const pathname = (request.url ?? "/").split("?", 1)[0]!;
				const exempt =
					request.method === "OPTIONS" ||
					(OPERATIONS_PATHS as readonly string[]).includes(pathname);
				if (exempt)
					run(request, response).catch(() => response.destroy());
				else if (activeRequests < maxConcurrentRequests)
					admit(request, response);
				else enqueue(request, response);
			},
		);
	};

	const fastify = Fastify({
		serverFactory,
		exposeHeadRoutes: false,
		rewriteUrl: (request) => routingUrl(request.url ?? "/"),
		// The request line is bounded by Node's header limit and by the URL
		// length the pipeline refuses, so a long parameter is the route's to
		// answer, not the router's.
		routerOptions: { maxParamLength: MAX_PARAM_LENGTH },
	});
	// A body is read by the pipeline under its own limits, so Fastify leaves it
	// on the stream whatever its type, for a request no route matches as well.
	fastify.removeAllContentTypeParsers();
	fastify.addContentTypeParser("*", (_request, _payload, done) => done(null));
	// Every request, including one no route matches, meets the pipeline's
	// refusals here, before a handler runs.
	fastify.addHook("onRequest", async (request, reply) => {
		const pipeline = pipelines.get(request.raw);
		if (!pipeline) throw new Error("Missing production request");
		let answered: HttpResponse | undefined;
		try {
			answered = await intake(pipeline);
		} catch (error) {
			answered = failed(pipeline, error);
		}
		if (!answered) return;
		reply.hijack();
		await respond(pipeline, answered);
	});
	// A route's handler gives the answer; the pipeline writes it.
	const dispatch = async (
		request: FastifyRequest,
		reply: FastifyReply,
		contractHandler?: ContractHandler,
	) => {
		const pipeline = pipelines.get(request.raw);
		if (!pipeline) throw new Error("Missing production request");
		reply.hijack();
		let answered: HttpResponse | undefined;
		try {
			answered = pipeline.cacheKey
				? await answerFromCache(
						pipeline,
						pipeline.cacheKey,
						contractHandler,
					)
				: await produce(pipeline, contractHandler);
		} catch (error) {
			answered = failed(pipeline, error);
		}
		if (answered) await respond(pipeline, answered);
	};

	registerApiRoutes(fastify, catalogues, dispatch);
	const ready = fastify.ready();
	const server = fastify.server as ApiServer;
	server.on("close", () => {
		void fastify.close();
		metrics.close();
		usage?.close();
	});
	return Object.assign(server, {
		beginDrain: () => {
			draining = true;
			server.closeIdleConnections();
		},
		metrics,
		flushUsage: () => usage?.flush(),
	});
};

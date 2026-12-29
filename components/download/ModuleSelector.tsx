"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Info, TriangleAlert } from "lucide-react";
import { Card, Pill } from "@/components/docs/Page";
import CopyButton from "@/components/docs/CopyButton";
import { paperCard } from "@/lib/docs/theme";
import {
	DOWNLOAD_FORMATS,
	FORMAT_PARAM,
	SELECTION_PARAM,
	decodeFormats,
	decodeSelection,
	encodeFormats,
	encodeSelection,
	formatSize,
	selectAll,
	selectRequiredOnly,
	summariseLicences,
	toggleModule,
	totalSize,
	type DownloadFormat,
	type DownloadModule,
} from "@/lib/download/selection";
import { createCheckout, type CheckoutResult } from "@/lib/download/checkout";
import { PRICING, quote, tierOf } from "@/lib/download/pricing";

const ALL_FORMATS = DOWNLOAD_FORMATS.map(({ id }) => id);

const labelOf = (modules: readonly DownloadModule[], id: string) =>
	modules.find((module) => module.id === id)?.label ?? id;

const listOf = (names: string[]) =>
	names.length <= 1
		? (names[0] ?? "")
		: `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

function SizeLabel({
	module,
	formats,
}: {
	module: DownloadModule;
	formats: readonly DownloadFormat[];
}) {
	const sizes = formats.map((format) => module.bytes[format]);
	if (sizes.every((size) => size === null))
		return <span className="text-slate-500">Size not measured</span>;
	const bytes = sizes.reduce<number>((sum, size) => sum + (size ?? 0), 0);
	return <span className="tabular-nums">{formatSize(bytes)}</span>;
}

function LicencePills({ module }: { module: DownloadModule }) {
	if (module.licences === null)
		return <Pill>Licence listed in licences.json</Pill>;
	if (module.licences.length === 0) return <Pill>Licence not recorded</Pill>;
	return (
		<>
			{module.licences.map((licence) => (
				<Pill
					key={licence.id}
					tone={licence.shareAlike ? "amber" : "slate"}
				>
					{licence.name}
				</Pill>
			))}
		</>
	);
}

function ModuleRow({
	module,
	modules,
	checked,
	formats,
	onToggle,
}: {
	module: DownloadModule;
	modules: readonly DownloadModule[];
	checked: boolean;
	formats: readonly DownloadFormat[];
	onToggle: (id: string) => void;
}) {
	const inputId = `module-${module.id}`;
	const describedBy = `${inputId}-detail`;
	return (
		<li>
			<label
				htmlFor={inputId}
				className={`flex cursor-pointer gap-3 rounded-md px-3.5 py-3 ring-1 transition-colors ring-inset has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-sky-600 ${
					checked
						? "bg-white/80 ring-slate-900/[0.12]"
						: "bg-white/35 ring-slate-900/[0.05] hover:bg-white/60"
				} ${module.alwaysIncluded ? "cursor-default" : ""}`}
			>
				<input
					id={inputId}
					type="checkbox"
					className="mt-1 h-4 w-4 shrink-0 accent-slate-900"
					checked={checked}
					disabled={module.alwaysIncluded}
					aria-describedby={describedBy}
					onChange={() => onToggle(module.id)}
				/>
				<span className="min-w-0 flex-1">
					<span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
						<span className="text-[15px] font-medium text-slate-900">
							{module.label}
						</span>
						<span className="text-[13px] text-slate-600">
							<SizeLabel module={module} formats={formats} />
						</span>
					</span>
					<span
						id={describedBy}
						className="mt-0.5 block text-[13.5px] leading-[1.55] text-slate-600"
					>
						{module.description}
					</span>
					<span className="mt-2 flex flex-wrap items-center gap-1.5 text-[12.5px] text-slate-500">
						{module.datasetCount > 0 && (
							<span className="mr-1">
								{module.datasetCount}{" "}
								{module.datasetCount === 1
									? "dataset"
									: "datasets"}
							</span>
						)}
						{module.alwaysIncluded && (
							<Pill tone="emerald">Always included</Pill>
						)}
						{module.requires.length > 0 && (
							<Pill>
								Needs{" "}
								{listOf(
									module.requires.map((id) =>
										labelOf(modules, id),
									),
								)}
							</Pill>
						)}
						<LicencePills module={module} />
					</span>
				</span>
			</label>
		</li>
	);
}

function Commands({ commands }: { commands: string[] }) {
	const code = commands.join("\n");
	return (
		<figure
			className="min-w-0 overflow-hidden rounded-md"
			style={paperCard}
		>
			<figcaption className="flex min-h-10 items-center gap-2 border-b border-slate-900/[0.07] pr-1.5 pl-4">
				<span className="text-[11.5px] font-medium tracking-wide text-slate-600">
					Build this release
				</span>
				<span className="ml-auto" />
				<CopyButton
					tone="light"
					value={code}
					label="Copy the build commands"
				/>
			</figcaption>
			<pre className="docs-scroll overflow-auto px-4 py-3.5 font-mono text-[12.5px] leading-[1.7] text-slate-800">
				<code>{code}</code>
			</pre>
		</figure>
	);
}

function DownloadStep({
	result,
	modules,
	sizeLabel,
	shareUrl,
	onBack,
}: {
	result: Extract<CheckoutResult, { kind: "free-download" }>;
	modules: readonly DownloadModule[];
	sizeLabel: string;
	shareUrl: string;
	onBack: () => void;
}) {
	const heading = useRef<HTMLHeadingElement>(null);
	useEffect(() => {
		heading.current?.focus();
		heading.current?.scrollIntoView({ block: "start", behavior: "smooth" });
	}, []);
	const { selection, delivery } = result;
	const formats = DOWNLOAD_FORMATS.filter(({ id }) =>
		selection.formats.includes(id),
	).map(({ label }) => label);
	return (
		<Card className="mt-6 scroll-mt-24 p-5 sm:p-7">
			<div className="flex flex-wrap items-center gap-2">
				<Pill tone="emerald">Free during early access</Pill>
				<span className="text-[13px] text-slate-500">
					Release {selection.release}
				</span>
			</div>
			<h3
				ref={heading}
				tabIndex={-1}
				className="mt-3 text-[22px] font-semibold tracking-tight text-slate-900 outline-none"
			>
				Your download is ready to build
			</h3>
			<dl className="mt-4 grid gap-x-8 gap-y-3 text-[14px] sm:grid-cols-[max-content_1fr]">
				<dt className="text-slate-500">Modules</dt>
				<dd className="text-slate-800">
					{listOf(
						selection.modules.map((id) => labelOf(modules, id)),
					)}
				</dd>
				<dt className="text-slate-500">Formats</dt>
				<dd className="text-slate-800">{listOf(formats)}</dd>
				<dt className="text-slate-500">Size</dt>
				<dd className="text-slate-800">{sizeLabel}</dd>
				<dt className="text-slate-500">Price</dt>
				<dd className="text-slate-800">
					£0. {result.quote.listPrice} after early access
					{result.quote.placeholder ? " (placeholder)" : ""}
				</dd>
			</dl>

			{delivery.kind === "hosted" ? (
				<ul className="mt-6 space-y-1 text-[14px]">
					{delivery.files.map((file) => (
						<li key={file.path}>
							<a
								href={file.url}
								className="font-mono text-[13px] text-sky-800 underline decoration-sky-800/30 underline-offset-2 hover:decoration-sky-800"
							>
								{file.path}
							</a>
						</li>
					))}
				</ul>
			) : (
				<div className="mt-6 grid gap-5 lg:grid-cols-[1fr_1.2fr]">
					<div className="text-[14.5px] leading-[1.65] text-slate-600">
						<p>
							<strong className="font-medium text-slate-900">
								Hosted release files are coming soon.
							</strong>{" "}
							Until then, build the identical release from the
							open-source repository. It downloads the sources,
							builds each module and writes the README, catalogue,
							licences and changelog beside them.
						</p>
						<p className="mt-3">
							Need one dataset now? Each has Parquet and CSV files
							ready to download.
						</p>
						<p className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
							<Link
								href="/docs/v1/downloads"
								className="inline-flex items-center gap-1 font-medium text-slate-900 underline decoration-slate-900/25 underline-offset-2 hover:decoration-slate-900"
							>
								Per-dataset downloads
								<ArrowRight className="h-3.5 w-3.5" />
							</Link>
						</p>
					</div>
					<Commands commands={delivery.commands} />
				</div>
			)}

			<div className="mt-6 flex flex-wrap items-center gap-3 border-t border-slate-900/[0.07] pt-4">
				<button
					type="button"
					onClick={onBack}
					className="rounded-md px-3 py-1.5 text-[14px] text-slate-700 ring-1 ring-slate-900/15 ring-inset hover:bg-white/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
				>
					Change selection
				</button>
				<span className="inline-flex items-center gap-1 text-[13px] text-slate-500">
					Share this selection
					<CopyButton
						value={shareUrl}
						label="Copy a link to this selection"
						tone="light"
					/>
				</span>
			</div>
		</Card>
	);
}

/**
 * Chooses the modules of a download. The selection lives in the URL, read
 * once on load and rewritten on each change, so the page itself stays
 * static and a chosen set can be shared.
 */
export default function ModuleSelector({
	modules,
	release,
}: {
	modules: DownloadModule[];
	release: string;
}) {
	const [selected, setSelected] = useState<string[]>(() =>
		selectAll(modules),
	);
	const [formats, setFormats] = useState<DownloadFormat[]>(ALL_FORMATS);
	const [notice, setNotice] = useState<string | null>(null);
	const [result, setResult] = useState<CheckoutResult | null>(null);
	const [shareUrl, setShareUrl] = useState("");
	const loaded = useRef(false);

	useEffect(() => {
		const params = new URLSearchParams(window.location.search);
		// Reading the URL once after hydration keeps the page static.
		setSelected(decodeSelection(modules, params.get(SELECTION_PARAM)));
		setFormats(decodeFormats(params.get(FORMAT_PARAM)));
		loaded.current = true;
	}, [modules]);

	useEffect(() => {
		if (!loaded.current) return;
		const url = new URL(window.location.href);
		const value = encodeSelection(modules, selected);
		if (value === "all") url.searchParams.delete(SELECTION_PARAM);
		else url.searchParams.set(SELECTION_PARAM, value);
		if (formats.length === ALL_FORMATS.length)
			url.searchParams.delete(FORMAT_PARAM);
		else url.searchParams.set(FORMAT_PARAM, encodeFormats(formats));
		window.history.replaceState(window.history.state, "", url);
		setShareUrl(url.toString());
	}, [modules, selected, formats]);

	const choose = (next: string[], message: string | null) => {
		setSelected(next);
		setNotice(message);
		setResult(null);
	};

	const toggle = (id: string) => {
		const change = toggleModule(modules, selected, id);
		const name = labelOf(modules, id);
		const message =
			change.added.length > 0
				? `Added ${listOf(change.added.map((other) => labelOf(modules, other)))}, which ${name} needs.`
				: change.removed.length > 0
					? `Removed ${listOf(change.removed.map((other) => labelOf(modules, other)))}, which needs ${name}.`
					: null;
		choose(change.selected, message);
	};

	const toggleFormat = (format: DownloadFormat) => {
		const next = formats.includes(format)
			? formats.filter((other) => other !== format)
			: ALL_FORMATS.filter(
					(other) => other === format || formats.includes(other),
				);
		if (next.length === 0) return;
		setFormats(next);
		setResult(null);
	};

	const licences = summariseLicences(modules, selected);
	const size = totalSize(modules, selected, formats);
	const sizeLabel =
		size.bytes === 0
			? "Not measured"
			: `${formatSize(size.bytes)}${size.unmeasured.length > 0 ? ` plus ${listOf(size.unmeasured.map((id) => labelOf(modules, id)))}` : ""}`;
	const price = quote(PRICING);
	const tier = tierOf(PRICING);
	const optional = modules.filter((module) => !module.alwaysIncluded);
	const chosenOptional = optional.filter((module) =>
		selected.includes(module.id),
	).length;

	const submit = async () => {
		const checkout = await createCheckout({
			modules: selected,
			formats,
			release,
		});
		if (checkout.kind === "checkout") window.location.assign(checkout.url);
		else setResult(checkout);
	};

	const groups = [
		{
			id: "foundation",
			title: "Foundation",
			note: "Areas, codes and crosswalks that every theme joins to.",
			modules: modules.filter((module) => module.kind === "foundation"),
		},
		{
			id: "themes",
			title: "Themes",
			note: "Statistics by subject, keyed to the codes in core.",
			modules: modules.filter((module) => module.kind === "theme"),
		},
	];

	return (
		<div>
			<div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
				<div>
					<div className="mb-4 flex flex-wrap items-center gap-2">
						<span className="mr-auto text-[13.5px] text-slate-600">
							{chosenOptional} of {optional.length} optional
							modules selected
						</span>
						<button
							type="button"
							onClick={() => choose(selectAll(modules), null)}
							className="rounded-md px-2.5 py-1 text-[13px] text-slate-700 ring-1 ring-slate-900/15 ring-inset hover:bg-white/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
						>
							Select all
						</button>
						<button
							type="button"
							onClick={() =>
								choose(selectRequiredOnly(modules), null)
							}
							className="rounded-md px-2.5 py-1 text-[13px] text-slate-700 ring-1 ring-slate-900/15 ring-inset hover:bg-white/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
						>
							Core only
						</button>
					</div>
					{groups.map((group) => (
						<fieldset key={group.id} className="mb-6 min-w-0">
							<legend className="mb-1 text-[14px] font-semibold text-slate-900">
								{group.title}
							</legend>
							<p className="mb-2.5 text-[13px] text-slate-500">
								{group.note}
							</p>
							<ul className="space-y-2">
								{group.modules.map((module) => (
									<ModuleRow
										key={module.id}
										module={module}
										modules={modules}
										checked={selected.includes(module.id)}
										formats={formats}
										onToggle={toggle}
									/>
								))}
							</ul>
						</fieldset>
					))}
				</div>

				<aside
					aria-label="Your download"
					className="docs-scroll lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto"
				>
					<Card className="p-5">
						<h3 className="text-[15px] font-semibold text-slate-900">
							Your download
						</h3>
						<fieldset className="mt-4">
							<legend className="text-[12.5px] font-medium text-slate-500">
								Formats
							</legend>
							<div className="mt-1.5 space-y-1.5">
								{DOWNLOAD_FORMATS.map((format) => (
									<label
										key={format.id}
										className="flex cursor-pointer items-start gap-2.5 text-[14px] text-slate-800"
									>
										<input
											type="checkbox"
											className="mt-1 h-4 w-4 accent-slate-900"
											checked={formats.includes(
												format.id,
											)}
											onChange={() =>
												toggleFormat(format.id)
											}
										/>
										<span>
											{format.label}
											<span className="block text-[12.5px] text-slate-500">
												{format.detail}
											</span>
										</span>
									</label>
								))}
							</div>
						</fieldset>

						<p
							aria-live="polite"
							className={`mt-4 flex items-start gap-2 rounded-md bg-sky-500/10 px-3 py-2 text-[13.5px] text-sky-900 ring-1 ring-sky-600/15 ring-inset ${notice ? "" : "sr-only"}`}
						>
							{notice && (
								<Info className="mt-0.5 h-4 w-4 shrink-0" />
							)}
							{notice}
						</p>
						<dl className="mt-5 space-y-2.5 border-t border-slate-900/[0.07] pt-4 text-[14px]">
							<div className="flex justify-between gap-4">
								<dt className="text-slate-500">Modules</dt>
								<dd className="text-slate-900 tabular-nums">
									{selected.length}
								</dd>
							</div>
							<div className="flex justify-between gap-4">
								<dt className="text-slate-500">Size</dt>
								<dd
									className="text-right text-slate-900 tabular-nums"
									aria-live="polite"
								>
									{sizeLabel}
								</dd>
							</div>
							<div>
								<dt className="text-slate-500">Licences</dt>
								<dd className="mt-1 flex flex-wrap gap-1.5">
									{licences.licences.map((licence) => (
										<a
											key={licence.id}
											href={licence.url}
											className="rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
										>
											<Pill
												tone={
													licence.shareAlike
														? "amber"
														: "slate"
												}
											>
												{licence.name}
											</Pill>
										</a>
									))}
								</dd>
							</div>
						</dl>

						{licences.shareAlike.length > 0 && (
							<p className="mt-4 flex gap-2 rounded-md bg-amber-400/15 px-3 py-2.5 text-[13px] leading-[1.55] text-amber-900 ring-1 ring-amber-600/20 ring-inset">
								<TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
								<span>
									<strong className="font-medium">
										ShareAlike.
									</strong>{" "}
									{listOf(
										licences.shareAlike.map((id) =>
											labelOf(modules, id),
										),
									)}{" "}
									is CC BY-SA 3.0. Anything you publish that
									adapts it must use the same licence. Leave
									it out to keep every module under OGL-style
									terms.
								</span>
							</p>
						)}

						<div className="mt-5 border-t border-slate-900/[0.07] pt-4">
							<div className="flex items-baseline justify-between gap-3">
								<span className="text-[22px] font-semibold tracking-tight text-slate-900">
									{price.free ? "Free" : price.label}
								</span>
								<span className="text-[13px] text-slate-500 line-through decoration-slate-400">
									{price.listPrice}
								</span>
							</div>
							<p className="mt-1 text-[12.5px] text-slate-500">
								{price.free
									? `During early access. Later ${tier.label.toLowerCase()} costs ${price.listPrice}${price.placeholder ? " (price not yet set)" : ""}.`
									: tier.summary}
							</p>
							<button
								type="button"
								onClick={submit}
								className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-md bg-slate-900 px-4 py-2.5 text-[14.5px] font-medium text-white shadow-sm transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
							>
								{price.free
									? "Get it free"
									: "Continue to payment"}
								<ArrowRight className="h-4 w-4" />
							</button>
							<ul className="mt-4 space-y-1.5 text-[12.5px] text-slate-600">
								{tier.includes.map((item) => (
									<li key={item} className="flex gap-2">
										<Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
										{item}
									</li>
								))}
							</ul>
						</div>
					</Card>
				</aside>
			</div>

			{result?.kind === "free-download" && (
				<DownloadStep
					result={result}
					modules={modules}
					sizeLabel={sizeLabel}
					shareUrl={shareUrl}
					onBack={() => setResult(null)}
				/>
			)}
		</div>
	);
}

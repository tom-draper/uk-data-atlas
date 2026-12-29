import { Share_Tech_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { barcodeOf } from "@/lib/download/barcode";
import type { Receipt } from "@/lib/download/receipts.server";

/** Close to the font built into most till printers. */
const till = Share_Tech_Mono({
	weight: "400",
	subsets: ["latin"],
	display: "swap",
	preload: false,
});

/** The teeth of the cutter, along the top and bottom edges. */
const CUT = [
	"conic-gradient(from 135deg at top, #0000, #000 1deg 89deg, #0000 90deg) 50% 0 / 6px 3px repeat-x",
	"conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg) 50% 100% / 6px 3px repeat-x",
	"linear-gradient(#000 0 0) 0 50% / 100% calc(100% - 5.5px) no-repeat",
].join(", ");

/**
 * Paper off a roll: lit from the left, with the curl it had on the roll and
 * two folds from a pocket. The same in both themes, since paper is paper.
 */
const PAPER = [
	"linear-gradient(180deg, #0000 calc(36% - 9px), rgba(60,55,45,.09) calc(36% - 1px), rgba(255,255,255,.95) 36%, #0000 calc(36% + 12px))",
	"linear-gradient(180deg, #0000 calc(70% - 12px), rgba(255,255,255,.9) calc(70% - 1px), rgba(60,55,45,.1) 70%, #0000 calc(70% + 10px))",
	"linear-gradient(180deg, rgba(60,55,45,.13), #0000 7%, #0000 88%, rgba(60,55,45,.1) 97%, rgba(255,255,255,.5))",
	"linear-gradient(90deg, rgba(60,55,45,.1), rgba(255,255,255,.5) 9%, #0000 34%, rgba(60,55,45,.035) 72%, rgba(60,55,45,.13))",
	"#f8f6f0",
].join(", ");

const INK = { filter: "url(#receipt-ink)" };

/** Crumples the paper, and roughens the ink the way a hot print head does. */
function Texture() {
	return (
		<svg aria-hidden className="absolute h-0 w-0">
			<filter
				id="receipt-paper"
				x="-4%"
				y="-2%"
				width="108%"
				height="104%"
				colorInterpolationFilters="sRGB"
			>
				<feTurbulence
					type="fractalNoise"
					baseFrequency="0.006 0.0045"
					numOctaves="2"
					seed="11"
					result="sway"
				/>
				<feDisplacementMap
					in="SourceGraphic"
					in2="sway"
					scale="11"
					xChannelSelector="R"
					yChannelSelector="G"
					result="bent"
				/>
				<feTurbulence
					type="turbulence"
					baseFrequency="0.007 0.005"
					numOctaves="2"
					seed="4"
				/>
				<feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0" />
				<feDiffuseLighting
					surfaceScale="7"
					diffuseConstant="1.13"
					lightingColor="#fff"
				>
					<feDistantLight azimuth="215" elevation="62" />
				</feDiffuseLighting>
				{/* The light comes back in steps, which show as contour lines. */}
				<feGaussianBlur stdDeviation="2.6" />
				<feComponentTransfer result="light">
					<feFuncR type="linear" slope="0.5" intercept="0.5" />
					<feFuncG type="linear" slope="0.5" intercept="0.5" />
					<feFuncB type="linear" slope="0.48" intercept="0.52" />
				</feComponentTransfer>
				<feBlend in="bent" in2="light" mode="multiply" />
				<feComposite in2="bent" operator="in" />
			</filter>
			<filter
				id="receipt-ink"
				x="0"
				y="0"
				width="100%"
				height="100%"
				colorInterpolationFilters="sRGB"
			>
				<feTurbulence
					type="fractalNoise"
					baseFrequency="0.75 0.5"
					numOctaves="2"
					seed="7"
				/>
				<feColorMatrix
					values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 -3.2 0 0 2.8"
					result="wear"
				/>
				<feComposite in="SourceGraphic" in2="wear" operator="in" />
			</filter>
		</svg>
	);
}

/** A row of one character, cut off at the edge of the print. */
function Rule({ of }: { of: "-" | "=" }) {
	return (
		<p aria-hidden className="overflow-hidden whitespace-nowrap">
			{of.repeat(60)}
		</p>
	);
}

function Line({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="flex justify-between gap-4 uppercase">
			<dt className="shrink-0">{label}</dt>
			<dd className="text-right">{children}</dd>
		</div>
	);
}

function Bars({ code }: { code: string }) {
	const { bars, width } = barcodeOf(code);
	return (
		<svg
			role="img"
			aria-label={`Barcode reading ${code}`}
			viewBox={`0 0 ${width} 30`}
			preserveAspectRatio="none"
			shapeRendering="crispEdges"
			className="mx-auto block h-[58px]"
			style={{ width: width * 2 }}
		>
			{bars.map((bar) => (
				<rect
					key={bar.at}
					x={bar.at}
					width={bar.width}
					height={30}
					fill="currentColor"
				/>
			))}
		</svg>
	);
}

/** One figure on till paper, with a barcode that scans as the area's code. */
export default function ReceiptSlip({
	receipt,
	place,
	release,
}: {
	receipt: Receipt;
	place: { code: string; name: string };
	release: string;
}) {
	return (
		<div className="relative mx-auto w-full max-w-[348px] rotate-[1.1deg]">
			<Texture />
			<div
				key={receipt.measure}
				aria-live="polite"
				className="relative motion-safe:animate-[receipt-print_1100ms_steps(26)]"
			>
				{/* The corners stand off the page, so their shadow falls further. */}
				<span
					aria-hidden
					className="absolute bottom-3 left-2 h-10 w-1/2 -rotate-[4deg] bg-black/45 blur-[9px]"
				/>
				<span
					aria-hidden
					className="absolute right-2 bottom-3 h-10 w-1/2 rotate-[4deg] bg-black/45 blur-[9px]"
				/>
				<div className="relative drop-shadow-[0_1px_1.5px_rgba(20,20,30,0.35)] dark:brightness-[0.9]">
					<div style={{ filter: "url(#receipt-paper)" }}>
						<div
							style={{
								background: PAPER,
								mask: CUT,
								WebkitMask: CUT,
							}}
						>
							<div
								className={`${till.className} px-[22px] pt-8 pb-9 text-[14.5px] leading-[1.32] text-[#2b2b33]`}
							>
								<div style={INK}>
									<div className="text-center uppercase">
										<p className="origin-top scale-y-[1.45] text-[25px] leading-none tracking-[0.04em]">
											UK Data Atlas
										</p>
										<p className="mt-5">
											The atlas database
										</p>
										<p>{release}</p>
									</div>
									<dl className="mt-4">
										<Line label="Place">{place.name}</Line>
										<Line label="Area code">
											{place.code}
										</Line>
										<Line label="Period">
											{receipt.period}
										</Line>
									</dl>
									<Rule of="=" />
									<p className="mt-1 uppercase">
										1 x {receipt.label}
									</p>
									<p className="pl-[3ch] uppercase">
										{receipt.unit}
									</p>
									<p className="mt-3 mb-4 flex items-end justify-between gap-3 uppercase">
										<span className="origin-bottom scale-y-[1.5] text-[21px] leading-none">
											Total
										</span>
										<span className="origin-bottom scale-y-[1.5] text-[29px] leading-none">
											{receipt.value}
										</span>
									</p>
									<Rule of="=" />
									<dl>
										<Line label="Method">
											{receipt.method}
										</Line>
										<dd className="pl-[3ch] uppercase">
											{receipt.working}
										</dd>
										<Line label="Licence">OGL v3.0</Line>
										<Line label="Commercial use">Yes</Line>
									</dl>
									<Rule of="-" />
									<p className="uppercase">Credit to print</p>
									<p className="text-[13px] leading-[1.35]">
										{receipt.credit}
									</p>
									<Rule of="-" />
								</div>
								{/* Without the wear, so that it still scans. */}
								<div className="my-4">
									<Bars code={place.code} />
								</div>
								<div
									style={INK}
									className="text-center uppercase"
								>
									<p className="-mt-2.5 tracking-[0.35em]">
										{place.code}
									</p>
									<p className="mt-4">
										Please keep for your records
									</p>
								</div>
							</div>
						</div>
					</div>
				</div>
			</div>
			<style>{`@keyframes receipt-print{from{clip-path:inset(-10px -20px 100% -20px)}to{clip-path:inset(-10px -20px -30px -20px)}}`}</style>
		</div>
	);
}

import type { ComponentProps } from "react";

const TRACK =
	"[&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-slate-900/15 [&::-moz-range-track]:h-1 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-slate-900/15";
const THUMB =
	"[&::-webkit-slider-thumb]:-mt-2 [&::-webkit-slider-thumb]:size-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-solid [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-[var(--thumb)] [&::-webkit-slider-thumb]:shadow-[0_1px_4px_rgb(15_23_42/0.35)] [&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-[var(--thumb)]";

export default function Slider({
	colour,
	value,
	onChange,
	...input
}: Omit<
	ComponentProps<"input">,
	"type" | "value" | "onChange" | "className" | "style"
> & {
	colour: string;
	value: number;
	onChange: (value: number) => void;
}) {
	return (
		<input
			{...input}
			type="range"
			value={value}
			onChange={({ target }) => onChange(Number(target.value))}
			style={{ "--thumb": colour } as React.CSSProperties}
			className={`block h-6 w-full cursor-pointer appearance-none rounded-full bg-transparent outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#257de0] ${TRACK} ${THUMB}`}
		/>
	);
}

/** How far a pointer moves before a press becomes a drag, in pixels. */
const SLOP = 6;

/** The speed, in pixels a millisecond, that opens or closes a sheet. */
const FLICK = 0.4;

/** Whether a press has moved up or down enough to be a drag. */
export const isVerticalDrag = (across: number, down: number) =>
	Math.abs(down) >= SLOP && Math.abs(down) > Math.abs(across);

/** Whether a sheet let go of at `height`, moving up at `speed`, opens. */
export const opensOnRelease = (height: number, full: number, speed: number) =>
	Math.abs(speed) > FLICK ? speed > 0 : height > full / 2;

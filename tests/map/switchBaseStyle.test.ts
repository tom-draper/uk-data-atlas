import { afterEach, expect, it, vi } from "vitest";
import { switchBaseStyle } from "@/lib/map/switchBaseStyle";

type SwitchableMap = Parameters<typeof switchBaseStyle>[0];

function start() {
	let respond = (_response: unknown) => {};
	vi.stubGlobal("fetch", () => new Promise((resolve) => (respond = resolve)));
	const calls: string[] = [];
	const map = {
		setStyle: () => calls.push("setStyle"),
		on: () => calls.push("listen"),
		off: () => calls.push("stop"),
	} as unknown as SwitchableMap;
	const stop = switchBaseStyle(map, "https://example.com/dark.json", {
		onChange: () => calls.push("change"),
		onIdle: () => {},
	});
	const arrive = async () => {
		respond({ ok: true, json: async () => ({ version: 8 }) });
		await new Promise((resolve) => setTimeout(resolve));
	};
	return { calls, stop, arrive };
}

afterEach(() => vi.unstubAllGlobals());

it("listens for the new style only once it replaces the old one", async () => {
	const { calls, arrive } = start();
	expect(calls).toEqual([]);
	await arrive();
	expect(calls).toEqual(["change", "setStyle", "listen"]);
});

it("leaves the map alone when stopped before the style arrives", async () => {
	const { calls, stop, arrive } = start();
	stop();
	await arrive();
	expect(calls).toEqual(["stop"]);
});

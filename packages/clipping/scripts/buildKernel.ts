import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Compile kernel.c into kernelWasm.ts. Needs clang and wasm-ld, which nothing
 * else in the repository does, so the result is committed.
 */
const source = join(import.meta.dirname, "../src/kernel.c");
const target = join(import.meta.dirname, "../src/kernelWasm.ts");
const directory = mkdtempSync(join(tmpdir(), "clipping-kernel-"));
const compiled = join(directory, "kernel.wasm");
try {
	execFileSync(
		"clang",
		[
			"--target=wasm32",
			"-O3",
			"-nostdlib",
			"-ffreestanding",
			// Fused operations would round differently from JavaScript.
			"-ffp-contract=off",
			"-mbulk-memory",
			"-Wall",
			"-Wextra",
			"-Wl,--no-entry",
			"-Wl,--export=__stack_pointer",
			"-Wl,-z,stack-size=1048576",
			"-Wl,--strip-all",
			"-o",
			compiled,
			source,
		],
		{ stdio: "inherit" },
	);
	writeFileSync(
		target,
		`// Compiled from kernel.c by scripts/buildKernel.ts. Do not edit.\nexport const KERNEL =\n\t"${readFileSync(compiled).toString("base64")}";\n`,
	);
} finally {
	rmSync(directory, { recursive: true });
}

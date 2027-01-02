import { prepareStageCodeInputs, stageCodeInputs } from "./code.mjs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { STAGING_DIR } from "../../../packages/datasets/src/declaration/sources.ts";
import { sha256FileHexSync, sha256Hex } from "../lib/hash.ts";
import { readJsonSync } from "../lib/json.ts";

const VERSION = 4;
export const KEY_VERSION = 3;
const repositoryRoot = fileURLToPath(new URL("../../../", import.meta.url));

// Where the stages write. A stage's outputs are the files here it changes.
const OUTPUT_ROOTS = ["data/build", "public/data"];
// Environment variables a stage's output depends on.
const ENVIRONMENT = ["MAXIMUM_DISCOVERED_STEPS"];

/** What a stat says about a file. The inode only distinguishes files. */
const stampOf = (stats) => ({
	size: stats.size,
	mtimeMs: stats.mtimeMs,
	ino: stats.ino,
});

/** Size and mtime of every file under `directory`, keyed by repo path. */
function stampFiles(root, directory, stamps = new Map(), excluded = new Set()) {
	if (excluded.has(directory)) return stamps;
	const target = statSync(join(root, directory), { throwIfNoEntry: false });
	if (!target) return stamps;
	if (target.isFile()) {
		stamps.set(directory, stampOf(target));
		return stamps;
	}
	let entries;
	try {
		entries = readdirSync(join(root, directory), { withFileTypes: true });
	} catch (error) {
		if (error?.code === "ENOENT" || error?.code === "ENOTDIR")
			return stamps;
		throw error;
	}
	for (const entry of entries) {
		const path = join(directory, entry.name);
		const stats = statSync(join(root, path), { throwIfNoEntry: false });
		if (!stats) continue;
		if (stats.isDirectory()) stampFiles(root, path, stamps, excluded);
		else if (stats.isFile()) stamps.set(path, stampOf(stats));
	}
	return stamps;
}

/** Size and mtime of a file, or of every file under a folder, by repo path. */
function stampPath(root, path, stamps = new Map()) {
	const stats = statSync(join(root, path), { throwIfNoEntry: false });
	if (stats?.isFile()) stamps.set(path, stampOf(stats));
	else if (stats?.isDirectory()) stampFiles(root, path, stamps);
	return stamps;
}

/**
 * The fingerprint the website data's manifest records, which the website's
 * build checks. It follows imports the bundler drops (types-only ones) and
 * files its stage never imports, so the stage's code key does not cover it.
 */
function readPrecompilerFingerprint(root) {
	const module = join(root, "pipeline/src/precompile/fingerprint.mjs");
	return execFileSync(
		process.execPath,
		[
			"--import",
			"tsx",
			"--input-type=module",
			"--eval",
			`const { precompileFingerprints } = await import(${JSON.stringify(module)});
process.stdout.write((await precompileFingerprints(${JSON.stringify(root)})).pipeline);`,
		],
		{ cwd: root, encoding: "utf8" },
	);
}

/**
 * The paths a stage owns, and may change: its declared `writes`, `outputs` and
 * `requiredOutputs`. A stage that declares none is tracked across all of
 * OUTPUT_ROOTS, so it must run alone.
 */
export function stageScope(stage) {
	const paths = [
		...(stage.writes ?? []),
		...(stage.outputs ?? []),
		...(stage.requiredOutputs ?? []),
	];
	return paths.length ? [...new Set(paths)] : null;
}

/**
 * The repo's code and config files: everything git tracks or would track,
 * less tests and docs. Stage-specific code inputs are selected from this list.
 */
function gitCodeFiles(root) {
	return execFileSync(
		"git",
		["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
		{ cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
	)
		.split("\0")
		.filter(
			(path) =>
				path &&
				!path.endsWith(".md") &&
				!/(^|\/)tests?\//.test(path) &&
				!/^(docs|deploy|\.github)\//.test(path),
		);
}

function hashCode(root, files, hashes = new Map()) {
	const hash = createHash("sha256");
	for (const path of [...new Set(files)].sort()) {
		if (!hashes.has(path)) {
			try {
				hashes.set(path, sha256Hex(readFileSync(join(root, path))));
			} catch (error) {
				if (error?.code !== "ENOENT" && error?.code !== "EISDIR")
					throw error;
				hashes.set(path, null);
			}
		}
		const content = hashes.get(path);
		if (content !== null) hash.update(`${path}\0${content}\0`);
	}
	return hash.digest("hex");
}

/** Hashes raw-data stamps, which are fingerprinted by size and mtime alone. */
function hashStamps(stamps) {
	const hash = createHash("sha256");
	for (const path of [...stamps.keys()].sort()) {
		const { size, mtimeMs } = stamps.get(path);
		hash.update(`${path}\0${size}:${mtimeMs}\0`);
	}
	return hash.digest("hex");
}

/** A stage's output digest: its paths and their contents, never their mtimes. */
function hashOutputs(outputs) {
	const hash = createHash("sha256");
	for (const path of [...outputs.keys()].sort())
		hash.update(`${path}\0${outputs.get(path).sha256}\0`);
	return hash.digest("hex");
}

const sameStamp = (a, b) =>
	Boolean(a && b) && a.size === b.size && a.mtimeMs === b.mtimeMs;

/**
 * The same file, unchanged: size, mtime and inode all match. A record from
 * before inodes were kept has none, and then size and mtime decide.
 */
const sameFile = (a, b) =>
	sameStamp(a, b) &&
	(a.ino === undefined || b.ino === undefined || a.ino === b.ino);

/** Names a file by inode, size and mtime, so its links share a hash. */
const identityOf = (stamp) =>
	stamp.ino ? `${stamp.ino}:${stamp.size}:${stamp.mtimeMs}` : null;

/** Reads recorded outputs, upgrading `size:mtimeMs` strings from old records. */
function readOutputs(outputs) {
	return Object.fromEntries(
		Object.entries(outputs ?? {}).map(([path, value]) => {
			if (typeof value !== "string") return [path, value];
			const [size, mtimeMs] = value.split(":").map(Number);
			return [path, { size, mtimeMs, sha256: null }];
		}),
	);
}

/**
 * Remembers each stage's inputs and outputs between builds, so a stage is
 * skipped when nothing it reads has changed and what it wrote is still there.
 *
 * A stage's key hashes its command, local imports and shared config, raw-file
 * sizes and mtimes in its declared raw inputs (or all of data/source/ when
 * none are declared), the relevant environment, and dependencies'
 * outputs. Its outputs are the files under OUTPUT_ROOTS it created or
 * changed, plus any in the folders it declares as `outputs`. Each is recorded
 * with its size, mtime, inode and SHA-256, and the stage's output digest hashes the
 * contents, so a stage that rewrites identical bytes changes nothing downstream.
 * Size, mtime and inode only decide whether a file must be hashed again; a hash
 * the stage recorded while writing, or one held by a link to the same file, is
 * used instead of reading the file. A file belongs
 * to the last stage that wrote it.
 *
 * @param {{
 *   root?: string,
 *   stateFile?: string,
 *   outputRoots?: string[],
 *   dataDirectory?: string,
 *   codeFiles?: (stage: { name: string, args: string[], codeInputs?: string[] }) => string[],
 *   precompilerFingerprint?: (root: string) => string,
 *   keyVersion?: number,
 *   environment?: Record<string, string | undefined>,
 *   hashFile?: (path: string) => string,
 * }} [options]
 */
export function createStageCache({
	root = repositoryRoot,
	stateFile = resolve(
		root,
		process.env.DATA_BUILD_CACHE_DIR ?? ".cache/data-build",
		"stages.json",
	),
	outputRoots = OUTPUT_ROOTS,
	dataDirectory = "data/source",
	codeFiles,
	precompilerFingerprint = readPrecompilerFingerprint,
	keyVersion = KEY_VERSION,
	environment = process.env,
	hashFile = sha256FileHexSync,
} = {}) {
	let state;
	let previousStages = {};
	try {
		state = readJsonSync(stateFile);
		previousStages = state?.stages ?? {};
		if (state?.version !== VERSION) state = null;
		else
			for (const record of Object.values(state.stages ?? {}))
				record.outputs = readOutputs(record.outputs);
	} catch {
		state = null;
	}
	state ??= {
		version: VERSION,
		stages: Object.fromEntries(
			Object.entries(previousStages).map(([name, record]) => [
				name,
				{
					key: null,
					digest: null,
					outputs: readOutputs(record.outputs),
				},
			]),
		),
	};

	const inputs = new Map();
	let files = null;
	const generated = new Set();
	const stageInputs = new Map();
	let precompiler;
	const currentInputs = (stage) => {
		const selected =
			typeof stage.rawInputs === "function"
				? stage.rawInputs(root)
				: (stage.rawInputs ?? [""]);
		const paths = Array.isArray(selected) ? selected : selected.paths;
		const presence = Array.isArray(selected) ? [] : selected.presence;
		const key = JSON.stringify([paths, presence]);
		if (inputs.has(key)) return inputs.get(key);
		const data = new Map();
		for (const path of paths)
			stampFiles(
				root,
				join(dataDirectory, path),
				data,
				// Staged sources are not built, so they are not an input.
				new Set([...outputRoots, join(dataDirectory, STAGING_DIR)]),
			);
		data.delete(join(dataDirectory, ".source-release.json"));
		const existing = presence
			.map((path) => {
				try {
					statSync(join(root, dataDirectory, path));
					return [path, true];
				} catch {
					return [path, false];
				}
			})
			.sort(([left], [right]) => left.localeCompare(right));
		const digest = sha256Hex(
			JSON.stringify({
				data: hashStamps(data),
				existing,
				environment: ENVIRONMENT.map(
					(name) => environment[name] ?? null,
				),
				node: process.versions.node,
			}),
		);
		inputs.set(key, digest);
		return digest;
	};

	// Imports are keyed by the bundle they make, and only the `hashed` files
	// by their own text; see code.mjs.
	const rememberCode = (name, { hashed, ...code }, hashes) => {
		stageInputs.set(
			name,
			sha256Hex(
				JSON.stringify({
					...code,
					files: hashCode(root, hashed ?? code.files, hashes),
				}),
			),
		);
	};
	const codeFor = (stage) => {
		if (!stageInputs.has(stage.name)) {
			if (!codeFiles) files ??= gitCodeFiles(root);
			rememberCode(
				stage.name,
				codeFiles
					? { files: codeFiles(stage) }
					: stageCodeInputs(root, stage, files),
			);
		}
		return stageInputs.get(stage.name);
	};

	let snapshot = null;
	const currentSnapshot = () => {
		if (snapshot) return snapshot;
		snapshot = new Map();
		for (const directory of outputRoots)
			stampFiles(root, directory, snapshot);
		return snapshot;
	};

	// What each running stage's scope held when it began.
	const begun = new Map();
	// The output trees when a scoped stage began, to find what it changed
	// outside its paths. An audited stage also notes the raw sources, which
	// only `sources` may change.
	const watched = new Map();
	// The stages that ran at the same time as each stage that is running or
	// has just finished. Whatever a stage changed inside the paths of one of
	// these cannot be told from that stage's own writes.
	const alongside = new Map();
	// The paths every stage that has begun owns.
	const owned = new Map();
	const fullScan = (audit = false) => {
		const stamps = new Map();
		for (const directory of outputRoots)
			stampFiles(root, directory, stamps);
		if (audit) stampFiles(root, dataDirectory, stamps);
		return stamps;
	};
	// A file a stage owns, or what it passes through on the way to it: the
	// temporary file a database is written to before it is renamed into place
	// (`x.sqlite.tmp` or `x.sqlite.<id>.tmp`), and SQLite's journal beside it.
	const within = (scope, path) =>
		scope.some(
			(own) =>
				path === own ||
				path.startsWith(`${own}/`) ||
				(path.startsWith(own) &&
					/^([.-][\w.-]*)?(\.tmp|-journal|-wal|-shm)$/.test(
						path.slice(own.length),
					)),
		);
	// A stage's scratch directory, made with `mkdtemp` beside its output
	// (`.postcode-index-PntIuI/`) and removed when the stage ends. A stage
	// running at the same time sees it come and go, and it is no output.
	const scratch = (path) => /(^|\/)\.[\w-]+-[A-Za-z0-9]{6}\//.test(path);
	const scopedSnapshot = (scope) => {
		const stamps = new Map();
		for (const path of scope) stampPath(root, path, stamps);
		return stamps;
	};
	// A required file exists, or a required folder holds at least one file.
	const isPresent = (path) => {
		if (fileStamp(path)) return true;
		const stats = statSync(join(root, path), { throwIfNoEntry: false });
		return stats?.isDirectory() ? stampFiles(root, path).size > 0 : false;
	};
	const fileStamp = (path) => {
		const stats = statSync(join(root, path), { throwIfNoEntry: false });
		return stats?.isFile() ? stampOf(stats) : undefined;
	};

	// Read when a stage is keyed, never with the code scanned ahead of the
	// build: it covers files that earlier stages generate. Undefined, and so
	// left out of the key, for every other stage.
	const precompilerFor = (stage) =>
		stage.precompilerFingerprint
			? (precompiler ??= precompilerFingerprint(root))
			: undefined;

	const keyFor = (stage, dependencyDigests) =>
		sha256Hex(
			JSON.stringify({
				version: keyVersion,
				args: stage.args,
				inputs: currentInputs(stage),
				code: codeFor(stage),
				precompiler: precompilerFor(stage),
				dependencies: dependencyDigests,
			}),
		);

	const writeJson = (path, value) => {
		mkdirSync(dirname(path), { recursive: true });
		const temporary = `${path}.${process.pid}.tmp`;
		writeFileSync(temporary, `${JSON.stringify(value)}\n`);
		renameSync(temporary, path);
	};
	const save = () => writeJson(stateFile, state);

	/** Recorded output entries that carry a hash, by path. */
	const knownHashes = () => {
		const known = new Map();
		for (const record of Object.values(state.stages))
			for (const [path, entry] of Object.entries(record.outputs))
				if (entry.sha256) known.set(path, entry);
		return known;
	};

	/**
	 * Output records for these files. A file is read and hashed only when no
	 * hash can be trusted: its own record, or a link to a file already hashed,
	 * needs the same size, mtime and inode.
	 */
	const withHashes = (stamps, known = knownHashes()) => {
		const linked = new Map();
		for (const entry of known.values()) {
			const identity = identityOf(entry);
			if (identity && !linked.has(identity))
				linked.set(identity, entry.sha256);
		}
		return new Map(
			[...stamps]
				.sort(([a], [b]) => a.localeCompare(b))
				.map(([path, stamp]) => {
					const entry = known.get(path);
					const identity = identityOf(stamp);
					let sha256;
					if (entry && sameFile(entry, stamp)) sha256 = entry.sha256;
					else if (identity && linked.has(identity))
						sha256 = linked.get(identity);
					else sha256 = hashFile(join(root, path));
					if (identity) linked.set(identity, sha256);
					return [path, { ...stampOf(stamp), sha256 }];
				}),
		);
	};

	/**
	 * Whether these files still hold what the record says. One with a new mtime
	 * but the same size is hashed, as a check or a script may have written the
	 * same bytes again, and its new stamp is kept so it is hashed only once.
	 * The stamps of every file are compared first, so nothing is hashed when one
	 * is missing or has another size.
	 */
	const holdsRecorded = (record, paths) => {
		const rewritten = [];
		for (const path of paths) {
			const entry = record.outputs[path];
			const stamp = fileStamp(path);
			if (!entry || !stamp) return false;
			if (sameStamp(stamp, entry)) continue;
			if (!entry.sha256 || stamp.size !== entry.size) return false;
			rewritten.push([path, entry, stamp]);
		}
		for (const [path, { sha256 }, stamp] of rewritten) {
			if (hashFile(join(root, path)) !== sha256) return false;
			record.outputs[path] = { ...stamp, sha256 };
		}
		return true;
	};

	/** Every stage the named one depends on, directly or not, from the records. */
	const upstreamOf = (name) => {
		const seen = new Set();
		const visit = (current) => {
			for (const dependency of state.stages[current]?.dependencies ?? [])
				if (!seen.has(dependency)) {
					seen.add(dependency);
					visit(dependency);
				}
		};
		visit(name);
		return seen;
	};

	const adoptionOutputs = (stage) => {
		const snapshot = currentSnapshot();
		// A stage that writes checked-in files has outputs outside the roots.
		const after = {
			has: (path) => snapshot.has(path) || Boolean(fileStamp(path)),
			get: (path) => snapshot.get(path) ?? fileStamp(path),
			keys: () => snapshot.keys(),
		};
		const previous = previousStages[stage.name]?.outputs;
		const paths = new Set([
			...Object.keys(previous ?? {}),
			...(stage.requiredOutputs ?? []),
		]);
		// A required folder stands for the files in it.
		for (const folder of stage.requiredOutputs ?? []) {
			if (after.has(folder)) continue;
			const inside = [...after.keys()].filter((path) =>
				path.startsWith(`${folder}/`),
			);
			if (!inside.length) continue;
			paths.delete(folder);
			for (const path of inside) paths.add(path);
		}
		for (const folder of stage.outputs ?? []) {
			const found = [...after.keys()].filter(
				(path) => path === folder || path.startsWith(`${folder}/`),
			);
			if (!found.length)
				throw new Error(
					`Cannot adopt ${stage.name}: missing output ${folder}`,
				);
			for (const path of found) paths.add(path);
		}
		if (!paths.size && !previous)
			throw new Error(
				`Cannot adopt ${stage.name}: no output inventory. Build this stage first.`,
			);
		for (const path of paths)
			if (!after.has(path))
				throw new Error(
					`Cannot adopt ${stage.name}: missing output ${path}`,
				);
		return new Map(
			[...paths].sort().map((path) => [path, after.get(path)]),
		);
	};

	// A stage that is no longer running, whether or not it recorded anything.
	const end = (name) => {
		begun.delete(name);
		watched.delete(name);
		alongside.delete(name);
	};

	return {
		lastTiming(name) {
			return state.stages[name]?.timing ?? null;
		},

		/** A stage that stopped and recorded nothing is no longer running. */
		end,

		recordTiming(name, timing) {
			// A stage with a timing is no longer running, even if it failed.
			end(name);
			state.stages[name] ??= { key: null, digest: null, outputs: {} };
			state.stages[name].timing = timing;
			save();
		},

		writeBuildSummary(summary) {
			writeJson(join(dirname(stateFile), "last-build.json"), summary);
		},

		async prepareCode(stages, jobs) {
			if (codeFiles || jobs < 2) return;
			const candidates = stages.filter(
				(stage) =>
					stage.cacheable !== false && state.stages[stage.name]?.key,
			);
			if (candidates.length < 2) return;
			files ??= gitCodeFiles(root);
			const hashes = new Map();
			for (const [name, code] of await prepareStageCodeInputs(
				root,
				candidates,
				files,
			))
				rememberCode(name, code, hashes);
		},

		/** Validate every selected stage before writing any adoption records. */
		validateAdoption(stages) {
			for (const stage of stages) adoptionOutputs(stage);
		},

		/** Trust the existing output bytes without running their producer. */
		adopt(stage, dependencyDigests) {
			const outputs = withHashes(adoptionOutputs(stage));
			const digest = hashOutputs(outputs);
			state.stages[stage.name] = {
				timing: state.stages[stage.name]?.timing,
				key: keyFor(stage, dependencyDigests),
				dependencies: stage.dependencies ?? [],
				digest,
				outputs: Object.fromEntries(outputs),
			};
			save();
			return { digest, files: [...outputs.keys()] };
		},

		/** The recorded digest, optionally limited to verified, exact files. */
		outputDigest(name, paths) {
			const record = state.stages[name];
			if (!record?.digest) return null;
			if (!paths) return record.digest;
			if (!holdsRecorded(record, paths)) return null;
			const outputs = new Map();
			for (const path of paths) {
				const entry = record.outputs[path];
				if (!entry.sha256) return null;
				outputs.set(path, entry);
			}
			return `files:${hashOutputs(outputs)}`;
		},

		/**
		 * The stage's output digest if it can be skipped, else null. It can be
		 * skipped when its key is unchanged and every file it wrote still
		 * holds what it did then. Only files with a new mtime are hashed.
		 */
		lookup(stage, dependencyDigests) {
			const record = state.stages[stage.name];
			if (!record || record.key !== keyFor(stage, dependencyDigests))
				return null;
			// A required output that is gone is recreated by its stage.
			if (stage.requiredOutputs?.some((path) => !isPresent(path)))
				return null;
			return holdsRecorded(record, Object.keys(record.outputs))
				? record.digest
				: null;
		},

		/**
		 * Call before a stage runs. Notes the files already there, and
		 * invalidates the stage's record so a failed run is never reused. A stage
		 * with a declared scope is tracked within it, so others can run beside
		 * it. Pass the stage; a bare name tracks the whole output tree. `audit`
		 * also notes the whole tree, for `undeclaredChanges`; only one stage may
		 * run then.
		 */
		begin(stage, { audit = false } = {}) {
			const name = typeof stage === "string" ? stage : stage.name;
			const scope = typeof stage === "string" ? null : stageScope(stage);
			// A stage tracked across the whole tree must have it to itself.
			if (
				[...begun].some(
					([other, entry]) =>
						other !== name && (!scope || !entry.scope),
				)
			)
				throw new Error(
					`Cannot begin ${name} beside a running stage without a declared scope. Pass the stage, not its name, to begin().`,
				);
			// A stage that owns paths must change nothing else. The trees are
			// small enough to stat whole, and the check is made when it ends.
			if (scope) {
				watched.set(name, { audit, tree: fullScan(audit) });
				owned.set(name, scope);
				const together = new Set(
					[...begun.keys()].filter((other) => other !== name),
				);
				alongside.set(name, together);
				for (const other of together) alongside.get(other)?.add(name);
			}
			begun.set(name, {
				scope,
				before: scope ? scopedSnapshot(scope) : currentSnapshot(),
			});
			const record = state.stages[name];
			if (!record || record.key === null) return;
			record.key = null;
			save();
		},

		/**
		 * After a stage ran: the files it changed or removed outside its
		 * declared scope, which its record would otherwise miss and which
		 * belong to another stage or to none. A file inside the scope of a stage
		 * that ran at the same time is left out, as either may have written
		 * it. A stage that began with `audit` also has raw sources counted,
		 * since one that changes them would stale every stage's key, and the
		 * build runs it alone, so nothing is left out. A stage with no scope
		 * has nothing to be outside of.
		 */
		undeclaredChanges(stage) {
			const watch = watched.get(stage.name);
			watched.delete(stage.name);
			const together = alongside.get(stage.name) ?? new Set();
			// The record of who ran together stays until the next stage begins.
			const scope = stageScope(stage);
			if (!watch || !scope) return [];
			const after = fullScan(watch.audit);
			const paths = new Set([...watch.tree.keys(), ...after.keys()]);
			return [...paths]
				.filter(
					(path) =>
						!sameFile(watch.tree.get(path), after.get(path)) &&
						!within(scope, path) &&
						!scratch(path) &&
						![...together].some((other) =>
							within(owned.get(other) ?? [], path),
						),
				)
				.sort();
		},

		/**
		 * Records a stage that just ran successfully, after `begin`, and returns its output
		 * digest. Pass `cacheable: false` for a stage that is never skipped;
		 * its effects reach later stages through their inputs instead.
		 */
		record(stage, dependencyDigests, { cacheable = true } = {}) {
			const { scope, before } = begun.get(stage.name) ?? {
				scope: null,
				before: currentSnapshot(),
			};
			begun.delete(stage.name);
			snapshot = null;
			const after = scope ? scopedSnapshot(scope) : currentSnapshot();
			for (const [path, stamp] of after)
				if (!sameFile(before.get(path), stamp)) generated.add(path);
			// A scoped stage can keep earlier files outside its scope.
			const afterStamp = (path) =>
				after.get(path) ?? (scope ? fileStamp(path) : undefined);
			if (!cacheable) {
				let changed = false;
				for (const [path, stamp] of after) {
					if (sameFile(before.get(path), stamp)) continue;
					for (const record of Object.values(state.stages)) {
						if (path in record.outputs) {
							delete record.outputs[path];
							changed = true;
						}
					}
				}
				if (changed) save();
				// A stage with a declared scope writes only build outputs, so the
				// raw inputs and code keys of the stages beside it still hold.
				if (!scope) {
					inputs.clear();
					files = null;
					stageInputs.clear();
					precompiler = undefined;
				}
				return null;
			}
			const outputs = new Map();
			// Hashes of unchanged files come from records the next loop prunes.
			const known = knownHashes();
			const rewritten = [];
			for (const [path, stamp] of after)
				if (!sameFile(before.get(path), stamp)) {
					rewritten.push(path);
					outputs.set(path, stamp);
				}
			// Rewriting checked-in code changes what later stages hash as code.
			const codeChanged = [...after].some(
				([path, stamp]) =>
					!sameFile(before.get(path), stamp) &&
					!outputRoots.some((root) => path.startsWith(`${root}/`)),
			);
			if (codeChanged) {
				files = null;
				stageInputs.clear();
				precompiler = undefined;
			}
			for (const [name, record] of Object.entries(state.stages)) {
				let taken = false;
				for (const path of rewritten)
					if (path in record.outputs) {
						delete record.outputs[path];
						taken = true;
					}
				// Rewriting a downstream stage's file can leave this stage's digest
				// unchanged, so that stage must rebuild to restore its own bytes.
				if (
					taken &&
					name !== stage.name &&
					upstreamOf(name).has(stage.name)
				)
					record.key = null;
			}
			const previous = state.stages[stage.name]?.outputs ?? {};
			// Files from an earlier run that this run left untouched.
			for (const [path, entry] of Object.entries(previous))
				if (sameStamp(afterStamp(path), entry))
					outputs.set(path, afterStamp(path));
			// A stage that reuses its own earlier files declares the folders it
			// owns, and claims every file in them no other stage wrote.
			if (stage.outputs?.length) {
				const owned = new Set();
				for (const [name, record] of Object.entries(state.stages))
					if (name !== stage.name)
						for (const path of Object.keys(record.outputs))
							owned.add(path);
				for (const [path, stamp] of after)
					if (
						!owned.has(path) &&
						stage.outputs.some((folder) =>
							path.startsWith(`${folder}/`),
						)
					)
						outputs.set(path, stamp);
			}
			const hashed = withHashes(outputs, known);
			const digest = hashOutputs(hashed);
			state.stages[stage.name] = {
				timing: state.stages[stage.name]?.timing,
				key: keyFor(stage, dependencyDigests),
				dependencies: stage.dependencies ?? [],
				digest,
				outputs: Object.fromEntries(hashed),
			};
			save();
			return digest;
		},

		/** Files created or rewritten during this build that still exist. */
		generatedFiles() {
			return [...generated].flatMap((path) => {
				const stamp = fileStamp(path);
				return stamp ? [[path, stamp.size]] : [];
			});
		},

		/** Where the cache lives, for messages. */
		location: relative(process.cwd(), stateFile) || stateFile,
	};
}

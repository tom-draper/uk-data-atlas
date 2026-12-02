import { readFile } from "fs/promises";
import { join } from "path";
import { SOURCE_DATA } from "../paths.ts";

/**
 * Reads a file relative to data/. This is raw source data, which is not synced
 * to public/data: that only holds files served to the browser.
 */
export const readSource = (path: string) =>
	readFile(join(SOURCE_DATA, path), "utf8");

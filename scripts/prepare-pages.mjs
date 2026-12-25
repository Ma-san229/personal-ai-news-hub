import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join, relative, sep, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { transform } from "esbuild";

// Build the actual Pages artifact in a fresh directory. Never mutate the
// readable source, collected reports, or the checked-in archive.
const source = fileURLToPath(new URL("../pages/", import.meta.url));
if (process.argv.length !== 3) throw new Error("Usage: node scripts/prepare-pages.mjs <new-output-directory>");
const output = resolve(process.argv[2]);
const withinSource=relative(source,output);
if (!withinSource || (!isAbsolute(withinSource) && withinSource !== ".." && !withinSource.startsWith(".."+sep))) throw new Error("Output must be outside pages");
// mkdir intentionally fails when the output already exists (including source).
await mkdir(output);
await cp(source, output, { recursive: true });
const cssPath = join(output, "styles.css");
const original = await readFile(cssPath, "utf8");
const result = await transform(original, { loader:"css", minify:true, sourcefile:"styles.css", legalComments:"inline" });
if (result.warnings.length) throw new Error("CSS build reported warnings");
await writeFile(cssPath, result.code);
console.log(JSON.stringify({
  cssBytes: { original: Buffer.byteLength(original), artifact: Buffer.byteLength(result.code) },
  cssGzipBytes: { original: gzipSync(original).length, artifact: gzipSync(result.code).length },
}));

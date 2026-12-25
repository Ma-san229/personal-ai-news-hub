import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join, relative, sep, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build, transform } from "esbuild";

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
// Bundle independently at the existing public entry URLs. Old modules and
// historical HTML stay byte-identical. Separate entry builds avoid adding a new
// shared-chunk URL and preserve the browser's normal ESM loading semantics.
const js = {};
for(const entry of ["app.js","daily-page.mjs","review-page.mjs"]){
  const bundled=await build({
    absWorkingDir:source, entryPoints:[entry], outfile:join(output,entry),
    bundle:true, minify:true, format:"esm", platform:"browser", target:"es2022",
    legalComments:"inline", metafile:true, write:false, logLevel:"silent",
  });
  if(bundled.warnings.length || bundled.outputFiles.length!==1 ||
     Object.values(bundled.metafile.outputs).some(info=>info.imports.length)){
    throw Error("Unexpected JS bundle dependency or output: "+entry);
  }
  const originals=await Promise.all(Object.keys(bundled.metafile.inputs).map(path=>readFile(join(source,path))));
  const artifact=bundled.outputFiles[0].contents;
  const originalBytes=originals.reduce((sum,b)=>sum+b.length,0);
  const originalGzip=originals.reduce((sum,b)=>sum+gzipSync(b).length,0);
  js[entry]={originalRequests:originals.length,artifactRequests:1,originalBytes,artifactBytes:artifact.length,originalGzipBytes:originalGzip,artifactGzipBytes:gzipSync(artifact).length};
  if(artifact.length>=originalBytes || js[entry].artifactGzipBytes>=originalGzip)throw Error("JS bundle did not reduce size: "+entry);
  await writeFile(join(output,entry),artifact);
}
const html=await readFile(join(output,"index.html"),"utf8");
const inlineCandidate=html.replace('<link rel="stylesheet" href="./styles.css" />',"<style>"+result.code+"</style>");
const inlineCssTrial={externalColdGzipBytes:gzipSync(html).length+gzipSync(result.code).length,inlineColdGzipBytes:gzipSync(inlineCandidate).length,externalWarmHtmlGzipBytes:gzipSync(html).length,inlineWarmHtmlGzipBytes:gzipSync(inlineCandidate).length};
console.log(JSON.stringify({
  js, inlineCssTrial,
  cssBytes: { original: Buffer.byteLength(original), artifact: Buffer.byteLength(result.code) },
  cssGzipBytes: { original: gzipSync(original).length, artifact: gzipSync(result.code).length },
}));

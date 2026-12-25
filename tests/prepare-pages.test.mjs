import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { gzipSync } from "node:zlib";

async function files(root, prefix="") {
  const entries=await readdir(join(root,prefix),{withFileTypes:true});
  const paths=await Promise.all(entries.map(entry=>entry.isDirectory()
    ?files(root,join(prefix,entry.name)):join(prefix,entry.name)));
  return paths.flat().sort();
}
test("Pages deployment artifact minifies CSS and bundles only the three entry URLs",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"signal-shelf-build-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const output=join(dir,"artifact");
  const original=await readFile("pages/styles.css");
  const metrics=JSON.parse(execFileSync(process.execPath,["scripts/prepare-pages.mjs",output],{encoding:"utf8"}));
  const sourceFiles=await files("pages");
  assert.deepEqual(await files(output),sourceFiles);
  for (const path of [".nojekyll","index.html","daily/index.html","review.html","rss.xml","data/news.json","data/daily-index.json","daily-page.mjs","app.js"]) assert.ok(sourceFiles.includes(path),path);
  assert.ok(sourceFiles.some(path=>path.startsWith("daily/")&&path.endsWith(".json")));
  assert.ok(sourceFiles.some(path=>path.startsWith("daily/")&&path.endsWith(".html")&&path!=="daily/index.html"));
  const entries=["app.js","daily-page.mjs","review-page.mjs"];
  for(const path of sourceFiles.filter(p=>p!=="styles.css"&&!entries.includes(p))) assert.deepEqual(await readFile(join(output,path)),await readFile(join("pages",path)),path);
  for(const entry of entries){
    const bundled=await readFile(join(output,entry));
    const source=await readFile(join("pages",entry));
    assert.notDeepEqual(bundled,source);
    const m=metrics.js[entry];
    assert.ok(m.originalRequests>1);assert.equal(m.artifactRequests,1);
    assert.equal(m.artifactBytes,bundled.length);
    assert.equal(m.artifactGzipBytes,gzipSync(bundled).length);
    assert.ok(m.artifactBytes<m.originalBytes);assert.ok(m.artifactGzipBytes<m.originalGzipBytes);
  }
  console.log("Pages artifact metrics",JSON.stringify(metrics));
  const smokeEnv={...process.env,SIGNAL_SHELF_ARTIFACT:output};
  delete smokeEnv.NODE_TEST_CONTEXT;
  const smoke=execFileSync(process.execPath,["--experimental-default-type=module","--test","tests/fast-home.test.mjs","tests/published-entrypoints.test.mjs"],{encoding:"utf8",env:smokeEnv});
  assert.match(smoke,/# pass 6\b/);
  assert.match(smoke,/# fail 0\b/);
  console.log(smoke);
  const minified=await readFile(join(output,"styles.css"));
  assert.ok(metrics.inlineCssTrial.inlineWarmHtmlGzipBytes>metrics.inlineCssTrial.externalWarmHtmlGzipBytes);
  assert.ok(minified.length<original.length);
  assert.equal(metrics.cssBytes.original,original.length);
  assert.equal(metrics.cssBytes.artifact,minified.length);
  assert.equal(metrics.cssGzipBytes.original,gzipSync(original).length);
  assert.equal(metrics.cssGzipBytes.artifact,gzipSync(minified).length);
  assert.deepEqual(await readFile("pages/styles.css"),original);
  assert.throws(()=>execFileSync(process.execPath,["scripts/prepare-pages.mjs","pages"],{stdio:"ignore"}));
  assert.throws(()=>execFileSync(process.execPath,["scripts/prepare-pages.mjs",output],{stdio:"ignore"}));
  assert.deepEqual(await readFile(join(output,"styles.css")),minified);
});

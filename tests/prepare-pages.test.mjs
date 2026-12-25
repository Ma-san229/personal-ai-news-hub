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
test("Pages deployment artifact minifies only CSS, preserves every other public file",async t=>{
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
  for(const path of sourceFiles.filter(p=>p!=="styles.css")) assert.deepEqual(await readFile(join(output,path)),await readFile(join("pages",path)),path);
  const minified=await readFile(join(output,"styles.css"));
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

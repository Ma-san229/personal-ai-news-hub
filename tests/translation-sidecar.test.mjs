import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile, cp, mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { sourceDigest, validateSidecar, validateSidecarShape } from "../scripts/lib/daily-translations.mjs";

const source = {date:"2026-12-25",sections:[{items:[{
  headline:"原文",sourceExcerpt:"原文の根拠となる抜粋",summary:"原文の要約",
  facts:[{source_url:"https://example.org/article"}],
  structuredSummary:{threeLines:[{text:"事実",evidence:"原文"}]},
},{headline:"要約なし",facts:[{source_url:"https://example.org/other"}]}]}]};
function fixture() {
  return {date:source.date,sourceDigest:sourceDigest(source),translations:{en:{items:{
    "topic-0-0":{source_url:"https://example.org/article",source_headline:"原文",headline:"Original",
      sourceExcerpt:"Excerpt",sourceExcerpt_original:"原文の根拠となる抜粋",
      summary:"Summary",summary_original:"原文の要約",
      structuredSummary:{threeLines:[{text:"Fact",evidence:"原文"}]},structuredSummary_original:source.sections[0].items[0].structuredSummary},
    "topic-0-1":{source_url:"https://example.org/other",source_headline:"要約なし",headline:"No summary"},
  }}}};
}
test("strict source identity and field provenance prevent translated fabricated or stale summaries",()=>{
  assert.deepEqual(validateSidecar(source,fixture()),["en"]);
  for(const mutate of [
    s=>s.date="2026-12-24",
    s=>s.sourceDigest="stale",
    s=>s.translations.fr=s.translations.en,
    s=>s.translations.en.items["topic-9-0"]=s.translations.en.items["topic-0-0"],
    s=>s.translations.en.items["topic-0-0"].source_url="https://example.org/other",
    s=>s.translations.en.items["topic-0-0"].source_headline="違う記事",
    s=>s.translations.en.items["topic-0-0"].headline="<img src=x onerror=alert(1)>",
    s=>s.translations.en.items["topic-0-0"].summary_original="別の要約",
    s=>s.translations.en.items["topic-0-0"].structuredSummary.threeLines[0].evidence="Not the evidence",
    s=>Object.assign(s.translations.en.items["topic-0-1"],{summary:"Invented summary",summary_original:""}),
    s=>s.translations.en.items["topic-0-0"].sourceStatus="fabricated",
  ]) {const x=fixture();mutate(x);assert.deepEqual(validateSidecar(source,x),[]);}
  const regenerated=structuredClone(source);regenerated.sections[0].items.reverse();
  assert.deepEqual(validateSidecar(regenerated,fixture()),[]);
});
test("advertised translations match the corresponding report and locale; stale files may remain unadvertised",async()=>{
  const index=JSON.parse(await readFile("pages/data/daily-index.json","utf8"));
  const names=await readdir("pages/daily");
  for(const name of names.filter(n=>n.endsWith(".i18n.json"))){
    assert.ok(validateSidecarShape(JSON.parse(await readFile("pages/daily/"+name,"utf8"))),name);
  }
  for(const [date,locales] of Object.entries(index.translations||{})){
    assert.ok(index.dates.includes(date));
    assert.ok(names.includes(date+".i18n.json"));
    const report=JSON.parse(await readFile("pages/daily/"+date+".json","utf8"));
    const sidecar=JSON.parse(await readFile("pages/daily/"+date+".i18n.json","utf8"));
    assert.deepEqual(validateSidecar(report,sidecar),locales);
  }
});

test("actual index generation advertises only current sidecars and leaves original reports readable",async t=>{
  const root=await mkdtemp(join(tmpdir(),"daily-i18n-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  await cp("scripts",join(root,"scripts"),{recursive:true});
  await mkdir(join(root,"pages","daily"),{recursive:true});
  await mkdir(join(root,"pages","data"),{recursive:true});
  for(const p of ["daily-view.mjs","editorial-picks.mjs","article-tags.mjs","structured-summary-view.mjs","locale.mjs","news-data.mjs"]){
    await cp("pages/"+p,join(root,"pages",p));
  }
  const reportPath=join(root,"pages","daily",source.date+".json");
  await writeFile(reportPath,JSON.stringify(source));
  await writeFile(join(root,"pages","daily",source.date+".i18n.json"),JSON.stringify(fixture()));
  const rebuild=()=>execFileSync(process.execPath,[join(root,"scripts","update-daily-index.mjs")],{stdio:"pipe"});
  const index=async()=>JSON.parse(await readFile(join(root,"pages","data","daily-index.json"),"utf8"));
  rebuild();
  assert.deepEqual((await index()).translations,{[source.date]:["en"]});
  const stale=structuredClone(source);stale.sections[0].items.reverse();
  await writeFile(reportPath,JSON.stringify(stale));
  rebuild();
  assert.deepEqual((await index()).translations,{});
  assert.deepEqual((await index()).dates,[source.date]);
  assert.deepEqual(JSON.parse(await readFile(reportPath,"utf8")),stale);
});

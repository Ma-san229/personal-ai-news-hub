import test from "node:test";
import assert from "node:assert/strict";
import { calendarModel,renderDateCalendar,renderDigest } from "../pages/daily-view.mjs";

test("calendar uses only real reports and handles sparse and invalid dates",()=>{
 const a=calendarModel("2026-12-25",["2026-12-25","2026-12-24","2026-12-01","2026-11-30","2026-02-30","<script>"]);
 assert.deepEqual(a.monthDays,["2026-12-25","2026-12-24","2026-12-01"]);
 assert.equal(a.cells.length%7,0);
 assert.equal(a.cells.filter(c=>c?.available).length,3);
 assert.equal(a.cells.find(c=>c?.date==="2026-12-25").selected,true);
 assert.equal(a.cells.find(c=>c?.date==="2026-12-02").available,false);
 assert.equal(a.older,"2026-11");
 assert.equal(a.newer,undefined);
});
test("month browsing retains the selected report and works across year and leap-day boundaries",()=>{
 const a=calendarModel("2027-01-01",["2026-12-31","2024-02-29"],"2024-02");
 assert.equal(a.cells.filter(Boolean).length,29);
 assert.equal(a.newer,"2026-12");
 assert.equal(a.monthDays.length,1);
 assert.equal(calendarModel("2027-01-01",["2026-12-31"],"2027-99").month,"2027-01");
 const html=renderDateCalendar("2027-01-01",["2026-12-31"],{root:"../",month:"2026-12",counts:{"2026-12-31":3}});
 assert.match(html,/2026-12-31 公開済み 3記事/);
 assert.match(html,/\.\.\/\?date=2027-01-01&amp;month=2027-01#dateCalendar/);
 assert.match(html,/\.\.\/\?date=2026-12-31#dailyDigest/);
 assert.doesNotMatch(html,/href="[^"]*date=2026-12-30/);
 assert.match(html,/aria-current="date"/);
});
test("empty index keeps current report, unknown and zero counts remain distinct",()=>{
 const html=renderDateCalendar("2026-12-25",[],{currentCount:0,counts:{"2026-12-25":999}});
 assert.match(html,/0記事/);assert.doesNotMatch(html,/999記事/);
 assert.match(html,/aria-current="date"/);
 assert.equal(calendarModel("2026-12-25",null).all.length,1);
});
test("entry renderer preserves digest anchors and renders calendar on historical pages",()=>{
 const body=renderDigest({date:"2026-12-25",sections:[{items:[{headline:"旧記事",facts:[]}]}]},{root:"../",dates:["2026-12-24"]});
 assert.match(body,/<h1>2026年12月25日の技術ニュース<\/h1>/);assert.match(body,/class="digest-layout"/);assert.match(body,/<h2>最近の発行日<\/h2>/);assert.doesNotMatch(body,/<h3>最近の発行日<\/h3>/);assert.match(body,/id="dateCalendar"/);
 assert.match(body,/id="topic-0-0"/);assert.match(body,/id="digestDate"/);
 assert.match(body,/過去の要約一覧/);assert.match(body,/タグなし/);
 assert.match(body,/\.\.\/\?date=2026-12-24#dailyDigest/);
});

import {mkdtemp,mkdir,cp,writeFile,readFile,rm} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {tmpdir} from "node:os";
import {join} from "node:path";
test("index generation retains every valid report beyond 60 dates and RSS stays capped", async t=>{
 const folder=await mkdtemp(join(tmpdir(),"calendar-index-"));
 t.after(()=>rm(folder,{recursive:true,force:true}));
 await mkdir(join(folder,"pages/daily"),{recursive:true});
 await mkdir(join(folder,"pages/data"),{recursive:true});
 await cp("scripts",join(folder,"scripts"),{recursive:true});
 for(const f of ["daily-view.mjs","editorial-picks.mjs","article-tags.mjs","structured-summary-view.mjs","locale.mjs","news-data.mjs"]) await cp("pages/"+f,join(folder,"pages",f));
 for(let n=0;n<70;n++){
   const date=new Date(Date.UTC(2026,0,n+1)).toISOString().slice(0,10);
   await writeFile(join(folder,"pages/daily",date+".json"),JSON.stringify({date,sections:[{items:n===0?[]:[{headline:"sample"}]}]}));
 }
 await writeFile(join(folder,"pages/daily","2026-02-30.json"),"{}");
 await writeFile(join(folder,"pages/daily","2026-12-01.json"),"{broken");
 await writeFile(join(folder,"pages/daily","2026-12-02.json"),JSON.stringify({date:"2026-12-03",sections:[]}));
 execFileSync(process.execPath,[join(folder,"scripts/update-daily-index.mjs")]);
 const index=JSON.parse(await readFile(join(folder,"pages/data/daily-index.json"),"utf8"));
 assert.equal(index.dates.length,70);assert.equal(index.dates.at(-1),"2026-01-01");
 assert.equal(index.counts["2026-01-01"],0);assert.equal(index.counts[index.latest],1);
 assert.equal(index.dates.includes("2026-12-01"),false);
 const rss=await readFile(join(folder,"pages/rss.xml"),"utf8");
 assert.equal((rss.match(/<item>/g)||[]).length,30);
});

import { renderDailyRss } from "./lib/daily-rss.mjs";
import { readdir, readFile, writeFile } from "node:fs/promises";

// pages/daily/ にある日次レポート（YYYY-MM-DD.json）の日付一覧を pages/data/daily-index.json に書く。
// トップページはこの一覧から最新の日次レポートへのリンクを作る。

const root = new URL("../", import.meta.url);
const files = await readdir(new URL("pages/daily/", root)).catch(() => []);
const candidates = files
  .map(name=>/^(\d{4}-\d{2}-\d{2})\.json$/.exec(name)?.[1])
  .filter(date=>date && Number.isFinite(Date.parse(date+"T00:00:00Z")) && new Date(date+"T00:00:00Z").toISOString().slice(0,10)===date)
  .sort().reverse();
const reports = [];
for(let offset=0;offset<candidates.length;offset+=20){
  const batch=await Promise.all(candidates.slice(offset,offset+20).map(async date=>{
    try {
      const report=JSON.parse(await readFile(new URL("pages/daily/"+date+".json",root),"utf8"));
      return report.date===date && Array.isArray(report.sections) && report.sections.every(s=>s && Array.isArray(s.items)) ? report : null;
    } catch {return null;}
  }));
  reports.push(...batch.filter(Boolean));
}
const dates=reports.map(report=>report.date);
const counts = Object.fromEntries(reports.filter(report=>report && Array.isArray(report.sections)).map(report=>[report.date,report.sections.reduce((n,s)=>n+(Array.isArray(s.items)?s.items.length:0),0)]));
await writeFile(
  new URL("pages/data/daily-index.json", root),
  `${JSON.stringify({ updatedAt: new Date().toISOString(), latest: dates[0] ?? null, dates, counts }, null, 2)}\n`,
);
await writeFile(new URL("pages/rss.xml",root),renderDailyRss(reports.slice(0,30)));
console.log(JSON.stringify({ latest: dates[0] ?? null, count: dates.length }));

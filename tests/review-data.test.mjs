import test from "node:test";
import assert from "node:assert/strict";
import {reportPeriod,aggregateReports,articleKey,toggleAdoption,loadAdoptions,saveAdoptions} from "../pages/review-data.mjs";
test("JST report dates: rolling week and preceding calendar month, leap year",()=>{
  assert.deepEqual(reportPeriod("2026-12-24","week"),["2026-12-18","2026-12-19","2026-12-20","2026-12-21","2026-12-22","2026-12-23","2026-12-24"]);
  assert.equal(reportPeriod("2024-03-01","month").length,29);
  assert.equal(reportPeriod("2026-01-01","month")[0],"2025-12-01");
  assert.throws(()=>reportPeriod("2026-02-31","week"));
});
test("aggregate only expected days; collapse repeated URLs, keep real summary and report missing days",()=>{
  const dates=["2026-12-22","2026-12-23","2026-12-24"];
  const report=(date,url,summary)=>({date,sections:[{label:"AI",items:[{headline:"題名",summary,facts:[{source_url:url}]}]}]});
  const result=aggregateReports(dates,[report(dates[0],"https://a.test/x?utm_medium=r","実際の要約"),report(dates[2],"https://a.test/x#anchor",""),report("2026-12-20","https://b.test",""),report(dates[2],"https://z.test","")]);
  assert.deepEqual(result.missingDates,[dates[1]]);
  assert.equal(result.observedDays,2);assert.equal(result.entries.length,1);assert.equal(result.entries[0].summary,"実際の要約");
  assert.deepEqual(result.sources,[{name:"a.test",count:1}]);
});
test("explicit adoption stays separate; save/reload, duplicate URL aliases, unsafe URL rejected",()=>{
  let raw;const storage={getItem:()=>raw,setItem:(_k,v)=>{raw=v;}};
  const m=loadAdoptions(storage);assert.equal(m.size,0);
  assert.equal(toggleAdoption(m,"https://a.test/a?utm_x=x","AI",new Date("2026-12-24")),true);
  assert.equal(toggleAdoption(m,"javascript:void(0)","bad"),false);
  saveAdoptions(storage,m);const loaded=loadAdoptions(storage);assert.equal(loaded.size,1);
  assert.equal(toggleAdoption(loaded,"https://a.test/a","AI"),false);assert.equal(loaded.size,0);
  assert.equal(articleKey("https://u:p@a.test/"),null);
});

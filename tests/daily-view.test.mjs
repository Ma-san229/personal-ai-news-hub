import test from "node:test";
import assert from "node:assert/strict";
import { cleanExcerpt, renderDigest, safeUrl, validDate } from "../pages/daily-view.mjs";
import { renderHtml } from "../scripts/lib/daily-render.mjs";

const source = "https://example.com/test";
const report = {date:"2026-12-24",title:"ニュース",summarizedBy:"gemini-3.8-flash",sections:[
  {id:"engineer",label:"エンジニア向け",items:[
    {headline:"AIの更新",importance:"S",summary:"日本語の要約",why_it_matters:"活用できる理由",facts:[{source_url:source,source_date:"2026-12-24",text:"記事"}],implications:[{text:"仮説",confidence:"hypothesis"}]},
    {headline:"未生成の記事",summaryStatus:"Gemini要約失敗・HTTP 429",facts:[{source_url:"https://example.com/2"}]},
    {headline:"本文なし",summaryStatus:"抜粋不足",facts:[{source_url:"javascript:alert(1)"}]},
  ]},
  {id:"ai_seitaishi",label:"AI整体師向け",items:[]}
]};
test("latest digest: summaries, TOC IDs, archive and fallback distinguish status", () => {
  const html = renderDigest(report, {dates:["2026-12-23","2026-12-24","../../bad"],articles:[{url:"https://example.com/2",description:"配信元の抜粋を表示できるだけの長さがある本文のサンプルです。"}]});
  assert.match(html,/日本語の要約/);
  assert.match(html,/なぜ重要なのか/);
  assert.match(html,/重要度 S/);
  assert.match(html,/AI要約 1件/);
  assert.match(html,/href="#topic-0-0"/);
  assert.match(html,/id="topic-0-0"/);
  assert.match(html,/\?date=2026-12-23/);
  assert.match(html,/AI要約未生成（Gemini要約失敗・HTTP 429）/);
  assert.match(html,/配信元の抜粋（AI要約ではありません）/);
  assert.match(html,/本文・抜粋の情報が不足/);
  assert.match(html,/該当記事なし/);
  assert.doesNotMatch(html,/javascript:|\.\.\/\.\.\/bad/);
});
test("feed markup and query injection are escaped; boilerplate-only HN excerpt isn't evidence", () => {
  const input={date:"2026-12-24",sections:[{label:'<img src=x onerror=alert(1)>',items:[{headline:"<script>alert(1)</script>",summary:'"<svg onload=alert(1)>',facts:[{source_url:'https://example.com/?q="x"'}]}]}]};
  const html=renderDigest(input);
  assert.doesNotMatch(html,/<script>|<img src=x|<svg onload/);
  assert.match(html,/&lt;script&gt;/);
  assert.equal(safeUrl("javascript:alert(1)"),null);
  assert.equal(safeUrl("https://user:pass@example.com/"),null);
  assert.equal(validDate("2026-02-30"),false);
  assert.equal(cleanExcerpt('<p>Article URL: <a href="https://example.org/">https://example.org/</a></p><p>Comments URL: https://news.ycombinator.com/item?id=1</p><p>Points: 227</p><p># Comments: 100</p>').replace(/#|\s/g,""),"");
  assert.throws(()=>renderDigest({...input,date:"../oops"}));
});
test("standalone daily HTML uses same reader and references its archive script", () => {
  const html=renderHtml(report);
  assert.match(html,/日本語の要約/);
  assert.match(html,/href="\.\.\/daily\/"/);
  assert.match(html,/src="\.\.\/daily-page.mjs"/);
});

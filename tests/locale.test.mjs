import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {JAPANESE,normalizeLanguage,translatedFields,hrefWithLanguage,loadLocale} from "../pages/locale.mjs";
import {renderDigest,renderDateCalendar} from "../pages/daily-view.mjs";
import {parseDailyLink,installDailyNavigation} from "../pages/daily-navigation.mjs";
const locale={lang:"en",messages:JSON.parse(await readFile("pages/data/ui-en.json","utf8"))};
const zh={lang:"zh-CN",messages:JSON.parse(await readFile("pages/data/ui-zh-CN.json","utf8"))};
const date="2026-12-25",old="2026-12-24",base="https://example.test/news/";
const source="https://example.test/article";
const item={headline:"MCPの開発",sourceExcerpt:"日本語の配信元情報が記録されています。検証可能な技術の説明が含まれます。",facts:[{source_url:source,text:"出典"}],summaryStatus:"未実行または未確認"};
const translation={source_url:source,source_headline:item.headline,headline:"MCP development",sourceExcerpt_original:item.sourceExcerpt,sourceExcerpt:"Translated source information and reproducible technical details for this article.",summary:"fake summary"};
const report={date,sections:[{items:[item]}]};
test("three language codes and links preserve date, month, tag and hash",async()=>{
 assert.equal(normalizeLanguage("zh-CN"),"zh-CN");assert.equal(normalizeLanguage("ko"),"ja");
 assert.equal(hrefWithLanguage("./?date="+date+"&month=2026-11#dateCalendar",locale),"./?date="+date+"&month=2026-11&lang=en#dateCalendar");
 assert.equal(hrefWithLanguage("./?tag=MCP#allNews",zh),"./?tag=MCP&lang=zh-CN#allNews");
 assert.equal(parseDailyLink(base+"?date="+date+"&lang=en#dailyDigest",base).lang,"en");
 assert.equal(await loadLocale("./","ja"),JAPANESE);
});
test("localized summaries never create facts, verify source identity and original fields",()=>{
 const translated=translatedFields(item,translation,locale);
 assert.equal(translated.headline,"MCP development");assert.equal(translated.summary,undefined);
 assert.equal(translated.sourceExcerpt,translation.sourceExcerpt);
 assert.equal(translatedFields(item,{...translation,source_url:"https://evil.example"},locale),item);
 assert.equal(translatedFields(item,{...translation,source_headline:"古い記事"},locale),item);
 assert.equal(translatedFields(item,{...translation,sourceExcerpt_original:"古い本文"},locale).sourceExcerpt,item.sourceExcerpt);
 const actual={...item,summary:"日本語要約",structuredSummary:{threeLines:[{text:"原文1",evidence:"引用1"},{text:"原文2"},{text:"原文3"}]}};
 const row={...translation,summary_original:actual.summary,summary:"English summary",structuredSummary_original:actual.structuredSummary,structuredSummary:{threeLines:[{text:"Line 1",evidence:"invented"},{text:"Line 2"},{text:"Line 3"}]}};
 const result=translatedFields(actual,row,locale);
 assert.equal(result.summary,"English summary");assert.equal(result.structuredSummary.threeLines[0].evidence,"引用1");
});
test("readers localize labels, preserve source anchors and explicitly label untranslated or translated excerpts",()=>{
 const html=renderDigest(report,{locale,translations:{"topic-0-0":translation},dates:[old]});
 assert.match(html,/Technology news/);assert.match(html,/MCP development/);
 assert.match(html,/Translated source excerpt \(not an AI summary\)/);assert.match(html,/AI summary unavailable/);
 assert.doesNotMatch(html,/fake summary/);assert.match(html,/id="topic-0-0"/);
 assert.match(html,/href="https:\/\/example.test\/article"/);assert.match(html,/date=2026-12-24&amp;lang=en#dailyDigest/);
 assert.match(renderDigest(report,{locale:zh}),/未翻译 · 显示原文/);
 assert.match(renderDigest(report,{locale:zh}),/技术新闻/);
 const unsafe=renderDigest(report,{locale,translations:{"topic-0-0":{...translation,headline:"<script>alert(1)</script>"}}});
 assert.doesNotMatch(unsafe,/<script>/);assert.match(unsafe,/&lt;script&gt;/);
 assert.match(renderDateCalendar(date,[old],{locale:zh}),/日期导航/);
});
class El {
 constructor(){this.nodes=new Map();this.handlers={};this.innerHTML="";}
 before(){} append(){} setAttribute(){} focus(){} scrollIntoView(){}
 querySelector(s){if(!this.nodes.has(s))this.nodes.set(s,new El());return this.nodes.get(s);}
 querySelectorAll(){return [];} addEventListener(s,fn){this.handlers[s]=fn;}
}
test("real controller requests only indexed selected-language sidecar; Japanese adds no request",async()=>{
 for(const loc of [JAPANESE,locale,zh]){
  const target=new El(),doc=new El();globalThis.document=doc;doc.createElement=()=>new El();doc.hidden=true;
  globalThis.window=new El();globalThis.location=new URL(base+"?date="+date+(loc.lang==="ja"?"":"&lang="+loc.lang));globalThis.matchMedia=()=>({matches:false});
  const calls=[];
  const nav=installDailyNavigation({target,locale:loc,fetcher:async path=>{
   calls.push(path);
   if(path.includes("daily-index"))return {latest:date,dates:[date],translations:{[date]:["en"]}};
   if(path.endsWith(".i18n.json"))return {date,translations:{en:{items:{"topic-0-0":translation}}}};
   return report;
  }});
  await nav.ready;
  assert.equal(calls.filter(p=>p.endsWith(".i18n.json")).length,loc.lang==="en"?1:0);
  assert.match(target.innerHTML,loc.lang==="en"?/MCP development/:/MCPの開発/);
 }
});

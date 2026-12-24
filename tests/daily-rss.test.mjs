import test from "node:test";
import assert from "node:assert/strict";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import { renderDailyRss } from "../scripts/lib/daily-rss.mjs";
test("valid daily RSS, stable URLs, duplicate days and unsafe markup escaped",()=>{
 const report={date:"2026-12-24",sections:[{items:[{headline:"<script>& title",summary:"要約 & 本文"},{headline:"欠測"}]}]};
 const rss=renderDailyRss([report,report,{date:"2026-02-31",sections:[]}]);
 assert.equal(XMLValidator.validate(rss),true);
 assert.ok(!rss.includes("<script>"));
 const feed=new XMLParser().parse(rss).rss.channel;
 assert.equal(feed.item.guid,"https://ma-san229.github.io/personal-ai-news-hub/?date=2026-12-24");
 assert.ok(!feed.item.description.includes("<script>"));
 assert.match(feed.item.description,/欠測（AI要約未生成）/);
 assert.match(feed.item.description,/AI要約 1件/);
});

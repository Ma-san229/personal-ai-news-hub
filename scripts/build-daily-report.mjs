import { select } from "./lib/rank-articles.mjs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { renderHtml } from "./lib/daily-render.mjs";
import { cleanExcerpt } from "../pages/daily-view.mjs";

// 日次レポート生成（AI APIなし）。pages/data/news.json の前日末までの記事から、
// カテゴリ別の上位を選んで pages/daily/YYYY-MM-DD.{json,html} を出力する。
// すでに要約・示唆が付いた記事は、再生成しても引き継ぐ（summarize-daily.mjs が付ける）。
// 構成の参考: mametech-news の daily-report（Facts / Implications）。コードは流用していない。

const root = new URL("../", import.meta.url);
const newsPath = new URL("pages/data/news.json", root);
const date =
  process.env.REPORT_DATE ||
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Tokyo" });
const jsonPath = new URL(`pages/daily/${date}.json`, root);
const windowHours = 36;
const perSection = Number(process.env.REPORT_ITEMS_PER_SECTION || 15);

const sections = [
  { id: "ai_seitaishi", label: "AI整体師向け" },
  { id: "engineer", label: "エンジニア向け" },
];
const ymd = (iso) =>
  new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Tokyo" });

const previous = await readFile(jsonPath, "utf8")
  .then(JSON.parse)
  .catch(() => null);
const carried = new Map();
for (const s of previous?.sections || []) {
  for (const it of s.items || []) {
    const url = it.facts?.[0]?.source_url;
    if (url && it.summary && it.why_it_matters)
      carried.set(url, {
        headline: it.headline,
        summary: it.summary,
        ...(it.structuredSummary ? { structuredSummary: it.structuredSummary } : {}),
        reportedFact: it.reportedFact,
        why_it_matters: it.why_it_matters,
        implications: it.implications || [],
      });
  }
}

const { articles = [] } = JSON.parse(await readFile(newsPath, "utf8"));
const end = Date.parse(date + "T00:00:00+09:00") - 1;
const pick = (category) =>
  select(
    articles.filter((a) => a.category === category),
    end,
    category === "engineer" ? perSection : 5,
  ).map((a) => ({
    headline: a.title.slice(0, 160),
    rankScore: a.rankScore,
    importance:
      a.rankScore >= 80
        ? "S"
        : a.rankScore >= 65
          ? "A"
          : a.rankScore >= 45
            ? "B"
            : "C",
    rankReasons: a.rankReasons,
    sourceExcerpt: cleanExcerpt(a.description).slice(0, 220),
    // Lightweight source metadata lets the daily report render all original tags without the full news database.
    sourceMetadata: { topic: a.topic, tags: a.tags, sourceName: a.sourceName, sourceRefs: a.sourceRefs },
    facts: [a, ...a.related].map((x) => ({
      text: x.sourceName + " で確認",
      source_url: x.url,
      source_date: x.publishedAt ? ymd(x.publishedAt) : "日付未確認",
    })),
    ...(carried.get(a.url) || { implications: [], summaryStatus: "要約未実行" }),
  }));

const report = {
  date,
  timezone: "Asia/Tokyo",
  title: `Signal Shelf 前日までの注目記事｜${date}`,
  sections: sections.map((s) => ({
    id: s.id,
    label: s.label,
    items: pick(s.id),
  })),
  skipped: [],
  ...(previous?.summarizedBy ? { summarizedBy: previous.summarizedBy } : {}),
};
for (const s of report.sections)
  if (s.items.length === 0)
    report.skipped.push(
      `${s.label}: 前日末までの${windowHours}時間に該当記事なし`,
    );

await mkdir(new URL("pages/daily/", root), { recursive: true });
await writeFile(jsonPath, `${JSON.stringify(report, null, 2)}\n`);
await writeFile(new URL(`pages/daily/${date}.html`, root), renderHtml(report));
console.log(
  JSON.stringify({
    date,
    sections: report.sections.map((s) => [s.id, s.items.length]),
  }),
);

import { readFile, writeFile } from "node:fs/promises";
import { renderHtml } from "./lib/daily-render.mjs";
import { cleanExcerpt } from "../pages/daily-view.mjs";

const model = "gemini-3.8-flash";
const key = process.env.GEMINI_API_KEY?.trim();
const date =
  process.env.REPORT_DATE ||
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Tokyo" });
const path = new URL("../pages/daily/" + date + ".json", import.meta.url);
const report = JSON.parse(await readFile(path, "utf8"));
const news = JSON.parse(
  await readFile(new URL("../pages/data/news.json", import.meta.url), "utf8"),
);
const excerpts = new Map(
  news.articles.map((a) => [
    a.url,
    cleanExcerpt(a.description),
  ]),
);
const articles = report.sections.flatMap((s) => s.items);
const pending = [];
for (const [id, it] of articles.entries()) {
  if (it.summary && it.why_it_matters) continue;
  const excerpt = excerpts.get(it.facts?.[0]?.source_url) || "";
  if (excerpt) it.sourceExcerpt = excerpt.slice(0, 220);
  if (excerpt.length < 60) it.summaryStatus = "抜粋不足";
  else if (!key) it.summaryStatus = "APIキー未設定";
  else {
    it.summaryStatus = "根拠不足または形式不一致";
    pending.push({ id, title: it.headline, excerpt });
  }
}
const fields = ["headline", "summary", "fact", "implication", "why"];
const schema = {
  type: "array",
  items: {
    type: "object",
    properties: {
      id: { type: "integer" },
      ...Object.fromEntries(fields.map((k) => [k, { type: "string" }])),
    },
    required: ["id", ...fields],
  },
};
if (pending.length) {
  const prompt = await readFile(
    new URL("./prompts/daily.md", import.meta.url),
    "utf8",
  );
  try {
    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/" +
        model +
        ":generateContent",
      {
        method: "POST",
        headers: { "x-goog-api-key": key, "content-type": "application/json" },
        signal: AbortSignal.timeout(90000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: prompt }] },
          contents: [
            { role: "user", parts: [{ text: JSON.stringify(pending) }] },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            responseJsonSchema: schema,
          },
        }),
      },
    );
    if (!response.ok) throw new Error("HTTP " + response.status);
    const parts = (await response.json()).candidates[0].content.parts;
    const rows = JSON.parse(
      parts
        .filter((p) => !p.thought)
        .map((p) => p.text)
        .join(""),
    );
    if (!Array.isArray(rows)) throw new Error();
    for (const row of rows) {
      const source = pending.find((p) => p.id === row?.id);
      if (!source || rows.filter((r) => r?.id === row.id).length !== 1)
        continue;
      if (
        !fields.every(
          (k) =>
            typeof row[k] === "string" &&
            row[k].trim() &&
            row[k].length <= 200 &&
            !/https?:\/\//i.test(row[k]),
        )
      )
        continue;
      if (row.summary.trim().length < 60 || row.headline.length > 100)
        continue;
      const evidence = source.title + " " + source.excerpt;
      if (
        (
          fields
            .map((k) => row[k])
            .join(" ")
            .match(/\d+(?:\.\d+)?/g) || []
        ).some((n) => !evidence.includes(n))
      )
        continue;
      const it = articles[row.id];
      Object.assign(it, {
        headline: row.headline,
        summary: row.summary,
        reportedFact: row.fact,
        why_it_matters: row.why,
        implications: [{ text: row.implication, confidence: "hypothesis" }],
      });
      delete it.summaryStatus;
    }
  } catch (error) {
    const reason = /^HTTP \d{3}$/.test(error.message)
      ? error.message
      : "通信または応答形式エラー";
    for (const { id } of pending)
      articles[id].summaryStatus = "Gemini要約失敗・" + reason;
  }
}
const count = articles.filter((a) => a.why_it_matters).length;
if (count) report.summarizedBy = model;
else delete report.summarizedBy;
console.log(
  JSON.stringify({
    date,
    model,
    count,
    requested: pending.length,
    missingKey: !key,
  }),
);
await writeFile(path, JSON.stringify(report, null, 2) + "\n");
await writeFile(new URL(date + ".html", path), renderHtml(report));

import { readFile, writeFile } from "node:fs/promises";
import { renderHtml } from "./lib/daily-render.mjs";
import { cleanExcerpt } from "../pages/daily-view.mjs";
import { schema, validateRow, reasonText } from "./lib/structured-summary.mjs";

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
  delete it.summaryReason;
  if (excerpt.length < 60) it.summaryStatus = "抜粋不足";
  else if (!key) it.summaryStatus = "APIキー未設定";
  else {
    it.summaryStatus = "根拠不足または形式不一致";
    pending.push({ id, title: it.headline, excerpt });
  }
}
const mark = (id, code, label = reasonText[code]) => {
  articles[id].summaryReason = code;
  articles[id].summaryStatus = "Gemini要約失敗・" + label;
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
    if (!response.ok) {
      for (const { id } of pending) mark(id, "HTTP_" + response.status, "HTTP " + response.status);
    } else {
      const payload = await response.json();
      const candidate = payload?.candidates?.[0];
      const finishCode = candidate?.finishReason === "MAX_TOKENS" ? "FINISH_MAX_TOKENS" :
        candidate?.finishReason === "SAFETY" || payload?.promptFeedback?.blockReason ? "FINISH_SAFETY" :
        !candidate ? "EMPTY_CANDIDATE" : "INVALID_RESPONSE";
      let rows;
      try {
        const parts = candidate.content.parts;
        rows = JSON.parse(parts.filter(p => !p.thought && typeof p.text === "string").map(p => p.text).join(""));
      } catch { /* Only expose a fixed diagnostic, never provider body or exception text. */ }
      if (!Array.isArray(rows)) {
        for (const { id } of pending) mark(id, finishCode);
      } else {
        for (const source of pending) {
          const matches = rows.filter(r => r?.id === source.id);
          if (!matches.length) { mark(source.id, "ROW_MISSING"); continue; }
          if (matches.length !== 1) { mark(source.id, "ROW_DUPLICATE"); continue; }
          const row = matches[0];
          const checked = validateRow(row, source);
          if (checked.code) { mark(source.id, checked.code); continue; }
          const it = articles[source.id];
          Object.assign(it, {
            headline: row.headline,
            summary: row.summary,
            structuredSummary: checked.value,
            reportedFact: row.fact,
            why_it_matters: row.why,
            implications: [{ text: row.implication, confidence: "hypothesis" }],
          });
          delete it.summaryStatus;
          delete it.summaryReason;
        }
      }
    }
  } catch (error) {
    const code = error?.name === "TimeoutError" || error?.name === "AbortError" ? "TIMEOUT" :
      error instanceof SyntaxError ? "INVALID_RESPONSE" : "NETWORK";
    for (const { id } of pending) mark(id, code);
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
    reasons: articles.reduce((counts, a) => {
      if (a.summaryReason) counts[a.summaryReason] = (counts[a.summaryReason] || 0) + 1;
      return counts;
    }, {}),
  }),
);
await writeFile(path, JSON.stringify(report, null, 2) + "\n");
await writeFile(new URL(date + ".html", path), renderHtml(report));

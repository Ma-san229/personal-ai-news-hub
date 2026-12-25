import { readFile, writeFile } from "node:fs/promises";
import { renderHtml } from "./lib/daily-render.mjs";
import { cleanExcerpt } from "../pages/daily-view.mjs";
import { summarizeReport } from "./lib/summarize-report.mjs";

const key = process.env.GEMINI_API_KEY?.trim();
const date =
  process.env.REPORT_DATE ||
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Tokyo" });
const path = new URL("../pages/daily/" + date + ".json", import.meta.url);
const report = JSON.parse(await readFile(path, "utf8"));
const news = JSON.parse(
  await readFile(new URL("../pages/data/news.json", import.meta.url), "utf8"),
);
const excerpts = new Map(news.articles.map((a) => [
  a.url,
  cleanExcerpt(a.description),
]));
const prompt = await readFile(new URL("./prompts/daily.md", import.meta.url), "utf8");
const result = await summarizeReport(report, excerpts, { key, prompt });
console.log(JSON.stringify({ date, ...result }));
await writeFile(path, JSON.stringify(report, null, 2) + "\n");
await writeFile(new URL(date + ".html", path), renderHtml(report));

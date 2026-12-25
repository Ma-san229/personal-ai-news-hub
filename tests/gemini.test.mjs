import test from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
test("Gemini success, no key, quota and unsupported numbers", async (t) => {
  const dir = await mkdtemp(".gemini-test-");
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp("scripts", dir + "/scripts", { recursive: true });
  await mkdir(dir + "/pages/data", { recursive: true });
  await cp("pages/daily-view.mjs", dir + "/pages/daily-view.mjs");
  await cp("pages/editorial-picks.mjs", dir + "/pages/editorial-picks.mjs");
  await cp("pages/article-tags.mjs", dir + "/pages/article-tags.mjs");
  const url = "https://example.org/article";
  await writeFile(
    dir + "/pages/data/news.json",
    JSON.stringify({
      articles: [
        {
          url,
          title: "AI API",
          publishedAt: "2026-12-23T10:00Z",
          category: "engineer",
          sourceName: "source",
          description: "技術記事の抜粋".repeat(30),
        },
      ],
    }),
  );
  await writeFile(
    dir + "/mock.mjs",
    `global.fetch=async(url,options)=>{
 if(!url.includes("gemini-3.8-flash:generateContent")||options.headers["x-goog-api-key"]!=="mock")throw Error();
 if(process.env.MODE==="limit")return new Response("",{status:429});
 const row={id:0,headline:"見出し",summary:"技術記事の要約".repeat(17),fact:process.env.MODE==="bad"?"999件":"記述",implication:"仮説",why:"理由"};
 return Response.json({candidates:[{content:{parts:[{text:JSON.stringify([row])}]}}]});
 }`,
  );
  for (const [mode, expected] of [
    ["none", "APIキー未設定"],
    ["limit", "HTTP 429"],
    ["bad", "形式不一致"],
    ["ok", "なぜ重要なのか"],
  ]) {
    const run = (file) =>
      execFileSync(
        process.execPath,
        ["--import", "./mock.mjs", "scripts/" + file + ".mjs"],
        {
          cwd: dir,
          env: {
            REPORT_DATE: "2026-12-24",
            MODE: mode,
            GEMINI_API_KEY: mode === "none" ? "" : "mock",
          },
        },
      );
    run("build-daily-report");
    run("summarize-daily");
    const html = await readFile(dir + "/pages/daily/2026-12-24.html", "utf8");
    assert.ok(html.includes(expected), mode);
    assert.ok(html.includes(url));
    assert.match(html, /重要度 [SABC]/);
  }
});

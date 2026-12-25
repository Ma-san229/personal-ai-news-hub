import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, copyFile, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import { LIMITS, MODEL, summarizeReport } from "../scripts/lib/summarize-report.mjs";

const KEY = "fake-test-credential";
const bodyText = "開発ツールの新機能として自動検査を公開し、従来の手作業を支援する。導入手順は公式資料で説明されている。利用者は更新内容を確認できる。";
const makeReport = (n) => {
  const articles = Array.from({ length: n }, (_, id) => ({
    headline: "開発ツールの更新",
    importance: "A",
    facts: [{ source_url: `https://example.com/article-${id}` }],
    implications: [],
  }));
  const excerpts = new Map(articles.map((a) => [a.facts[0].source_url, bodyText]));
  return { report: { sections: [{ items: articles }] }, articles, excerpts };
};
const evidence = "開発ツールの新機能として自動検査を公開";
const good = (id) => ({
  id, headline: "開発ツールの自動検査を公開",
  summary: "開発ツールの新機能として自動検査が公開された。これまでの手作業を支援する機能であり、公式資料で導入方法や更新内容を確認できると説明されている。",
  fact: "自動検査の機能が公開された。",
  implication: "開発作業の見直しに利用できる可能性がある。",
  why: "導入手順と変更点を確認できるため。",
  threeLines: [
    { text: "自動検査を公開", evidence },
    { text: "手作業を支援", evidence: "従来の手作業を支援する" },
    { text: "導入手順を説明", evidence: "導入手順は公式資料で説明されている" },
  ],
  technical: [{ text: "自動検査の機能を追加", evidence }],
  comparison: [], impact: [], actions: [],
  keywords: [{ text: "自動検査", evidence }],
});
const response = (rows) => ({ ok: true, json: async () => ({
  candidates: [{ content: { parts: [{ text: JSON.stringify(rows) }] } }],
}) });
const mock = (handler) => {
  const batches = [];
  const fetchImpl = async (url, options) => {
    assert.match(url, new RegExp("/" + MODEL + ":generateContent$"));
    assert.equal(options.headers["x-goog-api-key"], KEY);
    const payload = JSON.parse(options.body);
    assert.equal(payload.generationConfig.responseMimeType, "application/json");
    assert.equal(payload.generationConfig.maxOutputTokens, LIMITS.maxOutputTokens);
    const batch = JSON.parse(payload.contents[0].parts[0].text);
    assert(batch.length <= LIMITS.itemsPerRequest && batch.length > 0);
    batches.push(batch.map((a) => a.id));
    return handler(batch, batches.length);
  };
  return { batches, fetchImpl };
};

test("one batch times out; other batches retain successful grounded summaries", async () => {
  const { report, excerpts, articles } = makeReport(8);
  const { batches, fetchImpl } = mock((batch, n) => {
    if (n === 1) throw new DOMException("mock provider exception with sensitive body", "TimeoutError");
    return response(batch.map((x) => good(x.id)));
  });
  const result = await summarizeReport(report, excerpts, { key: KEY, prompt: "mock", fetchImpl });
  assert.deepEqual(batches, [[0, 1, 2], [3, 4, 5], [6, 7]]);
  assert.equal(result.count, 5);
  assert.equal(result.generated, 5);
  assert.equal(result.requested, 8);
  assert.deepEqual(result.reasons, { TIMEOUT: 3 });
  assert.equal(report.summarizedBy, MODEL);
  assert(articles.slice(3).every((a) => a.structuredSummary.threeLines.length === 3 && !a.summaryStatus));
  assert(!JSON.stringify({ result, report }).includes("sensitive body"));
  assert(!JSON.stringify({ result, report }).includes(KEY));
  // A later scheduled run attempts only the pending rows without touching successes.
  const old = structuredClone(articles.slice(3));
  const retry = mock((batch) => response(batch.map((a) => good(a.id))));
  const next = await summarizeReport(report, excerpts, { key: KEY, prompt: "mock", fetchImpl: retry.fetchImpl });
  assert.deepEqual(retry.batches, [[0, 1, 2]]);
  assert.deepEqual(articles.slice(3), old);
  assert.equal(next.reused, 5);
  assert.equal(next.count, 8);
});

test("partial, duplicate, unsupported evidence and later success stay separate", async () => {
  const { report, excerpts, articles } = makeReport(7);
  const { fetchImpl } = mock((batch, n) => {
    if (n === 1) return response([good(0), { ...good(2), technical: [{ text: "なし", evidence: "存在しない根拠という文字列" }] }]);
    if (n === 2) return response([good(3), good(3), good(4), good(5)]);
    return response(batch.map((x) => good(x.id)));
  });
  const r = await summarizeReport(report, excerpts, { key: KEY, prompt: "mock", fetchImpl });
  assert.equal(r.count, 4);
  assert.deepEqual(r.reasons, { ROW_MISSING: 1, EVIDENCE_MISMATCH: 1, ROW_DUPLICATE: 1 });
  for (const id of [1, 2, 3]) assert(!articles[id].summary && !articles[id].structuredSummary);
});

test("429, bad request/auth, and server failures stop remaining requests without logging payload", async () => {
  for (const status of [400, 401, 403, 404, 429, 500, 503]) {
    const { report, excerpts, articles } = makeReport(12);
    const { fetchImpl, batches } = mock((batch, call) => {
      if (call === 1) return response(batch.map((x) => good(x.id)));
      return { ok: false, status, text: () => { throw Error("never read error body"); } };
    });
    const r = await summarizeReport(report, excerpts, { key: KEY, prompt: "mock", fetchImpl });
    assert.deepEqual(batches, [[0,1,2],[3,4,5]]);
    assert.equal(r.count, 3);
    assert.equal(r.providerError, "HTTP_" + status);
    assert.equal(r.deferred, 6);
    assert.equal(r.reasons["HTTP_" + status], 3);
    assert.equal(r.reasons.PROVIDER_STOP, 6);
    assert.match(articles[6].summaryStatus, /保留/);
  }
});

test("bad provider response and unexpected network error do not discard other successes", async () => {
  const { report, excerpts } = makeReport(9);
  const { fetchImpl } = mock((batch, n) => {
    if (n === 1) return { ok: true, json: async () => { throw new SyntaxError("bad private payload"); } };
    if (n === 2) throw new TypeError("secret error");
    return response(batch.map((x) => good(x.id)));
  });
  const r = await summarizeReport(report, excerpts, { key: KEY, prompt: "mock", fetchImpl });
  assert.equal(r.count, 3);
  assert.deepEqual(r.reasons, { INVALID_RESPONSE: 3, NETWORK: 3 });
  assert(!JSON.stringify(r).includes("secret"));
});

test("keep a previous successful summary including legacy shape; no key and weak excerpt never call API", async () => {
  const { report, excerpts, articles } = makeReport(3);
  const old = { ...articles[0], summary: "以前生成した要約", why_it_matters: "以前の理由" };
  articles[0] = structuredClone(old);
  excerpts.set(articles[1].facts[0].source_url, "短い");
  const r = await summarizeReport(report, excerpts, { key: undefined, prompt: "mock",
    fetchImpl: () => { throw Error("must not call provider"); } });
  assert.equal(r.requests, 0);
  assert.equal(r.reused, 1);
  assert.deepEqual(articles[0], old);
  assert.equal(articles[1].summaryStatus, "抜粋不足");
  assert.equal(articles[2].summaryStatus, "APIキー未設定");
});

test("run time limit and request count limit enforce deferred status", async () => {
  {
    const { report, excerpts } = makeReport(12);
    let elapsed = 0;
    const { fetchImpl } = mock(() => { elapsed += LIMITS.requestTimeoutMs; throw new DOMException("", "TimeoutError"); });
    const r = await summarizeReport(report, excerpts, { key: KEY, prompt: "mock", fetchImpl, now: () => elapsed });
    assert.equal(r.requests, 3);
    assert.equal(r.elapsedMs, LIMITS.totalTimeoutMs);
    assert.equal(r.reasons.TIMEOUT, 9);
    assert.equal(r.reasons.TIME_BUDGET, 3);
  }
  {
    const { report, excerpts } = makeReport(22);
    const { fetchImpl } = mock((batch) => response(batch.map((x) => good(x.id))));
    const r = await summarizeReport(report, excerpts, { key: KEY, prompt: "mock", fetchImpl });
    assert.equal(r.requests, LIMITS.maxRequests);
    assert.equal(r.count, 21);
    assert.equal(r.deferred, 1);
    assert.equal(r.reasons.REQUEST_LIMIT, 1);
  }
});

test("CLI saves partial results to JSON/HTML and only re-requests pending articles", async () => {
  const dir = await mkdtemp(join(tmpdir(), "signal-summary-mock-"));
  try {
    // The renderer also loads reusable pages/*.mjs modules. Copy code only,
    // not archived reports or real feed data, so UI-only changes remain compatible.
    const pageModules = (await readdir(new URL("../pages/", import.meta.url)))
      .filter((name) => name.endsWith(".mjs")).map((name) => "pages/" + name);
    for (const path of ["scripts/summarize-daily.mjs", "scripts/lib/summarize-report.mjs",
      "scripts/lib/structured-summary.mjs", "scripts/lib/daily-render.mjs", "scripts/prompts/daily.md",
      ...pageModules]) {
      await mkdir(dirname(join(dir, path)), { recursive: true });
      await copyFile(new URL("../" + path, import.meta.url), join(dir, path));
    }
    await mkdir(join(dir, "pages/data"), { recursive: true });
    await mkdir(join(dir, "pages/daily"), { recursive: true });
    const date = "2026-12-24";
    const { report, excerpts } = makeReport(5);
    report.date = date;
    report.title = "オフライン確認";
    Object.assign(report.sections[0], { id: "engineer", label: "エンジニア向け" });
    const json = join(dir, "pages/daily", date + ".json");
    await writeFile(json, JSON.stringify(report));
    await writeFile(join(dir, "pages/data/news.json"), JSON.stringify({
      articles: [...excerpts].map(([url, description]) => ({ url, description })),
    }));
    const mockFile = join(dir, "provider.mjs");
    await writeFile(mockFile, `
      const evidence = ${JSON.stringify(evidence)};
      const good = ${good.toString()};
      let calls = 0;
      globalThis.fetch = async (url, options) => {
        if (!url.endsWith("/${MODEL}:generateContent")) throw Error("unexpected request");
        const batch = JSON.parse(JSON.parse(options.body).contents[0].parts[0].text);
        if (++calls === 1 && process.env.MOCK_MODE !== "retry") throw new DOMException("", "TimeoutError");
        if (process.env.MOCK_MODE === "retry" && batch.some(x => x.id >= 3)) throw Error("re-requested previous success");
        return {ok: true, json: async () => ({candidates:[{content:{parts:[{text:JSON.stringify(batch.map(x=>good(x.id)))}]}}]})};
      };
    `);
    const run = (mode) => {
      const child = spawnSync(process.execPath, ["--import", mockFile, join(dir, "scripts/summarize-daily.mjs")],
        { encoding: "utf8", timeout: 15_000, env: { REPORT_DATE: date, GEMINI_API_KEY: KEY, MOCK_MODE: mode } });
      assert.equal(child.status, 0, child.stderr);
      return JSON.parse(child.stdout);
    };
    assert.equal(run("first").count, 2);
    const saved = JSON.parse(await readFile(json, "utf8"));
    assert.equal(saved.sections[0].items[0].summaryReason, "TIMEOUT");
    assert.equal(saved.sections[0].items[4].structuredSummary.threeLines.length, 3);
    const html = await readFile(join(dir, "pages/daily", date + ".html"), "utf8");
    assert.match(html, /タイムアウト/);
    assert.match(html, /開発ツールの自動検査を公開/);
    const next = run("retry");
    assert.equal(next.count, 5);
    assert.equal(next.reused, 2);
    assert.equal(next.requests, 1);
    assert.equal(next.requested, 3);
    const after = JSON.parse(await readFile(json, "utf8"));
    assert.deepEqual(after.sections[0].items.slice(3), saved.sections[0].items.slice(3));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

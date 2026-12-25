import { schema, validateRow, reasonText } from "./structured-summary.mjs";

export const MODEL = "gemini-3.8-flash";
// No immediate retries or concurrent requests. The next scheduled collection
// will reuse successful articles and may try pending articles again.
export const LIMITS = Object.freeze({
  itemsPerRequest: 3,
  maxRequests: 7,
  requestTimeoutMs: 60_000,
  totalTimeoutMs: 180_000,
  maxOutputTokens: 8192,
});
export const hasSummary = (item) =>
  typeof item.summary === "string" && !!item.summary.trim() &&
  typeof item.why_it_matters === "string" && !!item.why_it_matters.trim();

async function requestBatch(batch, { key, prompt, fetchImpl, timeoutMs }) {
  try {
    const response = await fetchImpl(
      "https://generativelanguage.googleapis.com/v1beta/models/" + MODEL + ":generateContent",
      {
        method: "POST",
        headers: { "x-goog-api-key": key, "content-type": "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: prompt }] },
          contents: [{ role: "user", parts: [{ text: JSON.stringify(batch) }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseJsonSchema: schema,
            maxOutputTokens: LIMITS.maxOutputTokens,
          },
        }),
      },
    );
    if (!response.ok) {
      // Never print the remote body, arbitrary status text, or exception text.
      const status = response.status;
      if (!Number.isInteger(status) || status < 100 || status > 599)
        return { code: "INVALID_RESPONSE" };
      // HTTP configuration/auth/quota/provider failures can affect all pending
      // items. Do not repeat a rejected request in the same scheduled run.
      return { code: "HTTP_" + status, stop: status !== 408 && status !== 413 };
    }
    const payload = await response.json();
    const candidate = payload?.candidates?.[0];
    const finishCode = candidate?.finishReason === "MAX_TOKENS" ? "FINISH_MAX_TOKENS" :
      candidate?.finishReason === "SAFETY" || payload?.promptFeedback?.blockReason ? "FINISH_SAFETY" :
      !candidate ? "EMPTY_CANDIDATE" : "INVALID_RESPONSE";
    let rows;
    try {
      rows = JSON.parse(candidate.content.parts
        .filter((p) => !p.thought && typeof p.text === "string").map((p) => p.text).join(""));
    } catch { /* Only expose a fixed diagnostic, not provider data. */ }
    if (!Array.isArray(rows)) return { code: finishCode };
    return { rows, missing: finishCode === "FINISH_MAX_TOKENS" || finishCode === "FINISH_SAFETY"
      ? finishCode : "ROW_MISSING" };
  } catch (error) {
    return { code:
      error?.name === "TimeoutError" || error?.name === "AbortError" ? "TIMEOUT" :
        error instanceof SyntaxError ? "INVALID_RESPONSE" : "NETWORK" };
  }
}

export async function summarizeReport(
  report, excerpts, { key, prompt, fetchImpl = fetch, now = () => performance.now() },
) {
  const articles = report.sections.flatMap((s) => s.items);
  const pending = [];
  const reused = articles.filter(hasSummary).length;
  for (const [id, it] of articles.entries()) {
    if (hasSummary(it)) continue;
    const excerpt = excerpts.get(it.facts?.[0]?.source_url) || "";
    if (excerpt) it.sourceExcerpt = excerpt.slice(0, 220);
    delete it.summaryReason;
    // Incomplete output is not presented as a successful summary.
    delete it.summary;
    delete it.why_it_matters;
    delete it.structuredSummary;
    delete it.reportedFact;
    it.implications = [];
    if (excerpt.length < 60) it.summaryStatus = "抜粋不足";
    else if (!key) it.summaryStatus = "APIキー未設定";
    else {
      it.summaryStatus = "根拠不足または形式不一致";
      pending.push({ id, title: it.headline, excerpt });
    }
  }
  const mark = (id, code) => {
    articles[id].summaryReason = code;
    const label = /^HTTP_[1-5]\d\d$/.test(code) ? code.replace("_", " ") : reasonText[code];
    articles[id].summaryStatus = "Gemini要約失敗・" + label;
  };
  const publish = (source, row) => {
    const checked = validateRow(row, source);
    if (checked.code) { mark(source.id, checked.code); return; }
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
  };
  let cursor = 0, requests = 0, attempted = 0, stoppedBy = null, fatal = null;
  const started = now();
  while (cursor < pending.length) {
    // Monotonic time; bound the last request by the remaining budget.
    const remaining = Math.floor(LIMITS.totalTimeoutMs - (now() - started));
    if (requests >= LIMITS.maxRequests) { stoppedBy = "REQUEST_LIMIT"; break; }
    if (remaining <= 0) { stoppedBy = "TIME_BUDGET"; break; }
    const batch = pending.slice(cursor, cursor + LIMITS.itemsPerRequest);
    cursor += batch.length;
    requests += 1;
    attempted += batch.length;
    const result = await requestBatch(batch, {
      key, prompt, fetchImpl, timeoutMs: Math.min(LIMITS.requestTimeoutMs, remaining),
    });
    if (result.code) {
      for (const { id } of batch) mark(id, result.code);
      if (result.stop) { fatal = result.code; stoppedBy = "PROVIDER_STOP"; break; }
      continue;
    }
    for (const source of batch) {
      const matches = result.rows.filter((r) => r?.id === source.id);
      if (!matches.length) { mark(source.id, result.missing); continue; }
      if (matches.length !== 1) { mark(source.id, "ROW_DUPLICATE"); continue; }
      publish(source, matches[0]);
    }
  }
  // Deferred items were never requested; distinguish them from a failed API call.
  if (stoppedBy) {
    for (const { id } of pending.slice(cursor)) {
      articles[id].summaryReason = stoppedBy;
      articles[id].summaryStatus = reasonText[stoppedBy];
    }
  }
  const count = articles.filter(hasSummary).length;
  if (count) report.summarizedBy = MODEL;
  else delete report.summarizedBy;
  return {
    model: MODEL, count, reused, generated: count - reused, pending: pending.length,
    requested: attempted, requests, deferred: pending.length - attempted, stoppedBy,
    providerError: fatal, missingKey: !key,
    elapsedMs: Math.round(now() - started),
    reasons: articles.reduce((counts, a) => {
      if (a.summaryReason) counts[a.summaryReason] = (counts[a.summaryReason] || 0) + 1;
      return counts;
    }, {}),
  };
}

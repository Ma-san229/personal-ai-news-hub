// Structured daily summaries. Evidence references must be verbatim spans of the supplied source.
// Matching a span is not semantic verification; the display always asks readers to check the original.
export const fields = ["headline", "summary", "fact", "implication", "why"];
export const groups = ["threeLines", "technical", "comparison", "impact", "actions", "keywords"];
const spanSchema = {
  type: "object",
  properties: { text: { type: "string" }, evidence: { type: "string" } },
  required: ["text", "evidence"],
};
export const schema = {
  type: "array",
  items: {
    type: "object",
    properties: {
      id: { type: "integer" },
      ...Object.fromEntries(fields.map((k) => [k, { type: "string" }])),
      ...Object.fromEntries(groups.map(k => [k, {
        type: "array", items: spanSchema,
      }])),
    },
    required: ["id", ...fields, ...groups],
  },
};
const safeText = (v, max = 200) => typeof v === "string" && v.trim() &&
  v.length <= max && !/https?:\/\/|<[^>]*>|\x60\x60\x60/i.test(v) && !/[\r\n]/.test(v);
const unsupportedNumbers = (texts, evidence) => (texts.join(" ").match(/\d+(?:\.\d+)?/g) || []).some(n => !evidence.includes(n));
export function validateRow(row, source) {
  if (!fields.every(k => safeText(row[k])) || row.summary.trim().length < 60 || row.headline.length > 100)
    return { code: "ROW_FORMAT" };
  const evidence = source.title + " " + source.excerpt;
  if (unsupportedNumbers(fields.map(k => row[k]), evidence)) return { code: "UNSUPPORTED_NUMBER" };
  const result = {};
  for (const k of groups) {
    const entries = row[k];
    if (!Array.isArray(entries) || entries.length > (k === "keywords" ? 6 : 3) ||
        (k === "threeLines" && entries.length !== 3)) return { code: "ROW_FORMAT" };
    if (new Set(entries.map(e => typeof e?.text === "string" ? e.text.trim() : null)).size !== entries.length) return { code: "ROW_FORMAT" };
    for (const entry of entries) {
      if (!safeText(entry?.text, k === "keywords" ? 40 : 140) ||
          !safeText(entry?.evidence) || entry.evidence.trim().length < 8 ||
          !evidence.includes(entry.evidence.trim())) return { code: "EVIDENCE_MISMATCH" };
      if (unsupportedNumbers([entry.text], evidence)) return { code: "UNSUPPORTED_NUMBER" };
      // Keywords must actually occur in the source, not just be thematically related.
      if (k === "keywords" && !evidence.toLowerCase().includes(entry.text.trim().toLowerCase()))
        return { code: "EVIDENCE_MISMATCH" };
    }
    result[k] = entries.map(e => ({ text: e.text.trim(), evidence: e.evidence.trim() }));
  }
  return { value: result };
}
export const reasonText = {
  ROW_FORMAT: "根拠不足または形式不一致",
  UNSUPPORTED_NUMBER: "根拠にない数値",
  EVIDENCE_MISMATCH: "根拠抜粋との不一致",
  ROW_MISSING: "記事単位の応答なし",
  ROW_DUPLICATE: "記事IDの重複",
  NETWORK: "通信エラー",
  TIMEOUT: "タイムアウト",
  INVALID_RESPONSE: "応答形式エラー",
  EMPTY_CANDIDATE: "生成候補なし",
  FINISH_MAX_TOKENS: "出力上限到達",
  FINISH_SAFETY: "安全性による生成停止",
  REQUEST_LIMIT: "要約保留・リクエスト上限",
  TIME_BUDGET: "要約保留・実行時間上限",
  PROVIDER_STOP: "要約保留・API異常のため中止",
};

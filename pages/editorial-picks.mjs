// Deterministic editorial lens over already selected daily-report items.
// No new fetches, APIs, or inferred facts. Narrow title topics are intentionally conservative.
const TOPICS = [
  ["仕様・形式検証", /形式検証|仕様検証|formal verification|model check|tla[+-]|quint\b|alloy\b|lean 4\b|pdd kit/i],
  ["AIコード評価・レビュー", /コードレビュー|prレビュー|code review|copilot evals|agent skills.{0,16}テスト|llm.{0,12}評価|評価.{0,12}llm|ベンチマーク|evals\b/i],
  ["AIエージェントの設計・運用", /(?:AI|LLM|コーディング|自律|セルフホスト).{0,18}(?:エージェント|agent)|openclaw|hermes agent|agent teams|multi.agent|マルチエージェント/i],
  ["LLMの推論・学習", /大規模言語モデル|モデル.{0,10}(?:推論|学習)|(?:llm|ai).{0,16}(?:推論|学習|fine.tun)|デコーダ|decoder|ファインチューニング|量子化|inference\b/i],
  ["認証・セキュリティ", /脆弱性|セキュリティ|oauth|dpop|認証|アクセス制御|認可|cve-\d|security\b/i],
  ["MCP・ツール連携", /\bmcp\b|model context protocol|tool calling|ツール呼び出し/i],
  ["データ・知識基盤", /\brag\b|ベクトル検索|retrieval|オントロジー|ナレッジグラフ|データベース|database/i],
  ["開発基盤・運用", /github actions|\bci\/cd\b|terraform|kubernetes|docker|cloudflare workers| observability|\bsre\b|障害対応|監視運用|サービス終了/i]
];
const normalize = value => String(value ?? "").normalize("NFKC").toLowerCase();
const titleKey = value => normalize(value).replace(/[\s\p{P}\p{S}]/gu, "");
function canonical(value) {
  try {
    const u = new URL(value);
    if (!["http:", "https:"].includes(u.protocol) || u.username || u.password) return null;
    for (const key of [...u.searchParams.keys()]) if (/^(utm_.*|fbclid|gclid)$/i.test(key)) u.searchParams.delete(key);
    u.hash = "";
    return u.href;
  } catch { return null; }
}
function dateStamp(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return NaN;
  const t = new Date(value + "T00:00:00Z");
  return Number.isFinite(+t) && t.toISOString().slice(0,10) === value ? +t : NaN;
}
export function editorialProfile(item, reportDate) {
  const title = normalize(item.headline);
  const source = (Array.isArray(item.facts) ? item.facts : []).find(f => canonical(f?.source_url));
  const tags = Array.isArray(item.rankReasons) ? item.rankReasons : [];
  const topics = TOPICS.filter(([, pattern]) => pattern.test(title)).map(([label]) => label);
  const evidence = String(item.summary || item.sourceExcerpt || "").replace(/<[^>]*>/g, "").replace(/&#(?:x[\da-f]+|\d+);/gi, "あ").trim().length >= 60;
  const practical = /比較|設計|実装|検証|入門|テスト|実測|運用|レビュー|改善|ガイド|tutorial|benchmark|review|guide|implementation|migration/i.test(title);
  const changed = /公開|発表|更新|リリース|廃止|終了|追加|脆弱性|release|announce|deprecated|update/i.test(title);
  const ordinaryEntertainment = tags.includes("ゲーム") && !topics.length;
  const age = Math.round((dateStamp(reportDate) - dateStamp(source?.source_date)) / 86400000);
  let score = 0;
  const reasons = [];
  if (topics.length) { score += 35; reasons.push("技術テーマ：" + topics[0]); }
  if (evidence) { score += 20; reasons.push(item.summary ? "要約あり（原文要確認）" : "配信元抜粋あり"); }
  if (practical) { score += 15; reasons.push("実装・検証・比較などの実務キーワード"); }
  if (changed) { score += 10; reasons.push("変更・公開などのキーワード"); }
  if (age >= 0 && age <= 1) { score += 10; reasons.push("当日・前日の配信"); }
  if (tags.includes("公式")) { score += 5; reasons.push("既存の公式情報源タグ"); }
  // Previously computed score, including popularity, can contribute at most five points.
  if (Number.isFinite(item.rankScore)) score += Math.max(0, Math.min(5, Math.round(item.rankScore / 20)));
  return {item, source, url: canonical(source?.source_url), topics, score, reasons,
    eligible: Boolean(source && evidence && topics.length && !ordinaryEntertainment && (practical || changed))};
}
export function selectPickups(items, reportDate, limit = 4) {
  limit = Math.max(0, Math.min(5, Math.floor(limit)));
  if (!limit) return [];
  const seenUrls = new Set(), seenTitles = new Set();
  const candidates = items.map(item => editorialProfile(item, reportDate)).sort((a,b) =>
    b.score - a.score || String(a.url || "").localeCompare(String(b.url || ""), "en") ||
    titleKey(a.item.headline).localeCompare(titleKey(b.item.headline), "en"));
  const unique = candidates.filter(c => {
    const key = titleKey(c.item.headline);
    if (!c.url || !key || seenUrls.has(c.url) || seenTitles.has(key)) return false;
    seenUrls.add(c.url); seenTitles.add(key); return true;
  });
  const picks = [], taken = new Set();
  for (const c of unique) {
    if (!c.eligible || taken.has(c.topics[0])) continue;
    picks.push(c); taken.add(c.topics[0]);
    if (picks.length >= limit) break;
  }
  const used = new Set(picks.map(p => p.url));
  return picks.map(p => {
    const related = [];
    for (const c of unique) {
      // Same narrow *primary* title theme only; generic AI/OSS and category labels never qualify.
      if (used.has(c.url) || c.topics[0] !== p.topics[0]) continue;
      related.push({...c, relationship: "共通テーマ：" + p.topics[0]});
      used.add(c.url);
      if (related.length >= 3) break;
    }
    return {...p, related};
  });
}

export const GENRES = [
 ["agents","AIエージェント・LLM"],["development","ソフトウェア設計・開発・検証"],
 ["cloud","クラウド・インフラ"],["security","セキュリティ"],
 ["knowledge","知識管理・業務自動化"],["hardware","ハードウェア・ガジェット"],
 ["other","その他・未分類"]
];
export function classifyGenre(item) {
 const t = normalize(item.headline || item.title);
 if (/形式検証|仕様検証|formal verification|model check|tla[+-]|quint\b|コードレビュー|code review|copilot evals|agent skills.{0,16}テスト|ソフトウェア|プログラミング|フロントエンド|バックエンド|typescript|javascript|react\b|開発環境|api設計/i.test(t)) return "development";
 if (/脆弱性|セキュリティ|oauth|dpop|認証|アクセス制御|認可|cve-\d|security\b/i.test(t) && !/openclaw|hermes agent|ai agent|エージェント/i.test(t)) return "security";
 if (/\brag\b|ベクトル検索|retrieval|オントロジー|ナレッジグラフ|obsidian|notion|知識管理|業務自動化|ワークフロー|ナレッジ|mcp\b/i.test(t)) return "knowledge";
 if (/github actions|\bci\/cd\b|terraform|kubernetes|docker|cloudflare|aws\b|クラウド|サービス終了|インフラ|linux\b|\bsre\b/i.test(t)) return "cloud";
 if (/gpu\b|rtx\b|ryzen|ガジェット|スマートフォン|pcパーツ|メモリ.{0,5}gb|ワイヤレス|ハードウェア/i.test(t)) return "hardware";
 if (TOPICS.slice(2,4).some(([,re])=>re.test(t)) || /\b(llm|gpt|claude|gemini)\b|生成ai|人工知能|aiモデル/i.test(t) && !/ゲーム|ガチャ/.test(t)) return "agents";
 return "other";
}
export const genreLabel = id => GENRES.find(g => g[0]===id)?.[1] || "その他・未分類";

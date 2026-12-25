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
 ["agents","AIエージェント・LLM"],["data","データ・機械学習・DB"],
 ["development","ソフトウェア設計・開発・検証"],["tools","OSS・開発ツール"],
 ["cloud","クラウド・インフラ"],["security","セキュリティ"],
 ["knowledge","知識管理・業務自動化"],["bigtech","Big Tech・製品ニュース"],
 ["hardware","ハードウェア・ガジェット"],["gaming","ゲーム・エンタメ"],
 ["retail","買い物・生活"],["business","ビジネス・キャリア"],
 ["other","その他・未分類"]
];

// Extract text only; never attach feed-provided markup to the DOM. Bound source
// input and output, including before using descriptions as classification signals.
export function cleanListingExcerpt(value, maxLength = 240) {
 const entities = { amp:"&", lt:"<", gt:">", quot:'"', apos:"'", nbsp:" " };
 let text = String(value ?? "").slice(0, 12000);
 const strip = s => s.replace(/<!--[\s\S]*?(?:-->|$)/g, " ")
   .replace(/<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, " ")
   .replace(/<\/?[a-z][^>]*(?:>|$)/gi, " ");
 text = strip(text).replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]+));/gi, (m,dec,hex,word)=>{
   if(word) return entities[word.toLowerCase()] ?? m;
   const n=dec!==undefined ? Number(dec) : parseInt(hex,16);
   return n>0 && n<=0x10ffff && !(n>=0xd800&&n<=0xdfff) ? String.fromCodePoint(n) : " ";
 });
 text = strip(text).replace(/\s+/g, " ").trim();
 const chars = Array.from(text);
 return chars.length > maxLength ? chars.slice(0,maxLength).join("")+"…" : text;
}
const SECURITY = /脆弱性|セキュリティ|oauth|dpop|認証|アクセス制御|認可|cve-\d|security\b|情報漏[え洩]い|不正アクセス|サイバー攻撃|詐欺電話|ニセ警察詐欺|暗号化|耐量子暗号|backdoor\b|malware\b|codeql\b|rsa鍵|秘密鍵|ペネトレーションテスト|guardduty|サイバーセキュリティ/i;
const DEV = /形式検証|仕様検証|formal verification|model check|tla[+-]|quint\b|コードレビュー|code review|copilot evals|agent skills.{0,16}テスト|ソフトウェア|プログラミング|フロントエンド|バックエンド|typescript|javascript|react\b|開発環境|api設計|css\b|html\b|web vitals|アクセシビリティ|uiデザイン|uxデザイン|e2eテスト|ユニットテスト|テスト仕様|テストフレームワーク|ai駆動開発|開発フロー|コード生成|aiレビュー|ai実装|コード.{0,12}マイグレーション|プルリクエスト|prへの指摘|next\.js|vue[ .0-9]|\bvue\b|golang|go\/ast|ディシジョンテーブル|ディタミニスティック|エンジニアリングのこと|tauri\b|api.{0,6}テスト|アプリ開発|開発体制/i;
const DATA = /機械学習|模倣学習|学習データ|データサイエンス|データ分析|データ抽出|データ基盤|データ組織|データセット|特徴量|勾配降下|クラスタリング|データベース|database\b|\b(?:sql|etl|elt|dbt|gbdt|mlops|mlflow|pycaret|kaggle|airbyte|snowflake|databricks|firestore|postgresql|dynamodb|embeddinggemma)\b|データ処理|統計解析|形態素解析|音声認識|画像認識|音声合成モデル|予測モデル|learned sparse|スパース検索|ml models|fine.tuning limitations|weight.space programming|重み.{0,8}書き換|類似度検索|近似文字列|レコメンデーション|diffusion\b|\basr\b|\bvqa\b|document parsing|構造化 ocr|transformer\b|推論を支える技術/i;
const TOOLS = /オープンソース|\boss\b|\bgithub\b|\bgit\s+\d|copilot\b|開発ツール|コードエディタ|ide\b|cli\b|powershell|\bpython\b|rust製|rust\b|openapi\b|オープンウェイト|コマンドライン|agents\.md|ハーネス|harness\b|sdk\b|vscode|visual studio|cursor\b|antigravity|code scanning/i;
const KNOWLEDGE = /\brag\b|ベクトル検索|retrieval|オントロジー|ナレッジグラフ|obsidian|notion|知識管理|業務自動化|ワークフロー|ナレッジ|mcp\b|googleドライブ|会議メモ|タスク管理|暗黙知|週報|プロジェクト管理|社内.{0,6}文脈|社内.{0,6}情報共有|自動フィードバック|業務フロー|docs.{0,6}自動/i;
const CLOUD = /github actions|\bci\/cd\b|terraform|kubernetes|docker|cloudflare|aws\b|クラウド|サービス終了|インフラ|linux\b|\bsre\b|opensre|datadog|cloud run|インターネット.{0,12}終了|サービス提供終了|\bvps\b|サーバーレス|serverless|障害ハンドリング|データセンター|レジリエンス|監視基盤|ネットワーク異常系|通信回線|リージョン|リリース安全基盤/i;
const HARDWARE = /gpu\b|rtx\b|ryzen|ガジェット|スマートフォン|スマホ|pcパーツ|メモリ.{0,5}gb|ワイヤレス|ハードウェア|モバイルバッテリー|充電器|usb[-－]?c|スマートウォッチ|スマートロック|スマートプラグ|スマートグラス|smart glasses|pcケース|マウスパッド|半導体|raspberry pi|スマートスピーカー|ストレージ|カメラ.{0,10}レンズ|自動運転|マイコン|デバイス|コントローラ|oled|macbook|iphone(?:\s*\d|\s+air)|ipad|apple watch|pixel\s*\d|smartthings|xreal|\bgpus\b|hackintosh|android端末/i;
const ENTERTAINMENT = /ゲーム|ゲーム機|steam\b|playstation|\bps5\b|\bxbox\b|nintendo switch|任天堂|ガチャ|アニメ|映画|ドラマ|漫画|マンガ|小説|ホロライブ|エンタメ|ボードゲーム|無料放送|ジブリパーク|ライブ.{0,8}配信|独占配信.{0,8}作品|全話無料|無料一挙|連ドラ|金曜ロードショー|日本語吹替|eスポーツ|音楽フェス/i;
const RETAIL = /セール|sale\b|買い物|買い替え|クーポン|福袋|円.{0,4}オフ|ポイント還元|値下げ|amazon.{0,10}販売|還元|収納ラック|洗濯|キャンプ用品|防災用品|コンビニ|バーガー|試食レビュー|商品レビュー|アクスタ発売|滑り止め|生活雑貨|買い物|限定グッズ|小売.{0,8}商品|価格比較/i;
const BUSINESS = /キャリア|入社|退職|転職|採用|新卒|研修|就活|マネージャー|人材育成|人員削減|事業部責任者|組織崩壊|事業戦略|経営|資本業務提携|業務提携|昇給|副業|売上高|株式市場|hrbp\b|事業部|社長インタビュー|エンジニア組織|エンジニア.{0,12}戦略|事業成長|組織づくり|働く理由|管理職/i;
const PRODUCT = /openai|chatgpt|anthropic|mistral ai|google|deepmind|microsoft|apple\b|meta\b|nvidia|ソニー|samsung|nano banana|aqua voice|intune\b|gemini|claude/i;
const AI = /エージェント|agentic|\bagents?\b|大規模言語モデル|\b(?:llm|gpt|claude|gemini|codex|qwen[0-9]?|vllm|whisper|sarashina[0-9]?|nemotron|llama\.cpp|lora|mlx|gguf)\b|生成ai|人工知能|aiモデル|ai\s*コーディング|プロンプト|aiへのプロンプト|aiに.{0,10}json|aiスキル|言語モデル|モデル比較|モデル.{0,8}重み|重み.{0,8}編集|token\/s|tok\/s|ai規制/i;

export function classifyGenre(item) {
 const t = normalize(item.headline || item.title);
 const source = normalize(item.sourceName || item.facts?.[0]?.text || "");
 const feed = String(item.feedId || "");
 const topic = String(item.topic || "").trim();
 const game = topic === "ゲーム" || /^(?:games?park|4gamer\.net|automaton)(?: で確認)?$/i.test(source);
 // Security incidents keep their own genre, even when reported in gaming media.
 if (SECURITY.test(t) && !/openclaw|hermes agent|ai agent|エージェント/i.test(t)) return "security";
 if (game) {
   if (/pcケース|マウスパッド|ゲーミングデバイス|stream deck|周辺機器/i.test(t)) return "hardware";
   if (/資本業務提携|連結子会社|子会社化|経営戦略/i.test(t)) return "business";
   return "gaming";
 }
 if (ENTERTAINMENT.test(t) && !DEV.test(t) && !DATA.test(t) && !/形式検証|仕様検証/.test(t)) return "gaming";
 if (DEV.test(t)) return "development";
 if (KNOWLEDGE.test(t)) return "knowledge";
 if (DATA.test(t)) return "data";
 if (CLOUD.test(t)) return "cloud";
 if (BUSINESS.test(t)) return "business";
 if (TOOLS.test(t) && !/github.{0,6}copilot|agentic coding|ハーネス|harness\b/i.test(t)) return "tools";
 if (AI.test(t) || TOPICS.slice(2,4).some(([,re])=>re.test(t))) return "agents";
 if (TOOLS.test(t)) return "tools";
 if (HARDWARE.test(t)) return "hardware";
 if (RETAIL.test(t)) return "retail";
 if (PRODUCT.test(t)) return "bigtech";
 // Use source metadata only for narrow feeds. Aggregators & generic legacy
 // category/ordinary tech topic are not sufficient to infer a technical genre.
 if (/^tbrf-google-cloud-jp$/.test(feed) || /^google cloud japan(?: で確認)?$/.test(source)) return "cloud";
 if (/^(?:oai-huggingface)$/.test(feed) || /^hugging face blog(?: で確認)?$/.test(source)) return "data";
 if (/^(?:oai-openai|oai-google-ai|oai-github-blog)$/.test(feed) || /^(?:openai news|openai developers|tibo \/ openai|chatgpt|mistral ai|google deepmind|google ai blog|github blog)(?: で確認)?$/.test(source)) return "bigtech";
 if (topic==="ビジネス" && /businessinsider/.test(source)) return "business";
 // Only use bounded description evidence for titles from a technical context.
 // Two independent signals are required; generic mentions of "AI" never count.
 const technicalContext = topic==="技術" || /^tbrf-|^oai-(?:qiita|zenn)/.test(feed)
   || /(?:技術ブログ|テックブログ|tech blog|engineer|qiita|zenn|developersio)/.test(source);
 if (technicalContext && topic!=="端末") {
   const detail=normalize(cleanListingExcerpt(item.description || item.sourceExcerpt,600));
   const corroborated = (specific, context) => {
     const match = detail.match(specific);
     return Boolean(match && context.test(detail.replace(match[0], " ")));
   };
   if (corroborated(DATA,/データ|学習|特徴量|予測|モデル|実験|database|data|training|model/i)) return "data";
   if (corroborated(DEV,/実装|コード|テスト|開発|design|code|test/i)) return "development";
   if (corroborated(AI,/モデル|推論|エージェント|プロンプト|model|inference|agent|prompt/i)) return "agents";
   if (corroborated(KNOWLEDGE,/共有|業務|知識|検索|knowledge|workflow/i)) return "knowledge";
   if (corroborated(CLOUD,/運用|構築|監視|障害|server|deploy|monitor/i)) return "cloud";
 }
 return "other";
}
export const genreLabel = id => GENRES.find(g => g[0]===id)?.[1] || "その他・未分類";

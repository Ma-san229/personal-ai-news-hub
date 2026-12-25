import { cleanListingExcerpt } from "./editorial-picks.mjs";

// Explicit vocabulary. Match Latin terms with non-ASCII-word boundaries so
// Japanese text is supported but e.g. "rabbit" does not become RAG or Git.
const word = (body) => new RegExp("(?<![a-z0-9_])(?:" + body + ")(?![a-z0-9_])", "i");
const rules = [
  ["Claude Code", word("claude[ -]+code"), true],
  ["Claude", word("claude"), true],
  ["Codex", word("codex"), true],
  ["ChatGPT", word("chatgpt"), true],
  ["Gemini", word("gemini"), true],
  ["Grok", word("grok"), true],
  ["OpenCode", word("open[ -]?code"), true],
  ["OpenClaw", word("open[ -]?claw"), true],
  ["Hermes Agent", word("hermes[ -]+agent"), true],
  ["GitHub Copilot", word("(?:github[ -]+)?copilot"), true],
  ["MCP", /model context protocol|(?<![a-z0-9_])mcp(?![a-z0-9_])/i, true],
  ["Agent Skills", /agent[ -]+skills?|エージェントスキル|(?<![a-z0-9_])skills\.md(?![a-z0-9_])/i, true],
  ["形式検証", /形式(?:手法|検証|仕様)|モデル検査|formal (?:verification|methods)|model checking|(?<![a-z0-9_])tla(?:\+|-ts)(?![a-z0-9_])|(?<![a-z0-9_])quint(?![a-z0-9_])/i, true],
  ["AIエージェント", /ai[ -]+agents?|ai(?:コーディング)?エージェント|エージェント(?:駆動|設計|ic|を構築)|個人用エージェント|creative agent|agentic|マルチエージェント|multi[ -]agent/i, false],
  ["LLM", /大規模言語モデル|large language models?|(?<![a-z0-9_])llms?(?![a-z0-9_])/i, false],
  ["ローカルLLM", /ローカル(?:llm|モデル|推論)|local llm|ollama|llama\.cpp/i, true],
  ["RAG", /検索拡張生成|retrieval[ -]augmented generation|(?<![a-z0-9_])rag(?![a-z0-9_])/i, true],
  ["機械学習", /機械学習|machine learning|deep learning|深層学習|勾配降下|gbdt|ml models?|特徴量/i, false],
  ["埋め込み", /埋め込み|embedding(?:gemma|s)?|ベクトル検索|vector search/i, false],
  ["データベース", /データベース|database|(?<![a-z0-9_])(?:db|sql)(?![a-z0-9_])/i, false],
  ["PostgreSQL", word("postgres(?:ql)?"), true],
  ["MySQL", word("mysql"), true],
  ["SQLite", word("sqlite"), true],
  ["Redis", word("redis"), true],
  ["Snowflake", word("snowflake"), false],
  ["データ基盤", /データ(?:分析基盤|基盤|パイプライン|ウェアハウス|組織)|データエンジニアリング|データ抽出|\bdbt\b|airbyte|data (?:pipeline|warehouse|engineering)|(?<![a-z0-9_])(?:etl|elt)(?![a-z0-9_])/i, false],
  ["GitHub", word("github"), true],
  ["Git", word("git"), false],
  ["OSS", /オープン[ -]?ソース|open[ -]source|(?<![a-z0-9_])oss(?![a-z0-9_])/i, false],
  ["AWS", /amazon web services|guardduty|amazon detective|(?<![a-z0-9_])aws(?![a-z0-9_])/i, true],
  ["Cloudflare", word("cloudflare"), true],
  ["Google Cloud", /google cloud|cloud run|(?<![a-z0-9_])gcp(?![a-z0-9_])/i, true],
  ["Azure", word("azure"), true],
  ["Docker", word("docker"), true],
  ["Kubernetes", word("kubernetes|k8s"), true],
  ["Terraform", word("terraform"), true],
  ["CI/CD", /ci\s*\/\s*cd|継続的インテグレーション|github actions|continuous integration/i, true],
  ["セキュリティ", /セキュリティ|脆弱性|サイバー攻撃|不正アクセス|改ざん|詐欺電話|backdoor|情報漏えい|情報漏洩|cybersecurity|vulnerabilit(?:y|ies)|(?<![a-z0-9_])cve-\d/i, false],
  ["認証・認可", /認証|認可|authentication|authorization|(?<![a-z0-9_])(?:oauth2?|oidc|passkeys?)(?![a-z0-9_])/i, false],
  ["テスト", /テスト|(?:unit|integration|e2e|automated)[ -]+tests?|(?:testing|test suite)|(?<![a-z0-9_])tdd(?![a-z0-9_])/i, false],
  ["設計", /設計|architecture|アーキテクチャ/i, false],
  ["API", word("api(?:s)?"), false],
  ["Python", word("python"), true],
  ["TypeScript", word("typescript"), true],
  ["JavaScript", word("javascript"), true],
  ["Rust", word("rust"), true],
  ["Go", /golang|go言語|go[ -]+(?:modules?|compiler|sdk)/i, true],
  ["Java", word("java"), true],
  ["React", word("react"), true],
  ["Next.js", /(?<![a-z0-9_])next\.js(?![a-z0-9_])/i, true],
  ["Node.js", /(?<![a-z0-9_])node\.js(?![a-z0-9_])/i, true],
  ["CSS", word("css"), true],
  ["HTML", word("html"), true],
  ["Obsidian", word("obsidian"), true],
  ["Notion", word("notion"), true],
  ["自動化", /自動化|automation|ワークフロー|workflow/i, false],
  ["画像生成", /画像生成|image generation|nano banana/i, true],
  ["動画生成", /動画生成|video generation/i, true],
  ["音声", /音声(?:認識|合成|生成)|speech[ -](?:to[ -]text|recognition|synthesis)|text[ -]to[ -]speech/i, true],
  ["GPU", /(?<![a-z_])gpus?(?![a-z_])|\bcuda\b/i, true],
  ["半導体", /半導体|semiconductor|(?<![a-z0-9_])(?:nvidia|tsmc)(?![a-z0-9_])/i, false],
  ["スマートフォン", /スマートフォン|スマホ|(?<![a-z0-9_])(?:iphone(?:\s*\d+[a-z]?)?|android|pixel\s+\d+)(?![a-z0-9_])/i, false],
  ["PC・周辺機器", /パソコン|ノートpc|キーボード|モニター|(?:mini|desktop|laptop)\s*pc|usb[ -]?c|充電器/i, false],
  ["ゲーム", /ゲーム|gaming|steam|playstation|nintendo switch|xbox|モンハン|イナズマイレブン|マインクラフト|ポケモンカード|\bdlc\b|eスポーツ|(?<![a-z0-9_])game(?![a-z0-9_])/i, false],
  ["セール", /セール|割引|特価|\d+[%％](?:オフ|off|還元)|sale\b/i, false],
  ["キャリア", /転職|キャリア|新卒|新入社員|入社|退職|採用|副業|career|hiring/i, false],
  ["OpenAI", word("openai"), false],
  ["Mistral", word("mistral"), true],
  ["Qwen", /(?<![a-z0-9_])qwen(?:\d+(?:\.\d+)?)?(?![a-z0-9_])/i, true],
  ["LangChain", word("langchain"), true],
  ["AIコーディング", /ai\s*(?:コーディング|駆動開発)|ai[ -]coding|code generation|コード生成/i, false],
  ["プロンプト", /プロンプト|prompt engineering|prompt optimization/i, false],
  ["ハーネス", /ハーネス|agent harness/i, false],
  ["AIモデル評価", /(?:ai|llm|model)\s+evaluation|モデル評価|ai評価/i, false],
  ["推論・モデル最適化", /モデル最適化|推論(?:速度|高速化|エンジン)|vllm|inference optimization|fine[ -]tuning|post[ -]training/i, true],
  ["MLOps", word("mlops"), false],
  ["OCR", word("ocr"), true],
  ["量子計算", /量子(?:アルゴリズム|ゲート|アニーリング|チューリング|計算)|quantum computing|d-wave/i, false],
  ["フロントエンド", /フロントエンド|front[ -]?end|uiデザイン|core web vitals|アクセシビリティ/i, false],
  ["Vue.js", /(?<![a-z0-9_])vue(?:\.js|\d+)?(?![a-z0-9_])/i, true],
  ["コードレビュー", /コードレビュー|code review|pull request|(?:prへの指摘|prで直)/i, false],
  ["プログラミング", /関数型プログラミング|プログラミング言語|メタプログラミング|functional programming/i, false],
  ["インフラ運用", /データセンター|障害ハンドリング|\bsre\b|datadog|システム監視/i, false],
  ["VPS", word("vps"), false],
  ["暗号技術", /耐量子暗号|rsa鍵|秘密鍵|cryptograph|ハッシュ関数/i, false],
  ["ネットワーク", /wi[ -]?fi|li[ -]?fi|通信サービス|ネットワーク|network protocol/i, false],
  ["Apple製品", /macbook|ipad|apple watch|(?<![a-z0-9_])ios(?![a-z0-9_])/i, false],
  ["ウェアラブル", /スマート(?:ウォッチ|グラス)|smart (?:watch|glasses)|meta glasses|xreal neo/i, false],
  ["スマートホーム", /スマートロック|スマートスピーカー|スマートホーム|smart home/i, false],
  ["充電・バッテリー", /モバイルバッテリー|充電器|magsafe|usb[ -]?c/i, false],
  ["ドキュメント管理", /googleドライブ|google drive|ドキュメント管理|ファイル管理|knowledge management|ナレッジ管理/i, false],
  ["Slack", word("slack"), true],
  ["ロボティクス", /ロボット|robotics|ロボティクス|so-101|運動制御/i, false],
  ["映画・アニメ", /実写ドラマ|映画|アニメ|放送|映画館|ポケットモンスター|ハリー・ポッター|ジブリパーク/i, false],
  ["電子書籍", /電子書籍|冬電書|web小説|カクヨム/i, false],
  ["金融・投資", /株式市場|株高|投資|暗号資産|ミームコイン|finance app/i, false],
  ["業務改善", /業務改善|業務効率|生産性|サイクルタイム|組織改善/i, false],
  ["AI倫理・安全", /ai倫理|責任あるai|responsible ai|ai依存|aiと人との共生|aiガバナンス/i, false],
  ["AIパーソナルエージェント", /(?<![a-z0-9_])dots(?:を|で|に|と|の)|(?<![a-z0-9_])dot(?:と|で|が|の|に)|パーソナルエージェント|aiペルソナ/i, false],
  ["学習・教育", /ai(?:英語)?学習アプリ|研修|教材|教育|資格勉強/i, false],
  ["AIモデル", /karakuri lm|sarashina\d*|lfm\d+|gpt-ada|granite switch|weight space programming/i, true],
  ["データ分析", /データ分析|データサイエンティスト|データアナリスト|data analy(?:sis|st)|レコメンデーション|kaggle/i, false],
  ["自然言語処理", /自然言語処理|形態素解析|スパース検索|語彙選択|natural language processing|aacl-ijcnlp/i, false],
  ["学習パイプライン", /学習データ収集|モデルの学習|学習パイプライン|metaflow/i, false],
  ["デスクトップアプリ", /tauri|デスクトップクラウド/i, false],
  ["ドキュメント", /ドキュメント(?:を改善|の改善)|ドキュメント作成|tech\s*blog|技術ブログ/i, false],
  ["PowerShell", word("powershell"), true],
  ["サービス障害・終了", /サービス(?:提供)?(?:停止|終了)|サービス復旧|障害から復旧|提供終了/i, false],
  ["イベント", /アドベントカレンダー|登壇レポート|kaigi on rails|交流会|学会発表|視察レポート/i, false],
  ["宇宙", /探査機|太陽圏|スターシップ|スペースx|ロケット/i, false],
  ["画像編集", /画像編集|色味再現|写真に反映/i, false],
  ["家電", /テレビ事業|掃除機|家電/i, false],
  ["アウトドア", /キャンプ|アウトドア|ゴルフ練習場/i, false],
  ["生活用品", /収納ラック|洗濯ネット|収納用品|滑り止め|アクスタ|シリコーンバンド/i, false],
  ["組織・人材", /人員削減|人材育成|マネージャーの仕事|組織|hrbp|人手不足|労働人口/i, false],
  ["経営", /経営|企業os|社長・|ビジョン・バリュー|事業責任者/i, false],
  ["医療・健康", /インフルエンザ|医師|がん細胞|疾患|diagnose.*diseases/i, false]
];
export const TAGS = Object.freeze(rules.map(([label]) => label));
const normalize = (value) => typeof value === "string" ? value.normalize("NFKC").trim() : "";
const normalizeFold = value => normalize(value).toLocaleLowerCase("ja-JP");
const metadata = it => {
  const raw = [it.topic, ...(Array.isArray(it.tags) ? it.tags : [])];
  for (const value of [it.sourceName, ...(Array.isArray(it.sourceRefs) ? it.sourceRefs : []), ...(Array.isArray(it.facts) ? it.facts.map(f=>f?.text) : [])]) {
    const s = normalize(value);
    const match = s.match(/\((?:タグ|トピック):\s*([^)]{1,60})\)/);
    if (match) raw.push(match[1]);
  }
  return raw.map(normalize).filter(Boolean);
};

export function articleTags(it = {}, source = {}) {
  if (!it || typeof it !== "object") return [];
  source = source || {};
  const title = normalize(it.headline || it.title || source.title);
  const meta = [...metadata(it), ...metadata(source)];
  const excerpt = normalize(cleanListingExcerpt(it.sourceExcerpt || it.description || source.description || "")).slice(0, 240);
  const candidates = [];
  for (const [label, pattern, allowExcerpt] of rules) {
    const fromTitle = pattern.test(title);
    const fromMeta = meta.some(value => normalizeFold(value) === normalizeFold(label) ||
      (pattern.test(value) && value.length <= 30));
    // Broad themes require title or an explicit source tag. A concrete named
    // technology may be mentioned in the bounded source excerpt.
    const fromExcerpt = allowExcerpt && pattern.test(excerpt);
    if (fromTitle || fromMeta || fromExcerpt) candidates.push({label, score:fromTitle?3:fromMeta?2:1});
  }
  const specific = candidates.some(x=>x.label==="Claude Code");
  return candidates.filter(x=>!(specific&&x.label==="Claude"))
    .sort((a,b)=>b.score-a.score).slice(0,5).map(x=>x.label);
}

export function tagCounts(articles) {
  const counts = new Map();
  for (const a of articles) for (const tag of new Set(Array.isArray(a.articleTags)?a.articleTags:[])) {
    if (TAGS.includes(tag)) counts.set(tag,(counts.get(tag)||0)+1);
  }
  return [...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],"ja"));
}
export function matchesNews(article,{genre="all",tag="",query=""}={}) {
  const tags = Array.isArray(article.articleTags)?article.articleTags:[];
  const haystack = normalizeFold([article.title,article.sourceName,article.url,article.description,...tags].join(" "));
  return (genre==="all"||article.genreId===genre) && (!tag||tags.includes(tag)) && haystack.includes(normalizeFold(query));
}

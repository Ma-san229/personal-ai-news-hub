export const escapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export function safeUrl(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password
      ? url.href : null;
  } catch { return null; }
}

export const validDate = (value) => typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value + "T00:00:00Z")) &&
  new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value;

export function cleanExcerpt(value) {
  return String(value || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/https?:\/\/[^\s<>"']+/gi, " ")
    .replace(/(?:Article URL|Comments URL|Comments|Points):\s*\d*/gi, " ")
    .replace(/&(?:amp|lt|gt|quot|apos|#39|nbsp);/g, (m) => ({
      "&amp;":"&", "&lt;":"<", "&gt;":">", "&quot;":'"', "&apos;":"'", "&#39;":"'", "&nbsp;":" "
    })[m])
    .replace(/\s+/g, " ").trim().slice(0, 1200);
}

const shortExcerpt = (value) => {
  const s = cleanExcerpt(value);
  return s.length < 30 ? "" : s.slice(0, 180) + (s.length > 180 ? "…" : "");
};

export function renderDigest(report, { articles = [], dates = [], root = "./" } = {}) {
  if (!validDate(report?.date) || !Array.isArray(report.sections)) throw new Error("Invalid daily report");
  const excerpts = new Map(articles.map((a) => [a.url, a.description]));
  const groups = report.sections.map((s, i) => ({
    label: String(s.label || s.id || "ニュース"),
    items: (Array.isArray(s.items) ? s.items : []).map((it, j) => ({ ...it, anchor: "topic-" + i + "-" + j }))
  }));
  const items = groups.flatMap((g) => g.items);
  const summarized = items.filter((it) => String(it.summary || "").trim()).length;
  const archiveDates = [...new Set([report.date, ...dates.filter(validDate)])].sort().reverse();
  const idx = archiveDates.indexOf(report.date);
  const navLink = (date, label) => date
    ? '<a href="' + root + '?date=' + date + '#dailyDigest">' + escapeHtml(label) + '</a>' : "";
  const archive = '<nav class="digest-nav" aria-label="日付別アーカイブ">' +
    navLink(archiveDates[idx + 1], "← 前のレポート") +
    navLink(archiveDates[idx - 1], "次のレポート →") +
    '<label>日付 <select id="digestDate">' + archiveDates.map((d) =>
      '<option value="' + d + '"' + (d === report.date ? " selected" : "") + '>' + d + '</option>'
    ).join("") + '</select></label><a href="' + root + 'daily/">過去の要約一覧</a><a href="' + root + 'review.html">週次・月次の振り返り</a><a href="' + root + 'rss.xml">RSS</a>' +
    '</nav>';
  const list = items.length ? '<nav class="digest-toc" aria-label="今日のトピック"><h2>今日のトピック</h2><ol>' +
    items.map((it) => '<li><a href="#' + it.anchor + '">' + escapeHtml(it.headline || "無題") + '</a></li>').join("") +
    '</ol></nav>' : '<p class="digest-empty">対象期間の記事はありません。</p>';

  function renderItem(it, category) {
    const importance = /^[SABC]$/.test(it.importance) ? it.importance : null;
    const rank = importance ? '<span class="digest-rank rank-' + importance.toLowerCase() + '">重要度 ' + importance + '</span>' : '<span class="digest-rank">重要度 未評価</span>';
    const facts = Array.isArray(it.facts) ? it.facts : [];
    const primary = facts[0];
    const summary = String(it.summary || "").trim();
    const excerpt = shortExcerpt(it.sourceExcerpt || excerpts.get(primary?.source_url));
    const sourceLinks = facts.map((f) => {
      const url = safeUrl(f.source_url);
      return url ? '<li><a target="_blank" rel="noopener noreferrer" href="' + escapeHtml(url) + '">原文を読む ↗</a> <span class="muted">' + escapeHtml(f.text || "") + ' · ' + escapeHtml(f.source_date || "日付不明") + '</span></li>' : '';
    }).filter(Boolean).join("");
    const why = String(it.why_it_matters || "").trim();
    const adoptionUrl = safeUrl(primary?.source_url);
    const adoptButton = adoptionUrl ? '<button type="button" data-adopt-url="' + escapeHtml(adoptionUrl) + '" data-adopt-title="' + escapeHtml(it.headline || "無題") + '" aria-pressed="false">採用する</button>' : "";
    const implications = Array.isArray(it.implications) ? it.implications : [];
    const detail = implications.length || it.reportedFact
      ? '<details class="digest-detail"><summary>事実・示唆の詳細</summary>' +
      (it.reportedFact ? '<p>' + escapeHtml(it.reportedFact) + '</p>' : '') +
      (implications.length ? '<ul>' + implications.map((i) => '<li>' + escapeHtml(i.text) + ' <small>（仮説）</small></li>').join("") + '</ul>' : '') + '</details>' : '';
    const summaryHtml = summary
      ? '<p class="digest-summary">' + escapeHtml(summary) + '</p>'
      : '<p class="digest-unavailable">AI要約未生成（' + escapeHtml(it.summaryStatus || "未実行または未確認") + '）</p>' +
        (excerpt ? '<p class="digest-excerpt"><small>配信元の抜粋（AI要約ではありません）</small><br>' + escapeHtml(excerpt) + '</p>' : '<p class="muted">本文・抜粋の情報が不足しています。原文をご確認ください。</p>');
    return '<article class="digest-card" id="' + it.anchor + '"><div class="digest-meta">' + rank + '<span>' + escapeHtml(category) + '</span>' +
      ((it.rankReasons || []).length ? '<span>' + escapeHtml(it.rankReasons.join(" · ")) + '</span>' : '') + '</div>' +
      '<h3>' + escapeHtml(it.headline || "無題") + '</h3>' + summaryHtml +
      (why ? '<aside class="digest-why"><strong>なぜ重要なのか</strong><p>' + escapeHtml(why) + '</p></aside>' : '') +
      detail + (sourceLinks ? '<ul class="digest-sources">' + sourceLinks + '</ul>' : '') + adoptButton +
      '</article>';
  }
  const content = groups.map((g) => '<section class="digest-group"><h2>' + escapeHtml(g.label) + '</h2>' +
    (g.items.length ? g.items.map((it) => renderItem(it,g.label)).join("") : '<p class="muted">該当記事なし</p>') + '</section>').join("");
  const tags = groups.filter((g) => g.items.length).map((g) => '<span class="digest-tag">' + escapeHtml(g.label) + '</span>').join("");
  const note = report.summarizedBy
    ? '要約・示唆: ' + escapeHtml(report.summarizedBy) + '（自動生成・原文要確認）'
    : 'AI要約が未生成の記事は、出典と利用可能な抜粋を表示しています。';
  return '<div class="digest-head"><p class="eyebrow">DAILY TECH NEWS / ' + escapeHtml(report.date) + '</p><h1>今日の技術ニュース</h1><div class="digest-meta">' + tags +
    '<span>' + items.length + '記事 / AI要約 ' + summarized + '件</span></div><p class="muted">' + note + '</p></div>' + archive + list + content;
}

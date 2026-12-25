import { renderStructuredSummary } from "./structured-summary-view.mjs";
import { selectPickups, classifyGenre, GENRES, cleanListingExcerpt } from "./editorial-picks.mjs";

import { articleTags } from "./article-tags.mjs";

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
  return cleanListingExcerpt(value, 1200)
    .replace(/https?:\/\/[^\s<>"']+/gi, " ")
    .replace(/(?:Article URL|Comments URL|Comments|Points):\s*\d*/gi, " ")
    .replace(/\s+/g, " ").trim()
    .replace(/&#(?:x[\da-f]*|\d*)$/i,"…").slice(0, 1200);
}

const shortExcerpt = (value) => {
  const s = cleanExcerpt(value);
  return s.length < 30 ? "" : s.slice(0, 180) + (s.length > 180 ? "…" : "");
};

// Calendar is derived only from the published report index. Month browsing
// changes the URL (not the selected report), so browser Back works naturally.
export function calendarModel(current, dates = [], requestedMonth = "") {
  if (!validDate(current)) throw new Error("Invalid report date");
  const all = [...new Set([current,...(Array.isArray(dates)?dates:[]).filter(validDate)])].sort().reverse();
  const months = [...new Set(all.map(d=>d.slice(0,7)))];
  const month = months.includes(requestedMonth) ? requestedMonth : current.slice(0,7);
  const index = months.indexOf(month);
  const year = Number(month.slice(0,4)), m = Number(month.slice(5,7));
  const first = new Date(month+"-01T00:00:00Z").getUTCDay();
  const days = new Date(Date.UTC(year,m,0)).getUTCDate();
  const monthDays = all.filter(d=>d.startsWith(month+"-"));
  const set = new Set(monthDays);
  const cells = Array.from({length:first+days},(_,i)=>{
    if(i<first)return null;
    const day=i-first+1,date=month+"-"+String(day).padStart(2,"0");
    return {day,date,available:set.has(date),selected:date===current};
  });
  while(cells.length%7)cells.push(null);
  return {all,months,month,monthDays,cells,older:months[index+1],newer:months[index-1]};
}

export function renderDateCalendar(current, dates, {root="./",month="",counts={},currentCount}={}) {
  const c = calendarModel(current,dates,month);
  const path = date => root+"?date="+date+"#dailyDigest";
  const monthPath = value => root+"?date="+current+"&amp;month="+value+"#dateCalendar";
  const label = value => Number(value.slice(0,4))+"年"+Number(value.slice(5,7))+"月";
  const monthLink = (value, caption) => value ? '<a href="'+monthPath(value)+'" aria-label="'+caption+'">'+caption+'</a>' : '<span aria-disabled="true">'+caption+'</span>';
  const count = date => date===current && Number.isInteger(currentCount) && currentCount>=0 ? currentCount : Number.isInteger(counts?.[date])&&counts[date]>=0 ? counts[date] : null;
  const dateLink = date => '<a href="'+path(date)+'"'+(date===current?' aria-current="date"':'')+'>'+date+(count(date)===null?'':' <small>'+count(date)+'記事</small>')+'</a>';
  const calendar = '<table class="date-calendar" aria-label="'+label(c.month)+'の公開日"><thead><tr>'+["日","月","火","水","木","金","土"].map(x=>'<th scope="col">'+x+'</th>').join("")+'</tr></thead><tbody>'+
    Array.from({length:c.cells.length/7},(_,i)=>'<tr>'+c.cells.slice(i*7,i*7+7).map(cell=>!cell?'<td></td>':cell.available?
      '<td><a href="'+path(cell.date)+'" aria-label="'+cell.date+' 公開済み'+(count(cell.date)===null?'':' '+count(cell.date)+'記事')+'"'+(cell.selected?' aria-current="date"':'')+'>'+cell.day+'</a></td>':
      '<td><span aria-label="'+cell.date+' 未掲載">'+cell.day+'</span></td>').join("")+'</tr>').join("")+'</tbody></table>';
  const pos=c.all.indexOf(current);
  const nav=(date,caption)=>date?'<a href="'+path(date)+'">'+caption+'<small>'+date+'</small></a>':'<span aria-disabled="true">'+caption+'</span>';
  const years=[...new Set(c.months.map(m=>m.slice(0,4)))];
  return '<aside class="digest-sidebar" aria-label="日付ナビゲーション"><details class="calendar-panel" id="dateCalendar" open><summary>日付から読む <small>'+current+'</small></summary><div class="calendar-inner">'+
    '<div class="report-neighbors">'+nav(c.all[pos+1],"← 前の発行日")+nav(c.all[pos-1],"次の発行日 →")+'</div>'+
    '<div class="calendar-month-nav">'+monthLink(c.older,"← 前月")+'<strong>'+label(c.month)+'</strong>'+monthLink(c.newer,"翌月 →")+'</div>'+
    calendar+'<p class="calendar-note">'+c.monthDays.length+'日分のレポート · 色付きの日が公開済み</p>'+
    '<details class="calendar-month-list"><summary>この月の発行日（'+c.monthDays.length+'日）</summary><ul class="calendar-date-list">'+c.monthDays.map(date=>'<li>'+dateLink(date)+'</li>').join("")+'</ul></details>'+
    '<h2>最近の発行日</h2><ul class="calendar-recent">'+c.all.slice(0,5).map(date=>'<li>'+dateLink(date)+'</li>').join("")+'</ul>'+
    '<h2>年月アーカイブ</h2>'+years.map(y=>'<details class="calendar-year"'+(y===c.month.slice(0,4)?' open':'')+'><summary>'+y+'年</summary><ul>'+c.months.filter(m=>m.startsWith(y+"-")).map(m=>'<li><a href="'+monthPath(m)+'"'+(m===c.month?' aria-current="true"':'')+'>'+Number(m.slice(5,7))+'月（'+c.all.filter(d=>d.startsWith(m+"-")).length+'日）</a></li>').join("")+'</ul></details>').join("")+
    '<p><a href="'+root+'daily/">過去の要約一覧</a></p></div></details></aside>';
}

export function renderDigest(report, { articles = [], dates = [], root = "./", month = "", counts = {} } = {}) {
  if (!validDate(report?.date) || !Array.isArray(report.sections)) throw new Error("Invalid daily report");
  const excerpts = new Map(articles.map((a) => [a.url, a.description]));
  const sourceArticles = new Map(articles.map(a=>[a.url,a]));
  function renderTags(it) {
    const tags = articleTags(it,sourceArticles.get(it.facts?.[0]?.source_url) || it.sourceMetadata);
    return '<div class="article-tags" data-digest-tags="'+it.anchor+'" aria-label="記事のタグ">' + tagLinks(tags,root) + '</div>';
  }
  const groups = report.sections.map((s, i) => ({
    label: String(s.label || s.id || "ニュース"),
    items: (Array.isArray(s.items) ? s.items : []).map((it, j) => ({ ...it, anchor: "topic-" + i + "-" + j }))
  }));
  const items = groups.flatMap((g) => g.items);
  const genres = GENRES.map(([id,label]) => ({id,label,items:items.filter(it => classifyGenre(it)===id)}));
  const genreNav = '<nav class="genre-nav" aria-label="ジャンル別目次"><h2>ジャンル別に読む</h2><ul>' + genres.map(g=> '<li><a href="#genre-'+g.id+'">'+escapeHtml(g.label)+'（'+g.items.length+'件）</a></li>').join("") + '</ul></nav>';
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
  const list = items.length ? '<nav id="all-digest-topics" class="digest-toc" aria-label="今日のトピック"><h2>今日のトピック</h2><ol>' +
    items.map((it) => '<li><a href="#' + it.anchor + '">' + escapeHtml(it.headline || "無題") + '</a></li>').join("") +
    '</ol></nav>' : '<p id="all-digest-topics" class="digest-empty">対象期間の記事はありません。</p>';

  const picks = selectPickups(items, report.date);
  const pickSection = '<section class="editorial-picks" aria-labelledby="editorial-title"><h2 id="editorial-title">今日のピックアップ</h2>' +
    '<p class="muted">技術テーマ・実務性・根拠の有無・更新性・鮮度で選定。関連記事は同じ具体的なテーマに限定しています。</p>' +
    (picks.length ? '<div class="editorial-grid">' + picks.map(p => {
      const it = p.item;
      const body = String(it.summary || "").trim() || shortExcerpt(it.sourceExcerpt);
      return '<article class="editorial-card"><div class="digest-meta"><span class="digest-tag">' + escapeHtml(p.topics[0]) + '</span><span>選定 ' + p.score + '/100</span></div>' +
        '<h3><a href="#' + it.anchor + '">' + escapeHtml(it.headline || "無題") + '</a></h3>' + renderTags(it) +
        '<p class="editorial-excerpt"><small>' + (it.summary ? "AI要約（原文要確認）" : "配信元抜粋（AI要約ではありません）") + '</small><br>' + escapeHtml(body) + '</p>' +
        '<p class="editorial-reasons"><strong>選定理由</strong> ' + escapeHtml(p.reasons.join(" · ")) + '</p>' +
        '<p><a target="_blank" rel="noopener noreferrer" href="' + escapeHtml(p.url) + '">原文を読む</a> <span class="muted">' + escapeHtml(p.source.text || "出典") + ' · ' + escapeHtml(p.source.source_date || "日付不明") + '</span></p>' +
        (p.related.length ? '<div class="editorial-related"><h4>関連記事（' + p.related.length + '件）</h4><ul>' +
          p.related.map(r => '<li><a href="#' + r.item.anchor + '">' + escapeHtml(r.item.headline || "無題") + '</a>' + renderTags(r.item) + '<small>' + escapeHtml(r.relationship) + ' · ' + escapeHtml(r.source.text || "出典") + ' · ' + escapeHtml(r.source.source_date || "日付不明") +
          ' · <a target="_blank" rel="noopener noreferrer" href="' + escapeHtml(r.url) + '">原文</a></small></li>').join("") + '</ul></div>' :
          '<p class="muted">同テーマの関連記事はありません。</p>') + '</article>';
    }).join("") + '</div>' : '<p class="muted">選定基準を満たす記事がありません。下の全記事からご確認ください。</p>') +
    '<p><a href="#all-digest-topics">全記事の目次</a></p></section>';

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
    const structured = summary ? renderStructuredSummary(it.structuredSummary, escapeHtml) : "";
    const summaryHtml = structured || (summary
      ? '<p class="digest-summary">' + escapeHtml(summary) + '</p>'
      : '<p class="digest-unavailable">AI要約未生成（' + escapeHtml(it.summaryStatus || "未実行または未確認") + '）</p>' +
        (excerpt ? '<p class="digest-excerpt"><small>配信元の抜粋（AI要約ではありません）</small><br>' + escapeHtml(excerpt) + '</p>' : '<p class="muted digest-missing-excerpt">本文・抜粋の情報が不足しています。原文をご確認ください。</p>'));
    return '<article class="digest-card" id="' + it.anchor + '"><div class="digest-meta">' + rank + '<span>' + escapeHtml(category) + '</span>' +
      ((it.rankReasons || []).length ? '<span>' + escapeHtml(it.rankReasons.join(" · ")) + '</span>' : '') + '</div>' +
      '<h3>' + escapeHtml(it.headline || "無題") + '</h3>' + renderTags(it) + summaryHtml +
      (why ? '<aside class="digest-why"><strong>なぜ重要なのか</strong><p>' + escapeHtml(why) + '</p></aside>' : '') +
      detail + (sourceLinks ? '<ul class="digest-sources">' + sourceLinks + '</ul>' : '') + adoptButton +
      '</article>';
  }
  const content = genres.map((g) => '<section class="digest-group" id="genre-' + g.id + '"><h2>' + escapeHtml(g.label) + '</h2>' +
    (g.items.length ? g.items.map((it) => renderItem(it,g.label)).join("") : '<p class="muted">該当記事なし</p>') + '</section>').join("");
  const tags = genres.filter((g) => g.items.length).map((g) => '<span class="digest-tag">' + escapeHtml(g.label) + '</span>').join("");
  const note = report.summarizedBy
    ? '要約・示唆: ' + escapeHtml(report.summarizedBy) + '（自動生成・原文要確認）'
    : 'AI要約が未生成の記事は、出典と利用可能な抜粋を表示しています。';
  return '<div class="digest-head"><p class="eyebrow">DAILY TECH NEWS / ' + escapeHtml(report.date) + '</p><h1>'+Number(report.date.slice(0,4))+'年'+Number(report.date.slice(5,7))+'月'+Number(report.date.slice(8,10))+'日の技術ニュース</h1><div class="digest-meta">' + tags +
    '<span>' + items.length + '記事 / AI要約 ' + summarized + '件</span></div><p class="muted">' + note + '</p></div>' + archive + '<div class="digest-layout">' + renderDateCalendar(report.date,dates,{root,month,counts,currentCount:items.length}) + '<div class="digest-reading">' + pickSection + genreNav + list + content + '</div></div>';
}

function tagLinks(tags,root) {
  return tags.length?tags.map(tag=>'<a class="article-tag" href="'+root+'?tag='+encodeURIComponent(tag)+'#allNews">#'+escapeHtml(tag)+'</a>').join(""):'<small class="muted">タグなし</small>';
}

// Supplement source metadata without replacing the digest or resetting
// calendar/details state, adoption state, or scroll/focus.
export function enrichDigest(target, report, articles, root="./") {
  const source = new Map(articles.map(a=>[a.url,a]));
  report.sections.forEach((section,i)=>(section.items||[]).forEach((it,j)=>{
    const anchor="topic-"+i+"-"+j;
    const article=source.get(it.facts?.[0]?.source_url);
    if (!article) return;
    const html=tagLinks(articleTags(it,article),root);
    for(const element of target.querySelectorAll('[data-digest-tags="'+anchor+'"]')) {
      if(element.innerHTML!==html && !element.contains(element.ownerDocument.activeElement)) element.innerHTML=html;
    }
    const excerpt=shortExcerpt(it.sourceExcerpt || article.description);
    const missing=target.querySelector("#"+anchor+" .digest-missing-excerpt");
    if(missing && excerpt) {
      missing.className="digest-excerpt";
      missing.innerHTML='<small>配信元の抜粋（AI要約ではありません）</small><br>'+escapeHtml(excerpt);
    }
  }));
}

// Old reports lack the source-side tags; supplement after the first daily render.
export function needsDigestEnrichment(report) {
  return report.sections.some(s=>s.items?.some(it=>it.facts?.[0]?.source_url && !it.sourceMetadata));
}

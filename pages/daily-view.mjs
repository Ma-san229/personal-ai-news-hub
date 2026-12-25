import { JAPANESE, message, hrefWithLanguage, translatedFields } from "./locale.mjs";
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

export function renderDateCalendar(current, dates, {root="./",month="",counts={},currentCount,locale=JAPANESE}={}) {
  const t=key=>escapeHtml(message(locale,key));
  const link=href=>escapeHtml(hrefWithLanguage(href,locale));
  const c = calendarModel(current,dates,month);
  const path = date => link(root+"?date="+date+"#dailyDigest");
  const monthPath = value => link(root+"?date="+current+"&month="+value+"#dateCalendar");
  const label = value => locale.lang==="ja"?Number(value.slice(0,4))+"年"+Number(value.slice(5,7))+"月":new Intl.DateTimeFormat(locale.lang,{year:"numeric",month:"long",timeZone:"UTC"}).format(new Date(value+"-01T00:00:00Z"));
  const monthLink = (value, caption) => value ? '<a href="'+monthPath(value)+'" aria-label="'+caption+'">'+caption+'</a>' : '<span aria-disabled="true">'+caption+'</span>';
  const count = date => date===current && Number.isInteger(currentCount) && currentCount>=0 ? currentCount : Number.isInteger(counts?.[date])&&counts[date]>=0 ? counts[date] : null;
  const dateLink = date => '<a href="'+path(date)+'"'+(date===current?' aria-current="date"':'')+'>'+date+(count(date)===null?'':' <small>'+count(date)+t("記事")+'</small>')+'</a>';
  const calendar = '<table class="date-calendar" aria-label="'+label(c.month)+(t("の公開日")+"\"><thead><tr>")+(locale.lang==="ja"?[t("日"),"月","火","水","木","金","土"]:Array.from({length:7},(_,i)=>new Intl.DateTimeFormat(locale.lang,{weekday:"short",timeZone:"UTC"}).format(new Date(Date.UTC(2023,0,1+i))))).map(x=>'<th scope="col">'+x+'</th>').join("")+'</tr></thead><tbody>'+
    Array.from({length:c.cells.length/7},(_,i)=>'<tr>'+c.cells.slice(i*7,i*7+7).map(cell=>!cell?'<td></td>':cell.available?
      '<td><a href="'+path(cell.date)+'" aria-label="'+cell.date+' '+t("公開済み")+(count(cell.date)===null?'':' '+count(cell.date)+t("記事"))+'"'+(cell.selected?' aria-current="date"':'')+'>'+cell.day+'</a></td>':
      '<td><span aria-label="'+cell.date+(" "+t("未掲載")+"\">")+cell.day+'</span></td>').join("")+'</tr>').join("")+'</tbody></table>';
  const pos=c.all.indexOf(current);
  const nav=(date,caption)=>date?'<a href="'+path(date)+'">'+caption+'<small>'+date+'</small></a>':'<span aria-disabled="true">'+caption+'</span>';
  const years=[...new Set(c.months.map(m=>m.slice(0,4)))];
  return ("<aside class=\"digest-sidebar\" aria-label=\""+t("日付ナビゲーション")+"\"><details class=\"calendar-panel\" id=\"dateCalendar\" open><summary>"+t("日付から読む")+" <small>")+current+'</small></summary><div class="calendar-inner">'+
    '<div class="report-neighbors">'+nav(c.all[pos+1],t("← 前の発行日"))+nav(c.all[pos-1],t("次の発行日 →"))+'</div>'+
    '<div class="calendar-month-nav">'+monthLink(c.older,t("← 前月"))+'<strong>'+label(c.month)+'</strong>'+monthLink(c.newer,t("翌月 →"))+'</div>'+
    calendar+'<p class="calendar-note">'+c.monthDays.length+(t("日分のレポート · 色付きの日が公開済み")+"</p>")+
    ("<details class=\"calendar-month-list\"><summary>"+t("この月の発行日")+"（")+c.monthDays.length+t("日")+'）</summary><ul class="calendar-date-list">'+c.monthDays.map(date=>'<li>'+dateLink(date)+'</li>').join("")+'</ul></details>'+
    ("<h2>"+t("最近の発行日")+"</h2><ul class=\"calendar-recent\">")+c.all.slice(0,5).map(date=>'<li>'+dateLink(date)+'</li>').join("")+'</ul>'+
    ("<h2>"+t("年月アーカイブ")+"</h2>")+years.map(y=>'<details class="calendar-year"'+(y===c.month.slice(0,4)?' open':'')+'><summary>'+y+'年</summary><ul>'+c.months.filter(m=>m.startsWith(y+"-")).map(m=>'<li><a href="'+monthPath(m)+'"'+(m===c.month?' aria-current="true"':'')+'>'+Number(m.slice(5,7))+'月（'+c.all.filter(d=>d.startsWith(m+"-")).length+'日）</a></li>').join("")+'</ul></details>').join("")+
    '<p><a href="'+link(root+'daily/')+("\">"+t("過去の要約一覧")+"</a></p></div></details></aside>");
}

export function renderDigest(report, { articles = [], dates = [], root = "./", month = "", counts = {}, locale=JAPANESE, translations={} } = {}) {
  const t=key=>escapeHtml(message(locale,key));
  const link=href=>escapeHtml(hrefWithLanguage(href,locale));
  const shown=it=>translatedFields(it, translations?.[it.anchor], locale);
  const originalBadge=it=>locale.lang!=="ja" && shown(it).headline===it.headline ? '<small class="muted">' + t("未翻訳・原文表示") + '</small>' : "";
  if (!validDate(report?.date) || !Array.isArray(report.sections)) throw new Error("Invalid daily report");
  const excerpts = new Map(articles.map((a) => [a.url, a.description]));
  const sourceArticles = new Map(articles.map(a=>[a.url,a]));
  function renderTags(it) {
    const tags = articleTags(it,sourceArticles.get(it.facts?.[0]?.source_url) || it.sourceMetadata);
    return '<div class="article-tags" data-digest-tags="'+it.anchor+("\" aria-label=\""+t("記事のタグ")+"\">") + tagLinks(tags,root,locale) + '</div>';
  }
  const groups = report.sections.map((s, i) => ({
    label: String(s.label || s.id || "ニュース"),
    items: (Array.isArray(s.items) ? s.items : []).map((it, j) => ({ ...it, anchor: "topic-" + i + "-" + j }))
  }));
  const items = groups.flatMap((g) => g.items);
  const genres = GENRES.map(([id,label]) => ({id,label,items:items.filter(it => classifyGenre(it)===id)}));
  const genreNav = ("<nav class=\"genre-nav\" aria-label=\""+t("ジャンル別目次")+"\"><h2>"+t("ジャンル別に読む")+"</h2><ul>") + genres.map(g=> '<li><a href="#genre-'+g.id+'">'+t(g.label)+'（'+g.items.length+t("件")+'）</a></li>').join("") + '</ul></nav>';
  const summarized = items.filter((it) => String(it.summary || "").trim()).length;
  const archiveDates = [...new Set([report.date, ...dates.filter(validDate)])].sort().reverse();
  const idx = archiveDates.indexOf(report.date);
  const navLink = (date, label) => date
    ? '<a href="' + link(root + '?date=' + date + '#dailyDigest') + '">' + label + '</a>' : "";
  const archive = ("<nav class=\"digest-nav\" aria-label=\""+t("日付別アーカイブ")+"\">") +
    navLink(archiveDates[idx + 1], t("← 前のレポート")) +
    navLink(archiveDates[idx - 1], t("次のレポート →")) +
    '<label>'+t("日付")+' <select id="digestDate">' + archiveDates.map((d) =>
      '<option value="' + d + '"' + (d === report.date ? " selected" : "") + '>' + d + '</option>'
    ).join("") + '</select></label><a href="' + link(root + 'daily/') + ("\">"+t("過去の要約一覧")+"</a><a href=\"") + link(root + 'review.html') + ("\">"+t("週次・月次の振り返り")+"</a><a href=\"") + root + 'rss.xml">RSS</a>' +
    '</nav>';
  const list = items.length ? ("<nav id=\"all-digest-topics\" class=\"digest-toc\" aria-label=\""+t("今日のトピック")+"\"><h2>"+t("今日のトピック")+"</h2><ol>") +
    items.map((it) => '<li><a href="#' + it.anchor + '">' + escapeHtml(shown(it).headline || message(locale,"無題")) + '</a></li>').join("") +
    '</ol></nav>' : ("<p id=\"all-digest-topics\" class=\"digest-empty\">"+t("対象期間の記事はありません。")+"</p>");

  const picks = selectPickups(items, report.date);
  const pickSection = ("<section class=\"editorial-picks\" aria-labelledby=\"editorial-title\"><h2 id=\"editorial-title\">"+t("今日のピックアップ")+"</h2>") +
    ("<p class=\"muted\">"+t("技術テーマ・実務性・根拠の有無・更新性・鮮度で選定。関連記事は同じ具体的なテーマに限定しています。")+"</p>") +
    (picks.length ? '<div class="editorial-grid">' + picks.map(p => {
      const it = p.item;
      const view=shown(it);
      const body = String(view.summary || "").trim() || shortExcerpt(view.sourceExcerpt);
      const bodyTranslated=view.summary!==it.summary||view.sourceExcerpt!==it.sourceExcerpt;
      return '<article class="editorial-card"><div class="digest-meta"><span class="digest-tag">' + escapeHtml(p.topics[0]) + '</span><span>選定 ' + p.score + '/100</span></div>' +
        '<h3><a href="#' + it.anchor + '">' + escapeHtml(view.headline || message(locale,"無題")) + '</a></h3>' + originalBadge(it) + renderTags(it) +
        '<p class="editorial-excerpt"><small>' + (it.summary ? t("AI要約（原文要確認）") : t(bodyTranslated?"翻訳配信元抜粋（AI要約ではありません）":"配信元抜粋（AI要約ではありません）"))+(locale.lang!=="ja"&&!bodyTranslated?" · "+t("未翻訳・原文表示"):"") + '</small><br>' + escapeHtml(body) + '</p>' +
        ("<p class=\"editorial-reasons\"><strong>"+t("選定理由")+"</strong> ") + escapeHtml(p.reasons.join(" · ")) + '</p>' +
        '<p><a target="_blank" rel="noopener noreferrer" href="' + escapeHtml(p.url) + ("\">"+t("原文を読む")+"</a> <span class=\"muted\">") + escapeHtml(p.source.text || t("出典")) + ' · ' + escapeHtml(p.source.source_date || t("日付不明")) + '</span></p>' +
        (p.related.length ? ("<div class=\"editorial-related\"><h4>"+t("関連記事")+"（") + p.related.length + t("件")+'）</h4><ul>' +
          p.related.map(r => '<li><a href="#' + r.item.anchor + '">' + escapeHtml(shown(r.item).headline || message(locale,"無題")) + '</a>' + originalBadge(r.item) + renderTags(r.item) + '<small>' + escapeHtml(r.relationship) + ' · ' + escapeHtml(r.source.text || t("出典")) + ' · ' + escapeHtml(r.source.source_date || t("日付不明")) +
          ' · <a target="_blank" rel="noopener noreferrer" href="' + escapeHtml(r.url) + '">'+t("原文")+'</a></small></li>').join("") + '</ul></div>' :
          ("<p class=\"muted\">"+t("同テーマの関連記事はありません。")+"</p>")) + '</article>';
    }).join("") + '</div>' : ("<p class=\"muted\">"+t("選定基準を満たす記事がありません。下の全記事からご確認ください。")+"</p>")) +
    ("<p><a href=\"#all-digest-topics\">"+t("全記事の目次")+"</a></p></section>");

  function renderItem(it, category) {
    const importance = /^[SABC]$/.test(it.importance) ? it.importance : null;
    const rank = importance ? '<span class="digest-rank rank-' + importance.toLowerCase() + ("\">"+t("重要度")+" ") + importance + '</span>' : ("<span class=\"digest-rank\">"+t("重要度 未評価")+"</span>");
    const facts = Array.isArray(it.facts) ? it.facts : [];
    const primary = facts[0];
    const view=shown(it);
    const summary = String(view.summary || "").trim();
    const excerpt = shortExcerpt(view.sourceExcerpt || excerpts.get(primary?.source_url));
    const sourceLinks = facts.map((f) => {
      const url = safeUrl(f.source_url);
      return url ? '<li><a target="_blank" rel="noopener noreferrer" href="' + escapeHtml(url) + ("\">"+t("原文を読む")+" ↗</a> <span class=\"muted\">") + escapeHtml(f.text || "") + ' · ' + escapeHtml(f.source_date || t("日付不明")) + '</span></li>' : '';
    }).filter(Boolean).join("");
    const why = String(view.why_it_matters || "").trim();
    const adoptionUrl = safeUrl(primary?.source_url);
    const adoptButton = adoptionUrl ? '<button type="button" data-adopt-url="' + escapeHtml(adoptionUrl) + '" data-adopt-title="' + escapeHtml(it.headline || t("無題")) + ("\" aria-pressed=\"false\">"+t("採用する")+"</button>") : "";
    const implications = Array.isArray(it.implications) ? it.implications : [];
    const detail = implications.length || it.reportedFact
      ? ("<details class=\"digest-detail\"><summary>"+t("事実・示唆の詳細")+"</summary>") +
      (it.reportedFact ? '<p>' + escapeHtml(it.reportedFact) + '</p>' : '') +
      (implications.length ? '<ul>' + implications.map((i) => '<li>' + escapeHtml(i.text) + ' <small>（'+t("仮説")+'）</small></li>').join("") + '</ul>' : '') + '</details>' : '';
    const structured = summary ? renderStructuredSummary(view.structuredSummary, escapeHtml, locale) : "";
    const summaryHtml = structured || (summary
      ? '<p class="digest-summary">' + escapeHtml(summary) + '</p>'
      : ("<p class=\"digest-unavailable\">"+t("AI要約未生成")+"（") + t(it.summaryStatus || "未実行または未確認") + '）</p>' +
        (excerpt ? '<p class="digest-excerpt"><small>'+t(view.sourceExcerpt!==it.sourceExcerpt?"翻訳配信元抜粋（AI要約ではありません）":"配信元の抜粋（AI要約ではありません）")+(locale.lang!=="ja"&&view.sourceExcerpt===it.sourceExcerpt?" · "+t("未翻訳・原文表示"):"")+'</small><br>' + escapeHtml(excerpt) + '</p>' : ("<p class=\"muted digest-missing-excerpt\">"+t("本文・抜粋の情報が不足しています。原文をご確認ください。")+"</p>")));
    return '<article class="digest-card" id="' + it.anchor + '"><div class="digest-meta">' + rank + '<span>' + t(category) + '</span>' +
      ((it.rankReasons || []).length ? '<span>' + escapeHtml(it.rankReasons.join(" · ")) + '</span>' : '') + '</div>' +
      '<h3>' + escapeHtml(view.headline || message(locale,"無題")) + '</h3>' + originalBadge(it) + renderTags(it) + (locale.lang!=="ja"&&view.summary===it.summary&&it.summary?'<small class="muted">'+t("未翻訳・原文表示")+'</small>':"") + summaryHtml +
      (why ? ("<aside class=\"digest-why\"><strong>"+t("なぜ重要なのか")+"</strong><p>") + (locale.lang!=="ja"&&view.why_it_matters===it.why_it_matters?'<small>'+t("未翻訳・原文表示")+'</small><br>':"") + escapeHtml(why) + '</p></aside>' : '') +
      detail + (sourceLinks ? '<ul class="digest-sources">' + sourceLinks + '</ul>' : '') + adoptButton +
      '</article>';
  }
  const content = genres.map((g) => '<section class="digest-group" id="genre-' + g.id + '"><h2>' + t(g.label) + '</h2>' +
    (g.items.length ? g.items.map((it) => renderItem(it,g.label)).join("") : ("<p class=\"muted\">"+t("該当記事なし")+"</p>")) + '</section>').join("");
  const tags = genres.filter((g) => g.items.length).map((g) => '<span class="digest-tag">' + t(g.label) + '</span>').join("");
  const note = report.summarizedBy
    ? t("要約・示唆")+': ' + escapeHtml(report.summarizedBy) + ("（"+t("自動生成・原文要確認")+"）")
    : t("AI要約が未生成の記事は、出典と利用可能な抜粋を表示しています。");
  return '<div class="digest-head"><p class="eyebrow">DAILY TECH NEWS / ' + escapeHtml(report.date) + '</p><h1>'+(locale.lang==="ja"?Number(report.date.slice(0,4))+'年'+Number(report.date.slice(5,7))+'月'+Number(report.date.slice(8,10))+'日の技術ニュース':t("技術ニュース")+' · '+new Intl.DateTimeFormat(locale.lang,{dateStyle:"long",timeZone:"UTC"}).format(new Date(report.date+"T00:00:00Z")))+'</h1><div class="digest-meta">' + tags +
    '<span>' + items.length + (t("記事")+" / "+t("AI要約")+" ") + summarized + t("件")+'</span></div><p class="muted">' + note + '</p>' + (locale.lang!=="ja"?'<p class="muted">'+t("翻訳がない箇所は原文で表示しています。出典・根拠・タグは原データです。")+'</p>':"") + '</div>' + archive + '<div class="digest-layout">' + renderDateCalendar(report.date,dates,{root,month,counts,currentCount:items.length,locale}) + '<div class="digest-reading">' + pickSection + genreNav + list + content + '</div></div>';
}

function tagLinks(tags,root,locale=JAPANESE) {
  const t=key=>escapeHtml(message(locale,key));
  return tags.length?tags.map(tag=>'<a class="article-tag" href="'+escapeHtml(hrefWithLanguage(root+'?tag='+encodeURIComponent(tag)+'#allNews',locale))+'">#'+escapeHtml(tag)+'</a>').join(""):("<small class=\"muted\">"+t("タグなし")+"</small>");
}

// Supplement source metadata without replacing the digest or resetting
// calendar/details state, adoption state, or scroll/focus.
export function enrichDigest(target, report, articles, root="./",locale=JAPANESE) {
  const t=key=>escapeHtml(message(locale,key));
  const source = new Map(articles.map(a=>[a.url,a]));
  report.sections.forEach((section,i)=>(section.items||[]).forEach((it,j)=>{
    const anchor="topic-"+i+"-"+j;
    const article=source.get(it.facts?.[0]?.source_url);
    if (!article) return;
    const html=tagLinks(articleTags(it,article),root,locale);
    for(const element of target.querySelectorAll('[data-digest-tags="'+anchor+'"]')) {
      if(element.innerHTML!==html && !element.contains(element.ownerDocument.activeElement)) element.innerHTML=html;
    }
    const excerpt=shortExcerpt(it.sourceExcerpt || article.description);
    const missing=target.querySelector("#"+anchor+" .digest-missing-excerpt");
    if(missing && excerpt) {
      missing.className="digest-excerpt";
      missing.innerHTML=("<small>"+t("配信元の抜粋（AI要約ではありません）")+(locale.lang!=="ja"?" · "+t("未翻訳・原文表示"):"")+"</small><br>")+escapeHtml(excerpt);
    }
  }));
}

// Old reports lack the source-side tags; supplement after the first daily render.
export function needsDigestEnrichment(report) {
  return report.sections.some(s=>s.items?.some(it=>it.facts?.[0]?.source_url && !it.sourceMetadata));
}

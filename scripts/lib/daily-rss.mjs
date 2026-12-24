import { escapeHtml, validDate } from "../../pages/daily-view.mjs";
const site = "https://ma-san229.github.io/personal-ai-news-hub/";
const xml = value => String(value ?? "").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]));
export function renderDailyRss(reports) {
  const seen = new Set();
  const items = reports.filter(r=>validDate(r?.date)&&Array.isArray(r.sections)&&!seen.has(r.date)&&(seen.add(r.date),true))
    .sort((a,b)=>b.date.localeCompare(a.date)).slice(0,30).map(r=>{
      const articles = r.sections.flatMap(s=>Array.isArray(s.items)?s.items:[]);
      const link=site+"?date="+r.date;
      const count=articles.filter(a=>typeof a.summary==="string"&&a.summary.trim()).length;
      const description=[articles.length+"記事 / AI要約 "+count+"件",...articles.slice(0,5).map(a=>String(a.headline||"無題")+(a.summary?"："+String(a.summary).slice(0,180):"（AI要約未生成）"))].join("\n");
      return "<item><title>"+xml("技術ニュース "+r.date)+"</title><link>"+xml(link)+"</link><guid isPermaLink=\"true\">"+xml(link)+"</guid><description>"+xml(escapeHtml(description))+"</description></item>";
    });
  return '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>Signal Shelf 技術ニュース</title><link>'+site+'</link><description>日次の技術ニュースダイジェスト。AI要約の未生成状態を明示。</description><language>ja</language>'+items.join("\n")+"</channel></rss>\n";
}

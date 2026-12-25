import { bindAdoptions } from "./adoption-ui.mjs";
bindAdoptions(document);
import { validDate, renderDigest } from "./daily-view.mjs";
const digest = document.querySelector("#dailyDigest");
// Older HTML exports keep their original markup as a fallback if JSON is missing.
async function refreshDigest() {
  const current = digest?.querySelector("#digestDate")?.value;
  if (!validDate(current)) return;
  try {
    const report = await fetch("./" + current + ".json").then(r => r.ok ? r.json() : Promise.reject());
    if (report.date !== current) return;
    const [news,index] = await Promise.all([fetch("../data/news.json").then(r=>r.ok?r.json():null).catch(()=>null),fetch("../data/daily-index.json").then(r=>r.ok?r.json():null).catch(()=>null)]);
    digest.innerHTML = renderDigest(report, {root:"../",articles:news?.articles||[],dates:index?.dates||[],counts:index?.counts||{},month:new URLSearchParams(location.search).get("month")||""});
    bindAdoptions(digest);
    const calendar=digest.querySelector("#dateCalendar");
    if(calendar && matchMedia("(max-width:900px)").matches && location.hash!=="#dateCalendar") calendar.open=false;
    if(location.hash==="#dateCalendar") calendar?.scrollIntoView({block:"start"});
  } catch { /* existing static content remains readable */ }
}
await refreshDigest();
const select = document.querySelector("#digestDate");
if (select) {
  fetch("../data/daily-index.json")
    .then((r) => r.ok ? r.json() : Promise.reject())
    .then((index) => {
      const current = select.value;
      const dates = [...new Set([current, ...(index.dates || []).filter(validDate)])].sort().reverse();
      select.replaceChildren(...dates.map((d) => Object.assign(document.createElement("option"), {value:d, textContent:d, selected:d===current})));
    }).catch(() => {});
  select.addEventListener("change", () => {
    if (validDate(select.value)) location.href = "../?date=" + select.value + "#dailyDigest";
  });
}
const archive = document.querySelector("#dailyArchive");
if (archive) {
  fetch("../data/daily-index.json", {cache:"no-store"})
    .then((r) => r.ok ? r.json() : Promise.reject())
    .then((index) => {
      const dates = [...new Set((index.dates || []).filter(validDate))].sort().reverse();
      const months = new Map();
      for (const date of dates) {
        const month=date.slice(0,7);
        if(!months.has(month)) months.set(month,[]);
        months.get(month).push(date);
      }
      archive.replaceChildren(...[...months].map(([month,monthDates],i)=>{
        const item=document.createElement("li"), details=document.createElement("details");
        details.open=i===0;
        const summary=Object.assign(document.createElement("summary"), {textContent:month+"（"+monthDates.length+"件）"});
        const list=document.createElement("ol");
        for(const date of monthDates) {
          const row=document.createElement("li");
          row.append(Object.assign(document.createElement("a"),{href:"../?date="+date+"#dailyDigest",textContent:date}));
          list.append(row);
        }
        details.append(summary,list); item.append(details);return item;
      }));
      if (!dates.length) archive.textContent = "日次レポートはまだありません。";
    }).catch(() => { archive.textContent = "アーカイブを読み込めませんでした。"; });
}

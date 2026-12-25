import {loadLocale,setupLocaleUI,message,hrefWithLanguage} from "./locale.mjs";
import { fetchJson } from "./news-data.mjs";
import { bindAdoptions } from "./adoption-ui.mjs";
const locale=await loadLocale("../");
setupLocaleUI(locale);
const t=key=>message(locale,key);
bindAdoptions(document,locale);
import { validDate } from "./daily-view.mjs";
import { installDailyNavigation } from "./daily-navigation.mjs";
const digest = document.querySelector("#dailyDigest");
const current = digest?.querySelector("#digestDate")?.value;
if(validDate(current)) installDailyNavigation({target:digest,root:"../",initialDate:current,locale,onReport:date=>{const status=document.querySelector(".topbar .status");if(status)status.textContent="DAILY / "+date;}});
const archive = document.querySelector("#dailyArchive");
if (archive) {
  fetchJson("../data/daily-index.json")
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
        const summary=Object.assign(document.createElement("summary"), {textContent:month+"（"+monthDates.length+t("件")+"）"});
        const list=document.createElement("ol");
        for(const date of monthDates) {
          const row=document.createElement("li");
          row.append(Object.assign(document.createElement("a"),{href:hrefWithLanguage("../?date="+date+"#dailyDigest",locale),textContent:date}));
          list.append(row);
        }
        details.append(summary,list); item.append(details);return item;
      }));
      if (!dates.length) archive.textContent = t("日次レポートはまだありません。");
    }).catch(() => { archive.textContent = t("アーカイブを読み込めませんでした。"); });
}

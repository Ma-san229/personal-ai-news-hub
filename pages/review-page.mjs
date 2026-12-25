import {loadLocale,setupLocaleUI,message} from "./locale.mjs";
import { validDate } from "./daily-view.mjs";
import { reportPeriod, aggregateReports, loadAdoptions, toggleAdoption, saveAdoptions, articleKey } from "./review-data.mjs";
const locale=await loadLocale("./");
setupLocaleUI(locale);
const t=key=>message(locale,key);
const target = document.querySelector("#review"), period = document.querySelector("#period");
const list = document.querySelector("#adoptions");
let storage; try { storage = window.localStorage; } catch {}
const adoptions = loadAdoptions(storage);
let generation=0;
function el(tag,text) { const node=document.createElement(tag); if(text != null) node.textContent=text; return node; }
function link(title,url) { const a=el("a",title); a.href=url; a.target="_blank"; a.rel="noopener noreferrer"; return a; }
function renderAdoptions() {
  list.replaceChildren();
  for (const a of adoptions.values()) {
    const item=el("li"); item.append(link(a.title,a.url), " ");
    const button=el("button",t("解除")); button.type="button";
    button.addEventListener("click",()=>{adoptions.delete(a.url); persist(); renderAdoptions(); refreshButtons();});
    item.append(button); list.append(item);
  }
  if (!adoptions.size) list.append(el("li",t("採用記事はまだありません。")));
}
function persist(){try{saveAdoptions(storage,adoptions);}catch{alert("ブラウザに保存できませんでした。JSONで保存できます。");}}
function refreshButtons(){for(const button of target.querySelectorAll("[data-adopt-url]")){const active=adoptions.has(button.dataset.adoptUrl);button.textContent=t(active?"採用済み・解除":"採用する");button.setAttribute("aria-pressed",String(active));}}
async function refresh() {
  const token=++generation;
  target.replaceChildren(el("p",t("日次レポートを読み込み中…")));
  try {
    const index=await fetch("./data/daily-index.json",{cache:"no-store"}).then(r=>{if(!r.ok)throw Error();return r.json();});
    if(!validDate(index.latest))throw Error();
    const dates=reportPeriod(index.latest,period.value);
    const available=new Set((index.dates||[]).filter(validDate));
    const wanted=dates.filter(d=>available.has(d));
    const reports=[];
    // Small batches avoid bursting requests. A failed/mismatched report counts as missing.
    for(let i=0;i<wanted.length;i+=6){
      const rows=await Promise.all(wanted.slice(i,i+6).map(async d=>{try{const r=await fetch("./daily/"+d+".json",{cache:"no-store"});const j=r.ok?await r.json():null;return j?.date===d?j:null;}catch{return null;}}));
      reports.push(...rows.filter(Boolean));
    }
    if(token!==generation)return;
    const result=aggregateReports(dates,reports);
    target.replaceChildren(el("h2",dates[0]+" ～ "+dates.at(-1)),el("p",result.observedDays+"/"+result.expectedDays+" 日取得・重複除外 "+result.entries.length+" 記事"));
    if(result.missingDates.length)target.append(el("p","未取得日（推測補完なし）："+result.missingDates.join("、")));
    target.append(el("p",t("日次レポートに掲載された記事の集計です。全体の流行・読者評価・事実検証を示すものではありません。")));
    for(const [heading,rows] of [[t("カテゴリ別"),result.categories],[t("掲載元別（見直しの参考）"),result.sources]]){
      const ul=el("ul"); for(const row of rows)ul.append(el("li",t(row.name)+"："+row.count+t("件")));
      target.append(el("h3",heading),ul);
    }
    target.append(el("h2",t("掲載記事")));
    for(const a of result.entries){
      const card=el("article");card.className="digest-card";
      const h=el("h3");h.append(link(a.title,a.url));card.append(h,el("p",a.date+" / "+t(a.category)),el("p",a.summary ? a.summary : t("AI要約未生成。原文を確認してください。")));
      if(locale.lang!=="ja")card.append(el("small",t("未翻訳・原文表示")));
      const button=el("button");button.type="button";button.dataset.adoptUrl=articleKey(a.url);
      button.addEventListener("click",()=>{toggleAdoption(adoptions,a.url,a.title);persist();renderAdoptions();refreshButtons();});
      card.append(button);target.append(card);
    }
    refreshButtons();
  }catch{if(token===generation)target.replaceChildren(el("p",t("集計を読み込めませんでした。日次レポートへ戻って再試行してください。")));}
}
document.querySelector("#export").addEventListener("click",()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify([...adoptions.values()],null,2)+"\n"],{type:"application/json"}));
  const a=el("a");a.href=url;a.download="adoption-local.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
period.addEventListener("change",refresh);
renderAdoptions();refresh();

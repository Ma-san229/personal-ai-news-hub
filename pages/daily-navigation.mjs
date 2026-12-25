import { JAPANESE, normalizeLanguage, message } from "./locale.mjs";
import { fetchJson, forgetJson } from "./news-data.mjs";
import { bindAdoptions } from "./adoption-ui.mjs";
import { renderDigest, renderDateCalendar, enrichDigest, needsDigestEnrichment, validDate } from "./daily-view.mjs";

// Same-origin links explicitly targeting the digest or calendar only. Hash
// links to individual articles and other tabs remain native links.
export function parseDailyLink(href, base) {
  try {
    const url=new URL(href,base), site=new URL(base);
    if(url.origin!==site.origin || url.pathname!==site.pathname ||
       !["#dailyDigest","#dateCalendar"].includes(url.hash) ||
       [...url.searchParams.keys()].some(k=>!["date","month","lang"].includes(k))) return null;
    const date=url.searchParams.get("date"),month=url.searchParams.get("month")||"";
    const lang=normalizeLanguage(url.searchParams.get("lang"));
    return validDate(date) && (!month||/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month)) ? {date,month,lang,hash:url.hash,url} : null;
  } catch{return null;}
}

export function createDailyLoader({indexPath,reportPath,newsPath,fetcher=fetchJson, invalidate=fetcher===fetchJson?forgetJson:()=>{}}) {
  let indexPromise;
  const reports=new Map();
  function index() {
    return indexPromise ||= fetcher(indexPath).then(value=>{
      if(!validDate(value?.latest)||!Array.isArray(value.dates)) throw Error("Invalid index");
      return {...value,dates:[...new Set(value.dates.filter(validDate))].sort().reverse()};
    }).catch(error=>{indexPromise=undefined;invalidate(indexPath);throw error;});
  }
  function report(date,priority="auto") {
    if(!validDate(date)) return Promise.reject(Error("Invalid date"));
    if(!reports.has(date)) reports.set(date,fetcher(reportPath(date),{priority}).then(value=>{
      if(value?.date!==date||!Array.isArray(value.sections))throw Error("Invalid report");
      return value;
    }).catch(e=>{reports.delete(date);invalidate(reportPath(date));throw e;}));
    return reports.get(date);
  }
  function adjacent(dates,date) {
    const i=dates.indexOf(date);
    return i<0?[]:[dates[i+1],dates[i-1]].filter(Boolean);
  }
  return {index,report,adjacent,news:()=>fetcher(newsPath,{priority:"low"})};
}

export function installDailyNavigation({target,root="./",initialDate="",onIndex,onReport,fetcher=fetchJson,locale=JAPANESE}) {
  if(!target)return null;
  // Establish the base once: a direct historical page can navigate to the
  // canonical homepage URL without losing its data paths.
  const base=new URL(root,location.href);
  const t=key=>message(locale,key);
  const dataPath=path=>root==="./"? "./"+path : new URL(path,base).href;
  const loader=createDailyLoader({indexPath:dataPath("data/daily-index.json"),reportPath:d=>dataPath("daily/"+d+".json"),newsPath:dataPath("data/news.json"),fetcher});
  let generation=0,current=null,indexData=null,idle;
  const status=document.createElement("p");
  status.className="digest-load-status";
  status.setAttribute("role","status");
  status.hidden=true;
  target.before(status);
  function targetState() {
    const params=new URLSearchParams(location.search);
    return {date:params.get("date")||initialDate||"",month:params.get("month")||"",hash:location.hash};
  }
  function schedulePrefetch(date,token) {
    const task=async()=>{
      if(token!==generation||document.hidden) return;
      for(const next of loader.adjacent(indexData.dates,date)){
        if(token!==generation||document.hidden)break;
        await loader.report(next,"low").catch(()=>{});
      }
    };
    if(typeof requestIdleCallback==="function"){if(idle!==undefined)cancelIdleCallback(idle);idle=requestIdleCallback(task,{timeout:1500});}
    else {clearTimeout(idle);idle=setTimeout(task,250);}
  }
  async function navigate(state,{push=false,initial=false,historyMove=false}={}) {
    const token=++generation;
    if(current){status.textContent=t("レポートを読み込み中…");status.hidden=false;}
    target.setAttribute("aria-busy","true");
    try{
      const index=indexData ||= await loader.index();
      if(token!==generation)return false;
      onIndex?.(index);
      const requested=state.date;
      const date=validDate(requested)&&index.dates.includes(requested)?requested:(!push&&initialDate===requested&&validDate(requested)?requested:index.latest);
      if((push||historyMove)&&requested&&date!==requested)throw Error("Date is not published");
      const month=state.month||"";
      if(current?.date===date && current?.month===month){
        if(push)history.pushState(null,"",state.url.href);
        status.hidden=true;
        if(state.hash==="#dateCalendar"){const cal=target.querySelector("#dateCalendar");if(cal){cal.open=true;cal.scrollIntoView({block:"start"});}}
        return true;
      }
      const report=await loader.report(date);
      let translations={};
      if(locale.lang!=="ja"&&Array.isArray(index.translations?.[date])&&index.translations[date].includes(locale.lang)){
        const sidecar=await fetcher(dataPath("daily/"+date+".i18n.json"),{priority:"low"}).catch(()=>null);
        if(sidecar?.date===date&&sidecar.translations?.[locale.lang]?.items)translations=sidecar.translations[locale.lang].items;
      }
      if(token!==generation)return false;
      // Month browsing is only a sidebar update; preserve the article DOM,
      // expanded details, adoption/read state, and existing enrichment.
      const sidebar=current?.date===date?target.querySelector(".digest-sidebar"):null;
      if(sidebar){
        const currentCount=report.sections.reduce((n,s)=>n+(Array.isArray(s.items)?s.items.length:0),0);
        sidebar.outerHTML=renderDateCalendar(date,index.dates,{root:base.href,month,counts:index.counts||{},currentCount,locale});
      }else{
        target.innerHTML=renderDigest(report,{root:base.href,dates:index.dates,month,counts:index.counts||{},locale,translations});
        bindAdoptions(target,locale);
      }
      if(push)history.pushState(null,"",state.url.href);
      current={date,month,report};
      onReport?.(date);
      status.hidden=true;
      const calendar=target.querySelector("#dateCalendar");
      if(calendar&&matchMedia("(max-width:900px)").matches&&state.hash!=="#dateCalendar")calendar.open=false;
      if(state.hash==="#dateCalendar"){calendar?.scrollIntoView({block:"start"});if(push)calendar?.querySelector("summary")?.focus({preventScroll:true});}
      else if(/^#(?:topic-|genre-|all-digest-topics)/.test(state.hash)){document.getElementById(state.hash.slice(1))?.scrollIntoView({block:"start"});}
      else if(push||historyMove){target.scrollIntoView({block:"start"});if(push){const heading=target.querySelector("h1");heading?.setAttribute("tabindex","-1");heading?.focus({preventScroll:true});}}
      if(needsDigestEnrichment(report))loader.news().then(news=>{if(current?.report===report)enrichDigest(target,report,news.articles||[],base.href,locale);}).catch(()=>{});
      schedulePrefetch(date,token);
      return true;
    }catch{
      if(token!==generation)return false;
      if(!current&&!initialDate)target.innerHTML="<h1>技術ニュース</h1><p>日次レポートを読み込めませんでした。アーカイブまたはすべてのニュースをご覧ください。</p>";
      status.textContent=current?t("読み込みに失敗しました。表示中のレポートは変更していません。"):t("日次レポートを読み込めませんでした。");
      const retry=document.createElement("button");retry.type="button";retry.textContent=t("再試行");retry.addEventListener("click",()=>navigate(state,{push,initial,historyMove}));status.append(" ",retry);status.hidden=false;
      return false;
    }finally{if(token===generation)target.setAttribute("aria-busy","false");}
  }
  target.addEventListener("click",event=>{
    if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    const a=event.target.closest?.("a[href]");
    if(!a||a.download||a.target&&a.target!=="_self")return;
    const state=parseDailyLink(a.href,base.href);
    if(!state||state.lang!==locale.lang)return;
    event.preventDefault();navigate(state,{push:true});
  });
  target.addEventListener("change",event=>{
    if(event.target.id!=="digestDate"||!validDate(event.target.value))return;
    const date=event.target.value,url=new URL(base);
    url.searchParams.set("date",date);if(locale.lang!=="ja")url.searchParams.set("lang",locale.lang);url.hash="dailyDigest";
    // Keep the visible selector consistent with the displayed report until success.
    if(current)event.target.value=current.date;
    navigate({date,month:"",hash:url.hash,url},{push:true});
  });
  window.addEventListener("popstate",()=>{
    if(location.hash==="#allNews") return;
    navigate(targetState(),{historyMove:true});
  });
  const ready=navigate(targetState(),{initial:true});
  return {ready,navigate,loader};
}

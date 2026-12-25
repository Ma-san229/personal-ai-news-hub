import { fetchJson } from "./news-data.mjs";
export const LANGUAGES = ["ja","en","zh-CN"];
export const normalizeLanguage = lang => LANGUAGES.includes(lang)?lang:"ja";
export const JAPANESE = Object.freeze({lang:"ja",messages:{}});
export const message = (locale,key)=> typeof locale?.messages?.[key]==="string"?locale.messages[key]:key;
export async function loadLocale(root="./",lang=normalizeLanguage(new URLSearchParams(location.search).get("lang"))){
  if(lang==="ja")return JAPANESE;
  try{
    const messages=await fetchJson(root+"data/ui-"+lang+".json");
    return {lang,messages};
  }catch{return {lang:"ja",messages:{}};}
}
export function hrefWithLanguage(href,locale){
  if(!locale||locale.lang==="ja"||/[?&]lang=/.test(href))return href;
  const parts=href.split("#");
  return parts[0]+(parts[0].includes("?")?"&":"?")+"lang="+encodeURIComponent(locale.lang)+(parts.length>1?"#"+parts.slice(1).join("#"):"");
}
export function localizeStatic(root,locale){
  const t=key=>message(locale,key);
  // Only translate explicitly selected static UI text, never source articles.
  for(const el of root.querySelectorAll("[data-i18n]"))el.textContent=t(el.dataset.i18n);
  for(const el of root.querySelectorAll("[data-i18n-placeholder]"))el.placeholder=t(el.dataset.i18nPlaceholder);
  for(const el of root.querySelectorAll("[data-i18n-aria]"))el.setAttribute("aria-label",t(el.dataset.i18nAria));
  for(const el of root.querySelectorAll("a[data-local-link]"))el.href=hrefWithLanguage(el.getAttribute("href"),locale);
}
export function setupLocaleUI(locale){
  if(!document.documentElement)return;
  document.documentElement.lang=locale.lang;
  localizeStatic(document,locale);
  const header=document.querySelector(".topbar");
  if(header&&!document.querySelector("#languageSelect")){
    const brand=header.querySelector("a.brand");if(brand&&brand.getAttribute("href"))brand.href=hrefWithLanguage(brand.getAttribute("href"),locale);
    const select=document.createElement("select");select.id="languageSelect";select.setAttribute("aria-label","Language / 言語 / 语言");
    for(const [value,label] of [["ja","日本語"],["en","English"],["zh-CN","简体中文"]])select.add(new Option(label,value));
    select.value=locale.lang;
    select.addEventListener("change",()=>{
      const url=new URL(location.href);
      if(select.value==="ja")url.searchParams.delete("lang");else url.searchParams.set("lang",select.value);
      location.href=url.href;
    });
    header.append(select);
  }
}
const stable=value=>value&&typeof value==="object"?Array.isArray(value)?value.map(stable):Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])])):value;
export function translatedFields(item,translation,locale){
  if(locale?.lang==="ja"||!translation||typeof translation!=="object"||translation.source_url!==item.facts?.[0]?.source_url||translation.source_headline!==item.headline||!translation.source_url)return item;
  const out={...item};
  for(const field of ["headline","sourceExcerpt","summary","why_it_matters"]){
    const value=translation[field];
    const original=field==="headline"?translation.source_headline:translation[field+"_original"];
    if(typeof item[field]==="string"&&item[field].trim()&&original===item[field]&&typeof value==="string"&&value.trim())out[field]=value;
  }
  // Never create a summary or change evidence, sources, URL, status or rank.
  if(item.summary&&item.structuredSummary&&translation.structuredSummary&&JSON.stringify(stable(translation.structuredSummary_original))===JSON.stringify(stable(item.structuredSummary))){
    const structured={...item.structuredSummary};
    for(const field of ["threeLines","technical","comparison","impact","actions","keywords"]){
      const orig=item.structuredSummary[field], translated=translation.structuredSummary[field];
      if(Array.isArray(orig)&&Array.isArray(translated)&&orig.length===translated.length&&translated.every(x=>typeof x?.text==="string"&&x.text.trim())){
        structured[field]=orig.map((entry,i)=>({...entry,text:translated[i].text}));
      }
    }
    out.structuredSummary=structured;
  }
  return out;
}

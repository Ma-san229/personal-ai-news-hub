import { createHash } from "node:crypto";

export const LOCALES = ["en","zh-CN"];
const fields = ["headline","sourceExcerpt","summary","why_it_matters"];
const isRecord = value => value && typeof value === "object" && !Array.isArray(value);
const safeSourceUrl = value => { try { const u=new URL(value); return typeof value==="string" && ["https:","http:"].includes(u.protocol) && !u.username && !u.password; } catch { return false; } };
const safeText = value => typeof value === "string" && value.trim().length>0 && value.length<=1600 &&
  !/[<>\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value);
export function sourceDigest(report) {
  return createHash("sha256").update(JSON.stringify({date:report.date,sections:report.sections})).digest("hex");
}
function sameKeys(value, keys) {
  return isRecord(value) && Object.keys(value).length===keys.length &&
    Object.keys(value).every(k=>keys.includes(k));
}
function validStructured(value, original) {
  if (!isRecord(original) || !sameKeys(value,Object.keys(original))) return false;
  return Object.keys(original).every(k=>Array.isArray(original[k]) && Array.isArray(value[k]) &&
    original[k].length===value[k].length && value[k].every((entry,i)=>
      sameKeys(entry,["text","evidence"]) && safeText(entry.text) &&
      safeText(original[k][i]?.evidence) && entry.evidence===original[k][i].evidence));
}
// Shape validation does not rely on the current report, so even a stale
// sidecar is checked for unexpected fields and unsafe translated text.
export function validateSidecarShape(sidecar) {
  if(!sameKeys(sidecar,["date","sourceDigest","translations"]) ||
      typeof sidecar.date!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(sidecar.date) ||
      typeof sidecar.sourceDigest!=="string" || !/^[a-f0-9]{64}$/.test(sidecar.sourceDigest) ||
      !isRecord(sidecar.translations)) return false;
  const locales=Object.keys(sidecar.translations);
  if(!locales.length || locales.some(locale=>!LOCALES.includes(locale))) return false;
  return locales.every(locale=>{
    const lang=sidecar.translations[locale];
    if(!sameKeys(lang,["items"])||!isRecord(lang.items)||!Object.keys(lang.items).length) return false;
    return Object.entries(lang.items).every(([anchor,row])=>{
      if(!/^topic-\d+-\d+$/.test(anchor)||!isRecord(row)||!safeText(row.headline)||
         !safeSourceUrl(row.source_url)||typeof row.source_headline!=="string") return false;
      return Object.keys(row).every(f=>{
        if(["headline","source_url","source_headline"].includes(f))return true;
        if(fields.includes(f))return safeText(row[f])&&typeof row[f+"_original"]==="string";
        if(f==="structuredSummary"){
          return isRecord(row[f]) && isRecord(row.structuredSummary_original) &&
            validStructured(row[f],row.structuredSummary_original);
        }
        if(f.endsWith("_original"))return [...fields.filter(k=>k!=="headline"),"structuredSummary"].includes(f.slice(0,-9))&&Object.hasOwn(row,f.slice(0,-9));
        return false;
      });
    });
  });
}

// A hash binds an anchor to its specific source report. Stale or malformed
// sidecars must never be advertised after a report is reordered/rebuilt.
export function validateSidecar(report, sidecar) {
  if (!validateSidecarShape(sidecar) || !isRecord(report) || !Array.isArray(report.sections) ||
      !sameKeys(sidecar,["date","sourceDigest","translations"]) || sidecar.date!==report.date ||
      sidecar.sourceDigest!==sourceDigest(report) || !isRecord(sidecar.translations))
    return [];
  const sources = new Map();
  report.sections.forEach((s,i)=>(s.items||[]).forEach((item,j)=>sources.set("topic-"+i+"-"+j,item)));
  const locales=Object.keys(sidecar.translations);
  if (!locales.length || locales.some(locale=>!LOCALES.includes(locale))) return [];
  return LOCALES.filter(locale=>{
    const lang=sidecar.translations[locale];
    if (!sameKeys(lang,["items"]) || !isRecord(lang.items) || !Object.keys(lang.items).length) return false;
    return Object.entries(lang.items).every(([anchor,row])=>{
      const original=sources.get(anchor);
      if (!original || !isRecord(row) || !safeText(row.headline) ||
          typeof original.facts?.[0]?.source_url!=="string" ||
          row.source_url!==original.facts[0].source_url || row.source_headline!==original.headline) return false;
      const provenance=["source_url","source_headline"];
      return Object.keys(row).every(field=>{
        if (provenance.includes(field)) return true;
        if (field==="headline") return true;
        if (fields.includes(field)) return typeof original[field]==="string" &&
          original[field].trim().length>0 && safeText(row[field]) && row[field+"_original"]===original[field];
        if (field==="structuredSummary") return validStructured(row[field],original.structuredSummary) &&
          JSON.stringify(row.structuredSummary_original)===JSON.stringify(original.structuredSummary);
        if (field.endsWith("_original")) {
          const f=field.slice(0,-9);
          return [...fields.filter(x=>x!=="headline"),"structuredSummary"].includes(f) &&
            Object.hasOwn(row,f);
        }
        return false;
      });
    });
  });
}

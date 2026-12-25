import { safeUrl, validDate } from "./daily-view.mjs";
import { classifyGenre, genreLabel } from "./editorial-picks.mjs";

export function reportPeriod(latest, kind) {
  if (!validDate(latest)) throw Error("invalid report date");
  const end = new Date(latest + "T00:00:00Z");
  const start = new Date(end);
  if (kind === "week") start.setUTCDate(start.getUTCDate() - 6);
  else if (kind === "month") {
    end.setUTCDate(1);
    end.setUTCDate(0);
    start.setTime(end.getTime());
    start.setUTCDate(1);
  } else throw Error("invalid period");
  const dates = [];
  for (const day = new Date(start); day <= end; day.setUTCDate(day.getUTCDate() + 1))
    dates.push(day.toISOString().slice(0, 10));
  return dates;
}

export function articleKey(value) {
  const safe = safeUrl(value);
  if (!safe) return null;
  const url = new URL(safe);
  url.hash = "";
  for (const key of [...url.searchParams.keys()])
    if (/^(utm_.*|fbclid|gclid)$/i.test(key)) url.searchParams.delete(key);
  return url.href;
}

// Aggregate actual public daily reports, not inferred trends or AI-generated facts.
export function aggregateReports(dates, reports) {
  const expected = new Set(dates.filter(validDate));
  const read = new Set(), items = new Map();
  for (const report of reports) {
    if (!expected.has(report?.date) || read.has(report.date) || !Array.isArray(report.sections)) continue;
    read.add(report.date);
    for (const section of report.sections) {
      for (const item of Array.isArray(section.items) ? section.items : []) {
        const url = articleKey(item?.facts?.[0]?.source_url);
        if (!url) continue;
        const candidate = {url, date: report.date, title: String(item.headline || "無題"), category: genreLabel(classifyGenre(item)), summary: String(item.summary || ""), host: new URL(url).hostname, summarizedBy: item.summary ? String(report.summarizedBy || "") : ""};
        const old = items.get(url);
        if (!old || (candidate.summary && !old.summary) || (Boolean(candidate.summary) === Boolean(old.summary) && candidate.date > old.date)) items.set(url, candidate);
      }
    }
  }
  const entries = [...items.values()].sort((a,b) => b.date.localeCompare(a.date) || a.url.localeCompare(b.url));
  const countBy = key => {
    const counts = new Map();
    for (const item of entries) counts.set(item[key], (counts.get(item[key]) || 0) + 1);
    return [...counts].map(([name,count]) => ({name,count})).sort((a,b) => b.count-a.count || a.name.localeCompare(b.name));
  };
  return {expectedDays: expected.size, observedDays: read.size, missingDates: [...expected].filter(d => !read.has(d)), entries, sources: countBy("host"), categories: countBy("category")};
}

// Explicit selection is distinct from reading. Only browser-local data; never sent to GitHub.
export function loadAdoptions(storage) {
  try {
    const saved = JSON.parse(storage.getItem("signal-shelf-adoptions-v1") || "[]");
    const map = new Map();
    for (const a of Array.isArray(saved) ? saved : []) {
      const url = articleKey(a?.url);
      if (url && typeof a.title === "string" && Number.isFinite(Date.parse(a.adoptedAt)))
        map.set(url, {url, title: a.title.slice(0,200), adoptedAt: a.adoptedAt});
    }
    return map;
  } catch { return new Map(); }
}
export function toggleAdoption(map, url, title, now = new Date()) {
  const key = articleKey(url);
  if (!key) return false;
  if (map.has(key)) { map.delete(key); return false; }
  map.set(key,{url:key,title:String(title).slice(0,200),adoptedAt:now.toISOString()});
  return true;
}
export function saveAdoptions(storage,map) {
  storage.setItem("signal-shelf-adoptions-v1", JSON.stringify([...map.values()]));
}

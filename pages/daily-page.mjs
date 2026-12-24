import { validDate } from "./daily-view.mjs";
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
      archive.replaceChildren(...dates.map((date) => {
        const link = Object.assign(document.createElement("a"), { href:"../?date=" + date + "#dailyDigest", textContent:date });
        const item = document.createElement("li"); item.append(link); return item;
      }));
      if (!dates.length) archive.textContent = "日次レポートはまだありません。";
    }).catch(() => { archive.textContent = "アーカイブを読み込めませんでした。"; });
}

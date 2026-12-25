import { fetchJson } from "./news-data.mjs";
import { bindAdoptions } from "./adoption-ui.mjs";
import { renderDigest, enrichDigest, safeUrl, validDate } from "./daily-view.mjs";
import { classifyGenre, genreLabel, GENRES, cleanListingExcerpt } from "./editorial-picks.mjs";
import { articleTags, tagCounts, matchesNews, TAGS } from "./article-tags.mjs";
let storedReads;
try { storedReads = new Set(JSON.parse(localStorage.getItem("signal-shelf-read") || "[]")); } catch { storedReads = new Set(); }
let articles = [];
let selectedCategory = "all";
let searchTerm = "";
const PAGE_SIZE = 40;
let displayLimit = PAGE_SIZE;
let loaded = false;
const moreButton = document.querySelector("#moreArticles");
let listStarted = false;
const dailyPanel = document.querySelector('#dailyDigest');
const allPanel = document.querySelector('#allNewsPanel');
const dailyTab = document.querySelector('#dailyTab');
const allTab = document.querySelector('#allTab');
const requestedTag = new URLSearchParams(location.search).get("tag") || "";
let selectedTag = TAGS.includes(requestedTag) ? requestedTag : "";

const articleGrid = document.querySelector("#articleGrid");
const dateFormatter = new Intl.DateTimeFormat("ja-JP", { year:"numeric", month:"short", day:"numeric" });
const formatDate = (value) => value && Number.isFinite(Date.parse(value)) ? dateFormatter.format(new Date(value)) : "公開日不明";
const shortUrl = (url) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");
const escapeHtml = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function persistReads() { localStorage.setItem("signal-shelf-read", JSON.stringify([...storedReads])); }
function render() {
  const visible = articles.filter(article => matchesNews(article, {genre:selectedCategory, tag:selectedTag,query:searchTerm}));
  articleGrid.innerHTML = "";
  document.querySelector("#resultLabel").textContent = loaded ? `${Math.min(visible.length, displayLimit)} / ${visible.length} 件のシグナルを表示` : "記事を読み込み中";
  moreButton.hidden = visible.length <= displayLimit;
  if (!loaded) return;
  if (!visible.length) { articleGrid.innerHTML = '<div class="empty">条件に一致する記事はありません。情報源または検索条件を確認してください。</div>'; return; }
  const template = document.querySelector("#articleTemplate");
  const batch = document.createDocumentFragment();
  visible.slice(0, displayLimit).forEach((article) => {
    const fragment = template.content.cloneNode(true);
    const card = fragment.querySelector(".article-card");
    const read = storedReads.has(article.id);
    card.classList.toggle("is-read", read);
    fragment.querySelector(".category-badge").textContent = genreLabel(article.genreId);
    fragment.querySelector("h2").textContent = article.title;
    const chips = fragment.querySelector(".article-tags");
    if (!article.articleTags.length) chips.textContent = "タグなし";
    for (const tag of article.articleTags) {
      const button = document.createElement("button");
      button.type = "button"; button.className = "article-tag"; button.textContent = "#" + tag;
      button.setAttribute("aria-pressed", String(tag===selectedTag));
      button.addEventListener("click",()=>setTag(tag===selectedTag?"":tag));
      chips.append(button);
    }
    fragment.querySelector(".url").textContent = shortUrl(article.url);
    fragment.querySelector(".published").textContent = formatDate(article.publishedAt);
    fragment.querySelector(".source").textContent = article.sourceName + (article.bookmarks == null ? "" : " · はてブ " + article.bookmarks);
    fragment.querySelector(".category").textContent = cleanListingExcerpt(article.description) || "配信元の抜粋なし";
    const link = fragment.querySelector(".open-link"); const url = safeUrl(article.url); if (url) link.href = url; else link.removeAttribute("href");
    fragment.querySelector(".read-toggle").addEventListener("click", () => { if (storedReads.has(article.id)) storedReads.delete(article.id); else storedReads.add(article.id); persistReads(); card.classList.toggle("is-read", storedReads.has(article.id)); });
    batch.append(fragment);
  });
  articleGrid.append(batch);
}

function count(category) { return category === "all" ? articles.length : articles.filter((article) => article.genreId === category).length; }
function renderFeedSummary(feeds) {
  const target = document.querySelector("#feedSummary");
  const active = feeds.filter((feed) => feed.enabled);
  const stopped = feeds.length - active.length;
  const tags = feeds.map((feed) => `<span class="feed-tag ${feed.enabled ? "" : "offline"}">${feed.enabled ? "●" : "○"} ${escapeHtml(feed.name)}${escapeHtml(" / " + (feed.lastStatus || "未取得"))}</span>`).join("");
  target.innerHTML = `<details><summary>情報源 ${active.length} 件が有効${stopped ? `（停止中・確認待ち ${stopped} 件）` : ""}</summary><div>${tags}</div></details>`;
}
function renderDailyLink(index) {
  const link = document.querySelector("#dailyLink");
  if (!link || !index?.latest || !/^\d{4}-\d{2}-\d{2}$/.test(index.latest)) return;
  link.href = `./daily/${index.latest}.html`;
  link.textContent = `最新の日次レポート（${index.latest}）を開く ↗`;
  link.hidden = false;
}

async function load() {
  try {
    const [news, picks] = await Promise.all([
      fetchJson("./data/news.json"),
      fetchJson("./data/okumura-2026-10-08.json").catch(()=>({articles:[]})),
    ]);
    const base = Array.isArray(news.articles) ? news.articles : [];
    const extra = Array.isArray(picks.articles) ? picks.articles : [];
    const seen = new Set();
    articles = [...extra, ...base].filter((article) => { if (seen.has(article.url)) return false; seen.add(article.url); return true; }).map(article => ({...article, genreId: classifyGenre(article), articleTags: articleTags(article)}));
    document.querySelector("#articleCount").textContent = articles.length;
    document.querySelector("#lastUpdated").textContent = news.updatedAt ? `DATA FEED / ${new Intl.DateTimeFormat("ja-JP", { month:"2-digit", day:"2-digit", hour:"2-digit", minute:"2-digit" }).format(new Date(news.updatedAt))}` : "DATA FEED / WAITING";
    for (const option of document.querySelector("#genreFilter").options) option.textContent = `${option.value === "all" ? "すべて" : genreLabel(option.value)}（${count(option.value)}件）`;
    for (const [tag,total] of tagCounts(articles)) tagFilter.add(new Option("#" + tag + "（" + total + "件）", tag));
    if (selectedTag && !Array.from(tagFilter.options).some(option=>option.value===selectedTag)) tagFilter.add(new Option("#" + selectedTag + "（0件）",selectedTag));
    tagFilter.value = selectedTag;
    loaded = true;
    render();
  } catch (error) { articleGrid.innerHTML = '<div class="empty">ニュースデータを読み込めませんでした。次回の収集後に再試行してください。</div>'; console.error(error); }
}
const tagFilter = document.querySelector("#tagFilter");
function setTag(tag) {
  selectedTag = tag; tagFilter.value = tag; displayLimit = PAGE_SIZE; render();
  document.querySelector("#tagFilter").focus();
}
tagFilter.addEventListener("change",()=>setTag(tagFilter.value));
document.querySelector("#clearFilters").addEventListener("click",()=>{
  selectedCategory="all"; genreFilter.value="all"; searchTerm="";
  document.querySelector("#searchInput").value="";
  setTag("");
});
const genreFilter = document.querySelector("#genreFilter");
for (const [id,label] of GENRES) genreFilter.add(new Option(label,id));
genreFilter.addEventListener("change", () => { selectedCategory = genreFilter.value; displayLimit = PAGE_SIZE; render(); });
document.querySelector("#searchInput").addEventListener("input", (event) => { searchTerm = event.target.value.trim(); displayLimit = PAGE_SIZE; render(); });
document.querySelector("#clearRead").addEventListener("click", () => { storedReads.clear(); persistReads(); render(); });
async function loadDigest() {
  const target = document.querySelector("#dailyDigest");
  try {
    const index = await fetchJson("./data/daily-index.json");
    renderDailyLink(index);
    if (!validDate(index.latest)) throw Error("no report");
    const dates = (index.dates || []).filter(validDate);
    const requested = new URLSearchParams(location.search).get("date");
    const date = validDate(requested) && dates.includes(requested) ? requested : index.latest;
    const report = await fetchJson("./daily/" + date + ".json");
    if (report.date !== date) throw Error("mismatched report");
    target.innerHTML = renderDigest(report, { dates, month:new URLSearchParams(location.search).get("month")||"", counts:index.counts||{} });
    bindAdoptions(target);
    if (report.sections.some(s=>s.items?.some(it=>!it.summary && !it.sourceExcerpt || !articleTags(it).length))) {
      fetchJson("./data/news.json").then(news=>enrichDigest(target, report, news.articles||[])).catch(()=>{});
    }
    const calendar=target.querySelector("#dateCalendar");
    if(calendar && matchMedia("(max-width:900px)").matches && location.hash!=="#dateCalendar") calendar.open=false;
    if(location.hash==="#dateCalendar") calendar?.scrollIntoView({block:"start"});
    target.querySelector("#digestDate")?.addEventListener("change", (event) => {
      if (validDate(event.target.value) && dates.includes(event.target.value)) location.href = "?date=" + event.target.value + "#dailyDigest";
    });
  } catch {
    target.innerHTML = '<h1>今日の技術ニュース</h1><p>日次レポートを読み込めませんでした。<a href="./daily/">アーカイブ</a>または「すべてのニュース」タブをご覧ください。</p>';
  } finally { target.setAttribute("aria-busy", "false"); }
}
moreButton.addEventListener("click", () => { displayLimit += PAGE_SIZE; render(); if (moreButton.hidden) articleGrid.lastElementChild?.querySelector(".open-link")?.focus(); });
function showTab(all) {
  dailyPanel.hidden = all;
  allPanel.hidden = !all;
  dailyTab.setAttribute("aria-pressed",String(!all));
  allTab.setAttribute("aria-pressed",String(all));
  if(all && !listStarted) {
    listStarted=true;
    load();
    fetchJson("./data/feeds.json").then(feeds=>renderFeedSummary(feeds.feeds||[])).catch(()=>{});
  }
}
function tabFromLocation() { showTab(location.hash === "#allNews" || (!location.hash && !!selectedTag)); }
function changeTab(all) {
  history.pushState(null,"",all?"#allNews":"#dailyDigest");
  showTab(all);
}
dailyTab.addEventListener("click",()=>changeTab(false));
allTab.addEventListener("click",()=>changeTab(true));
window.addEventListener("popstate",tabFromLocation);
window.addEventListener("hashchange",tabFromLocation);
tabFromLocation();
loadDigest();

import { loadLocale, setupLocaleUI, localizeStatic, message, hrefWithLanguage } from "./locale.mjs";
import { fetchJson } from "./news-data.mjs";
import { installDailyNavigation } from "./daily-navigation.mjs";
import { safeUrl } from "./daily-view.mjs";
import { classifyGenre, genreLabel, GENRES, cleanListingExcerpt } from "./editorial-picks.mjs";
import { articleTags, tagCounts, matchesNews, TAGS } from "./article-tags.mjs";
const locale=await loadLocale("./");
setupLocaleUI(locale);
const t=key=>message(locale,key);
let storedReads;
try { storedReads = new Set(JSON.parse(localStorage.getItem("signal-shelf-read") || "[]")); } catch { storedReads = new Set(); }
let articles = [];
let selectedCategory = "all";
let searchTerm = "";
const PAGE_SIZE = 40;
let displayLimit = PAGE_SIZE;
let loaded = false;
let displayedReportDate="", feedStatus="DATA FEED / LOADING";
function refreshHeader(){document.querySelector("#lastUpdated").textContent = allPanel.hidden ? (displayedReportDate ? "DAILY / "+displayedReportDate : "DAILY / LOADING") : feedStatus;}
const moreButton = document.querySelector("#moreArticles");
let listStarted = false;
const dailyPanel = document.querySelector('#dailyDigest');
const allPanel = document.querySelector('#allNewsPanel');
const dailyTab = document.querySelector('#dailyTab');
const allTab = document.querySelector('#allTab');
const requestedTag = new URLSearchParams(location.search).get("tag") || "";
let selectedTag = TAGS.includes(requestedTag) ? requestedTag : "";

const articleGrid = document.querySelector("#articleGrid");
const dateFormatter = new Intl.DateTimeFormat(locale.lang, { year:"numeric", month:"short", day:"numeric" });
const formatDate = (value) => value && Number.isFinite(Date.parse(value)) ? dateFormatter.format(new Date(value)) : t("公開日不明");
const shortUrl = (url) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");
const escapeHtml = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function persistReads() { localStorage.setItem("signal-shelf-read", JSON.stringify([...storedReads])); }
function render() {
  const visible = articles.filter(article => matchesNews(article, {genre:selectedCategory, tag:selectedTag,query:searchTerm}));
  articleGrid.innerHTML = "";
  document.querySelector("#resultLabel").textContent = loaded ? `${Math.min(visible.length, displayLimit)} / ${visible.length}${t("件のシグナルを表示")}` : t("記事を読み込み中");
  moreButton.hidden = visible.length <= displayLimit;
  if (!loaded) return;
  if (!visible.length) { articleGrid.innerHTML = '<div class="empty">'+escapeHtml(t("条件に一致する記事はありません。情報源または検索条件を確認してください。"))+'</div>'; return; }
  const template = document.querySelector("#articleTemplate");
  const batch = document.createDocumentFragment();
  visible.slice(0, displayLimit).forEach((article) => {
    const fragment = template.content.cloneNode(true);
    if(locale.lang!=="ja")localizeStatic(fragment,locale);
    const card = fragment.querySelector(".article-card");
    const read = storedReads.has(article.id);
    card.classList.toggle("is-read", read);
    fragment.querySelector(".category-badge").textContent = t(genreLabel(article.genreId));
    fragment.querySelector("h2").textContent = article.title;
    if(locale.lang!=="ja"){const notice=document.createElement("small");notice.className="muted";notice.textContent=t("未翻訳・原文表示");fragment.querySelector(".article-tags").append(notice);}
    const chips = fragment.querySelector(".article-tags");
    if (!article.articleTags.length) chips.textContent = t("タグなし");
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
    fragment.querySelector(".open-link").textContent=t("元記事を開く")+" ↗";
    fragment.querySelector(".category").textContent = cleanListingExcerpt(article.description) || t("配信元の抜粋なし");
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
  link.href = hrefWithLanguage(`./daily/${index.latest}.html`,locale);
  link.textContent = t("最新の日次レポートを開く ↗")+" ("+index.latest+")";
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
    feedStatus = news.updatedAt ? `DATA FEED / ${new Intl.DateTimeFormat(locale.lang, { month:"2-digit", day:"2-digit", hour:"2-digit", minute:"2-digit" }).format(new Date(news.updatedAt))}` : "DATA FEED / WAITING";
    refreshHeader();
    for (const option of document.querySelector("#genreFilter").options) option.textContent = `${option.value === "all" ? t("すべて") : t(genreLabel(option.value))}（${count(option.value)}${t("件")}）`;
    for (const [tag,total] of tagCounts(articles)) tagFilter.add(new Option("#" + tag + "（" + total + "件）", tag));
    if (selectedTag && !Array.from(tagFilter.options).some(option=>option.value===selectedTag)) tagFilter.add(new Option("#" + selectedTag + "（0件）",selectedTag));
    tagFilter.value = selectedTag;
    loaded = true;
    render();
  } catch (error) { listStarted = false; articleGrid.innerHTML = '<div class="empty">'+escapeHtml(t("ニュースデータを読み込めませんでした。次回の収集後に再試行してください。"))+'</div>'; console.error(error); }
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
for (const [id,label] of GENRES) genreFilter.add(new Option(t(label),id));
genreFilter.addEventListener("change", () => { selectedCategory = genreFilter.value; displayLimit = PAGE_SIZE; render(); });
document.querySelector("#searchInput").addEventListener("input", (event) => { searchTerm = event.target.value.trim(); displayLimit = PAGE_SIZE; render(); });
document.querySelector("#clearRead").addEventListener("click", () => { storedReads.clear(); persistReads(); render(); });
moreButton.addEventListener("click", () => { displayLimit += PAGE_SIZE; render(); if (moreButton.hidden) articleGrid.lastElementChild?.querySelector(".open-link")?.focus(); });
function showTab(all) {
  dailyPanel.hidden = all;
  allPanel.hidden = !all;
  refreshHeader();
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
installDailyNavigation({target:dailyPanel,onIndex:renderDailyLink,onReport:date=>{displayedReportDate=date;refreshHeader();},locale});

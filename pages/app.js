import { bindAdoptions } from "./adoption-ui.mjs";
import { renderDigest, safeUrl, validDate } from "./daily-view.mjs";
const categoryLabels = { ai_seitaishi: "AI整体師向け", engineer: "エンジニア向け" };
let storedReads;
try { storedReads = new Set(JSON.parse(localStorage.getItem("signal-shelf-read") || "[]")); } catch { storedReads = new Set(); }
let articles = [];
let selectedCategory = "all";
let searchTerm = "";

const articleGrid = document.querySelector("#articleGrid");
const formatDate = (value) => value ? new Intl.DateTimeFormat("ja-JP", { year:"numeric", month:"short", day:"numeric" }).format(new Date(value)) : "公開日不明";
const shortUrl = (url) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");
const escapeHtml = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function persistReads() { localStorage.setItem("signal-shelf-read", JSON.stringify([...storedReads])); }
function render() {
  const query = searchTerm.toLocaleLowerCase("ja-JP");
  const visible = articles.filter((article) => (selectedCategory === "all" || article.category === selectedCategory) && [article.title, article.sourceName, article.url, article.description || ""].join(" ").toLocaleLowerCase("ja-JP").includes(query));
  articleGrid.innerHTML = "";
  document.querySelector("#resultLabel").textContent = `${visible.length} 件のシグナルを表示`;
  if (!visible.length) { articleGrid.innerHTML = '<div class="empty">条件に一致する記事はありません。情報源または検索条件を確認してください。</div>'; return; }
  const template = document.querySelector("#articleTemplate");
  visible.forEach((article) => {
    const fragment = template.content.cloneNode(true);
    const card = fragment.querySelector(".article-card");
    const read = storedReads.has(article.id);
    card.classList.toggle("is-read", read);
    fragment.querySelector(".category-badge").textContent = categoryLabels[article.category] || article.category;
    fragment.querySelector("h2").textContent = article.title;
    fragment.querySelector(".url").textContent = shortUrl(article.url);
    fragment.querySelector(".published").textContent = formatDate(article.publishedAt);
    fragment.querySelector(".source").textContent = article.sourceName + (article.bookmarks == null ? "" : " · はてブ " + article.bookmarks);
    fragment.querySelector(".category").textContent = article.description || categoryLabels[article.category] || article.category;
    const link = fragment.querySelector(".open-link"); const url = safeUrl(article.url); if (url) link.href = url; else link.removeAttribute("href");
    fragment.querySelector(".read-toggle").addEventListener("click", () => { if (storedReads.has(article.id)) storedReads.delete(article.id); else storedReads.add(article.id); persistReads(); render(); });
    articleGrid.append(fragment);
  });
}

function count(category) { return category === "all" ? articles.length : articles.filter((article) => article.category === category).length; }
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
    const [newsResponse, feedsResponse, picksResponse, dailyIndex] = await Promise.all([
      fetch("./data/news.json", { cache:"no-store" }),
      fetch("./data/feeds.json", { cache:"no-store" }),
      fetch("./data/okumura-2026-10-08.json", { cache:"no-store" }),
      fetch("./data/daily-index.json", { cache:"no-store" }).then((response) => response.ok ? response.json() : null).catch(() => null)
    ]);
    const news = await newsResponse.json();
    const feeds = await feedsResponse.json();
    const picks = picksResponse.ok ? await picksResponse.json() : { articles: [] };
    const base = Array.isArray(news.articles) ? news.articles : [];
    const extra = Array.isArray(picks.articles) ? picks.articles : [];
    const seen = new Set();
    articles = [...extra, ...base].filter((article) => { if (seen.has(article.url)) return false; seen.add(article.url); return true; });
    document.querySelector("#articleCount").textContent = articles.length;
    document.querySelector("#lastUpdated").textContent = news.updatedAt ? `DATA FEED / ${new Intl.DateTimeFormat("ja-JP", { month:"2-digit", day:"2-digit", hour:"2-digit", minute:"2-digit" }).format(new Date(news.updatedAt))}` : "DATA FEED / WAITING";
    document.querySelector("#countAll").textContent = count("all"); document.querySelector("#countAi").textContent = count("ai_seitaishi"); document.querySelector("#countEngineer").textContent = count("engineer");
    renderFeedSummary(feeds.feeds || []); renderDailyLink(dailyIndex); render();
  } catch (error) { articleGrid.innerHTML = '<div class="empty">ニュースデータを読み込めませんでした。次回の収集後に再試行してください。</div>'; console.error(error); }
}
document.querySelectorAll(".tab").forEach((button) => button.addEventListener("click", () => { selectedCategory = button.dataset.category; document.querySelectorAll(".tab").forEach((tab) => tab.classList.toggle("active", tab === button)); render(); }));
document.querySelector("#searchInput").addEventListener("input", (event) => { searchTerm = event.target.value.trim(); render(); });
document.querySelector("#clearRead").addEventListener("click", () => { storedReads.clear(); persistReads(); render(); });
async function loadDigest() {
  const target = document.querySelector("#dailyDigest");
  try {
    const index = await fetch("./data/daily-index.json", { cache: "no-store" }).then((r) => { if (!r.ok) throw Error("index"); return r.json(); });
    if (!validDate(index.latest)) throw Error("no report");
    const dates = (index.dates || []).filter(validDate);
    const requested = new URLSearchParams(location.search).get("date");
    const date = validDate(requested) && dates.includes(requested) ? requested : index.latest;
    const report = await fetch("./daily/" + date + ".json", { cache: "no-store" }).then((r) => { if (!r.ok) throw Error("report"); return r.json(); });
    if (report.date !== date) throw Error("mismatched report");
    const rawNews = await fetch("./data/news.json", {cache:"no-store"}).then((r) => r.ok ? r.json() : null).catch(() => null);
    target.innerHTML = renderDigest(report, { articles: rawNews?.articles || [], dates });
    bindAdoptions(target);
    target.querySelector("#digestDate")?.addEventListener("change", (event) => {
      if (validDate(event.target.value) && dates.includes(event.target.value)) location.href = "?date=" + event.target.value + "#dailyDigest";
    });
  } catch {
    target.innerHTML = '<h1>今日の技術ニュース</h1><p>日次レポートを読み込めませんでした。<a href="./daily/">アーカイブ</a>または以下のニュース一覧をご覧ください。</p>';
  } finally { target.setAttribute("aria-busy", "false"); }
}
loadDigest();
load();

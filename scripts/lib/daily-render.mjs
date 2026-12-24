import { escapeHtml, renderDigest } from "../../pages/daily-view.mjs";

export { escapeHtml };

export function renderHtml(report) {
  return `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(report.title)}</title>
    <link rel="stylesheet" href="../styles.css" />
  </head>
  <body>
    <header class="topbar"><a class="brand" href="../"><span>Signal Shelf</span></a><p class="status">DAILY / ${escapeHtml(report.date)}</p></header>
    <main>
      <section id="dailyDigest" class="daily-digest">${renderDigest(report, {root: "../"})}</section>
      <p><a href="../?date=${escapeHtml(report.date)}#dailyDigest">この日のレポートとアーカイブを開く</a></p>
    </main>
    <script type="module" src="../daily-page.mjs"></script>
  </body>
</html>
`;
}

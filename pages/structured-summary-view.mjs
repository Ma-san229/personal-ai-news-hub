// Render only known structured fields and escape every AI-provided string.
import {message,JAPANESE} from "./locale.mjs";
export function renderStructuredSummary(summary, escapeHtml,locale=JAPANESE) {
  const t=key=>message(locale,key);
  if (!summary || !Array.isArray(summary.threeLines) || summary.threeLines.length !== 3 ||
      summary.threeLines.some(e => typeof e?.text !== "string" || !e.text.trim())) return "";
  const section = (key, label, empty, prefix = "", checklist = false) => {
    const entries = Array.isArray(summary[key]) ? summary[key].filter(e => typeof e?.text === "string" && e.text.trim()) : [];
    return '<section class="digest-structured-section"><h4>' + escapeHtml(t(label)) + '</h4>' +
      (entries.length ? '<ul>' + entries.map(e => '<li>' + (checklist ? '☐ ' : '') +
        escapeHtml(t(prefix) + e.text) + (typeof e.evidence === "string" && e.evidence.trim() ?
        '<details><summary>' + escapeHtml(t("根拠の抜粋")) + '</summary><p>' + escapeHtml(e.evidence) + '</p></details>' : '') + '</li>').join("") + '</ul>' :
        '<p class="muted">' + escapeHtml(t(empty)) + '</p>') + '</section>';
  };
  return '<div class="digest-structured"><p class="muted">'+escapeHtml(t("AI要約（原文要確認）"))+'</p>' +
    section("threeLines", "3行まとめ", "根拠不足") +
    section("technical", "重要ポイント（技術）", "技術的な詳細は抜粋から未確認") +
    section("comparison", "既存技術との違い", "比較に必要な記述は抜粋から未確認") +
    section("impact", "実務への影響（何が変わるか）", "実務への影響は未確認", "仮説：") +
    section("actions", "次アクション（試す／読む／実装）", "原文を読み、適用条件を確認する", "提案：", true) +
    section("keywords", "関連キーワード", "根拠のある関連キーワードなし") + '</div>';
}

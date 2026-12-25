import test from "node:test";
import assert from "node:assert/strict";
import { validateRow } from "../scripts/lib/structured-summary.mjs";
import { renderStructuredSummary } from "../pages/structured-summary-view.mjs";
import { escapeHtml } from "../pages/daily-view.mjs";
const source = {title:"新しいAPI", excerpt:"API接続機能を公開した。既存機能との比較は記載されていない。動作確認手順が必要である。"};
const entry = (text, evidence) => ({text,evidence});
const row = () => ({
  headline:"API接続機能",summary:"API接続機能の公開について記載がある。既存機能との比較は記載されていないため、原文の動作確認手順を確認する必要がある。",
  fact:"API接続機能の公開",implication:"動作確認が必要になる可能性",why:"APIの接続方式を確認",
  threeLines:[entry("接続機能を公開","API接続機能を公開した。"),entry("旧機能との比較は未確認","既存機能との比較は記載されていない。"),entry("動作確認手順を検討する","動作確認手順が必要である。")],
  technical:[],comparison:[],impact:[],actions:[],keywords:[entry("API","API接続機能を公開した。")],
});
test("structured validator does not accept invented numbers, keywords, evidence or markup", () => {
  assert.ok(validateRow(row(),source).value);
  for(const [field, value,code] of [
    ["impact",[entry("999倍高速","API接続機能を公開した。")],"UNSUPPORTED_NUMBER"],
    ["keywords",[entry("架空の製品名","API接続機能を公開した。")],"EVIDENCE_MISMATCH"],
    ["comparison",[entry("新旧比較","存在しない根拠テキスト")],"EVIDENCE_MISMATCH"],
    ["technical",[entry("<script>alert(x)</script>","API接続機能を公開した。")],"EVIDENCE_MISMATCH"],
  ]) assert.equal(validateRow({...row(),[field]:value},source).code, code);
});
test("structured renderer shows unknown comparison and escapes all strings", () => {
  assert.equal(renderStructuredSummary({},escapeHtml),"");
  const summary=validateRow(row(),source).value;
  summary.threeLines[0]={text:"<script>danger</script>",evidence:"<b>danger</b>"};
  const html=renderStructuredSummary(summary,escapeHtml);
  assert.match(html,/比較に必要な記述は抜粋から未確認/);
  assert.match(html,/&lt;script&gt;danger/);
  assert.match(html,/&lt;b&gt;danger/);
  assert.doesNotMatch(html,/<script>|<b>danger/);
});

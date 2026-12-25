import test from "node:test";
import assert from "node:assert/strict";
import { articleTags, tagCounts, matchesNews } from "../pages/article-tags.mjs";
import { renderDigest } from "../pages/daily-view.mjs";

test("article-specific multi-tags, aliases and normalized text",()=>{
  assert.deepEqual(articleTags({title:"Ｃｌａｕｄｅ ＣｏｄｅでMCPとAgent Skillsを活用する"}),["Claude Code","MCP","Agent Skills"]);
  assert.deepEqual(articleTags({title:"TLA+・モデル検査・形式手法"}),["形式検証"]);
  assert.deepEqual(articleTags({title:"TLA-tsの紹介"}),["形式検証"]);
  assert.deepEqual(articleTags({title:"量子アニーリング入門"}),["量子計算"]);
  assert.deepEqual(articleTags({title:"モンハンNowの交流会"}),["ゲーム","イベント"]);
  assert.deepEqual(articleTags({title:"PostgresとSQLiteをPythonから操作"}),["PostgreSQL","SQLite","Python"]);
  assert.equal(articleTags({title:"ChatGPTとClaude Code・Gemini・MCP・Codex・GitHub"}).length,5);
});
test("source metadata is explicit, generic names and false substrings not tags",()=>{
  assert.deepEqual(articleTags({title:"今日のAIニュース",sourceName:"OpenAI News",category:"ai_seitaishi"}),[]);
  assert.deepEqual(articleTags({title:"rabbit Magic MCPToolkit GitHubish javascriptish"}),[]);
  assert.deepEqual(articleTags({title:"記事",sourceName:"Qiita（タグ: LLM）"}),["LLM"]);
  assert.deepEqual(articleTags({headline:"旧レポート",facts:[{text:"Zenn（トピック: LLM） で確認"}]}),["LLM"]);
  assert.deepEqual(articleTags({title:"記事",tags:["RAG","MCP"],topic:"ゲーム"}),["MCP","RAG","ゲーム"]);
});
test("bounded clean source excerpt supports concrete tech but not generic labels",()=>{
  assert.deepEqual(articleTags({title:"開発日記",description:"Claude CodeとTypeScriptで実装しました。AIや設計の話。"}),["Claude Code","TypeScript"]);
  assert.deepEqual(articleTags({title:"導入記録",description:"<script>Claude Code</script><img src='MCP'>本文"}),[]);
  assert.deepEqual(articleTags({title:"記事",description:"あ".repeat(245)+"Cloudflare"}),[]);
  assert.deepEqual(articleTags({headline:"古い記事"},{title:"古い記事",description:"Dockerの導入記録"}),["Docker"]);
  assert.deepEqual(articleTags(null),[]);
});
test("tag counts and conjunctive genre/tag/search filters",()=>{
  const articles=[{title:"テスト",genreId:"development",articleTags:["MCP","Claude Code","MCP"]},{title:"別",genreId:"cloud",articleTags:["MCP"]},{title:"別記事",genreId:"development",articleTags:[]}];
  assert.deepEqual(tagCounts(articles),[["MCP",2],["Claude Code",1]]);
  assert.equal(articles.filter(a=>matchesNews(a,{genre:"development",tag:"MCP",query:"Ｃｌａｕｄｅ"})).length,1);
  assert.equal(articles.filter(a=>matchesNews(a,{genre:"development",tag:"MCP",query:"別"})).length,0);
  assert.equal(articles.filter(a=>matchesNews(a,{})).length,3);
});
test("old daily report shows article tags with navigation, pick and related and safe links",()=>{
  const facts=slug=>[{source_url:"https://example.com/"+slug,source_date:"2026-12-24",text:"Source"}];
  const desc="形式検証の再現条件を確認し、手元の環境に必要な具体的な準備を記述します。実装手順を調べて比較し、テスト結果の誤差や不確実性を記録して説明します。";
  const report={date:"2026-12-25",sections:[{id:"ai_seitaishi",items:[
    {headline:"TLA+ 形式検証の実装",rankScore:100,sourceExcerpt:desc,facts:facts("one")},
    {headline:"Quint 形式検証の比較",rankScore:75,sourceExcerpt:desc,facts:facts("two")},
    {headline:"<img src=x onerror=alert(1)>未分類",facts:[]}
  ]}]};
  const html=renderDigest(report,{root:"../"});
  assert.equal((html.match(/aria-label="記事のタグ"/g)||[]).length,5);
  assert.match(html,/\.\.\/\?tag=%E5%BD%A2%E5%BC%8F%E6%A4%9C%E8%A8%BC#allNews/);
  assert.match(html,/#形式検証/); assert.match(html,/タグなし/);
  assert.doesNotMatch(html,/<img|AI整体師/);
  assert.match(html,/id="topic-0-2"/);
});

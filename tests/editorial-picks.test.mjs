import test from "node:test";
import assert from "node:assert/strict";
import { editorialProfile, selectPickups, classifyGenre, cleanListingExcerpt, GENRES } from "../pages/editorial-picks.mjs";
import { renderDigest } from "../pages/daily-view.mjs";
const date = "2026-12-25";
const sample = (headline, slug, extra = {}) => ({
  headline, rankScore:75, sourceExcerpt:"検証手順を確認するため、再現に必要な条件と利用方法の説明を詳しく記載しています。具体的なコードと制約を比較します。手元の小さな例を使って検証時の留意事項を説明します。",
  facts:[{source_url:"https://example.com/"+slug,source_date:"2026-12-24",text:"source"}],
  ...extra
});
test("selection: practical narrow themes beat generic popularity; games remain in all articles",()=>{
  const items=[sample("形式検証ツールの比較","a"),sample("AIの話題","b",{rankScore:100,rankReasons:["AI","公式"]}),sample("ゲーム新作AI公開","c",{rankReasons:["AI","ゲーム"]}),sample("LLM推論の実装","d")];
  const picks=selectPickups(items,date);
  assert.deepEqual(picks.map(x=>x.item.headline),["形式検証ツールの比較","LLM推論の実装"]);
  assert.ok(picks.every(x=>x.eligible&&x.score<=100));
  assert.equal(selectPickups(items,date,0).length,0);
});
test("deduplication, concrete primary theme grouping, no generic tag overlap, no duplicate links",()=>{
 const a=sample("Quintで形式検証を比較","spec",{rankScore:90});
 const dup=sample("Quintで形式検証を比較","spec?utm_source=a");
 const rel=sample("TLA+で仕様検証する実装","related");
 const relatedDup=sample("TLA+で仕様検証する実装","other",{rankScore:1});
 const unrelated=sample("MCPの導入ガイド","mcp",{rankReasons:["AI","OSS"]});
 const generic=sample("AIで仕事をする","generic",{rankReasons:["AI","OSS"]});
 const picks=selectPickups([a,dup,rel,relatedDup,unrelated,generic],date);
 const spec=picks.find(x=>x.topics[0]==="仕様・形式検証");
 assert.equal(spec.related.length,1);
 assert.equal(spec.related[0].url,"https://example.com/related");
 assert.equal(picks.some(x=>x.related.some(r=>r.url.endsWith("generic"))),false);
 assert.equal(picks.filter(x=>x.url.includes("spec")).length,1);
});
test("old or missing fields do not force picks; escaping and original list retained",()=>{
 const bad={headline:"形式検証<script>alert(1)</script> 比較",summary:"abc",facts:[{source_url:"javascript:alert(1)"}]};
 const good=sample("MCPの実装ガイド","mcp",{sourceExcerpt:"説明文中の <img src=x onerror=alert(1)> を無害化しながらソースの内容を読み取って検証する方法。再現可能な検証のため必要な手順を記載しています。環境の違いによる注意事項と比較結果も確認します。"});
 const old={headline:"旧記事",facts:[]};
 assert.equal(editorialProfile(bad,date).eligible,false);
 const html=renderDigest({date,sections:[{label:"ニュース",items:[good,bad,old]}]});
 assert.match(html,/今日のピックアップ/);
 assert.match(html,/選定理由/);
 assert.match(html,/配信元抜粋（AI要約ではありません）/);
 assert.match(html,/旧記事/);
 assert.doesNotMatch(html,/<script>|<img src=x|javascript:/);
 assert.match(renderDigest({date,sections:[]}),/選定基準を満たす記事がありません/);
});

test("genre classification uses content not old category IDs; legacy anchors and all articles retained",()=>{
  assert.equal(classifyGenre({headline:"クライアントのOAuth認証",category:"ai_seitaishi"}),"security");
  assert.equal(classifyGenre({headline:"AIの話題",category:"engineer"}),"other");
  assert.equal(classifyGenre({title:"Terraformのクラウド運用"}),"cloud");
  const html=renderDigest({date,sections:[{id:"ai_seitaishi",label:"AI整体師向け",items:[sample("OAuth認証の実装","a")]},{id:"engineer",label:"エンジニア向け",items:[sample("一般的な記事","b")]}]});
  assert.doesNotMatch(html,/AI整体師/); assert.match(html,/セキュリティ（1件）/); assert.match(html,/その他・未分類（1件）/);assert.match(html,/id="topic-0-0"/);assert.match(html,/id="topic-1-0"/);
});

test("expanded genres classify clear titles and narrow metadata; uncertain stays other",()=>{
  const cases=[
   [{title:"OpenAI APIレート制限を3段階へ"},"bigtech"],
   [{title:"EmbeddingGemma 2"},"data"],
   [{title:"PyCaretとMLflowで機械学習の実験を記録する"},"data"],
   [{title:"PostgreSQLでスロークエリを発見する"},"data"],
   [{title:"AirbyteによるETL環境構築"},"data"],
   [{title:"CSSアニメーション技法"},"development"],
   [{title:"Highlights from Git 2.98"},"tools"],
   [{title:"GitHub公式の発表"},"tools"],
   [{title:"みんなで遊ぶ新作",topic:"ゲーム",description:"AI技術についても記載"},"gaming"],
   [{title:"不正アクセスで情報漏えい",topic:"ゲーム"},"security"],
   [{title:"モバイルバッテリーのセール",topic:"端末"},"hardware"],
   [{title:"収納ラックのセール",topic:"ビジネス"},"retail"],
   [{title:"新卒エンジニアの研修"},"business"],
   [{headline:"Title without product names",facts:[{text:"OpenAI News で確認"}]},"bigtech"],
   [{title:"AIの話題",category:"engineer",sourceName:"はてなブックマーク",topic:"技術",description:"今話題のAIについて説明します。"},"other"],
   [{title:"何かを試す",sourceName:"Tech Blog",description:"機械学習のモデルを実験する。"},"data"],
   [{title:"何かを試す",sourceName:"Tech Blog",description:"機械学習"},"other"],
   [{title:"今日の出来事",sourceName:"Tech Blog",description:"あ".repeat(650)+"機械学習のモデルを実験する。"},"other"],
   [{title:"一般記事",topic:"端末",description:"データベースを学習する"},"other"]
  ];
  for(const [item,expected] of cases) assert.equal(classifyGenre(item),expected,item.title||item.headline);
  assert.equal(new Set(GENRES.map(([id])=>id)).size,GENRES.length);
});
test("all-news excerpt removes markup/scripts and decodes entities safely, with length limit",()=>{
  assert.equal(cleanListingExcerpt('<p><img src="foo" onerror="alert(1)"> Hello &amp; &#x65E5;&#26412;</p><script>hidden()</script><style>also hidden</style>'),"Hello & 日本");
  assert.equal(cleanListingExcerpt('&lt;script&gt;bad()&lt;/script&gt;&lt;img src=x&gt;本文'),"本文");
  assert.equal(cleanListingExcerpt("&#9999999; &#xD800;"),"");
  assert.equal(cleanListingExcerpt("abc<script>hidden"),"abc");
  assert.equal(cleanListingExcerpt("あ".repeat(300)).length,241);
  assert.equal(Array.from(cleanListingExcerpt("😀".repeat(300))).length,241);
  assert.equal(cleanListingExcerpt(null),"");
});

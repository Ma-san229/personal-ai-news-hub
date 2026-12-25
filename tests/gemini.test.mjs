import test from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
test("Gemini structured response and honest error/fallback through actual report scripts", async (t) => {
  const dir = await mkdtemp(".gemini-test-");
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp("scripts", dir + "/scripts", { recursive: true });
  await mkdir(dir + "/pages/data", { recursive: true });
  for (const path of ["daily-view.mjs","editorial-picks.mjs","article-tags.mjs","structured-summary-view.mjs","locale.mjs","news-data.mjs"]) {
    await cp("pages/"+path, dir+"/pages/"+path).catch(e=>{if(e.code!=="ENOENT")throw e;});
  }
  const url = "https://example.org/article";
  const description = "技術記事でAPIの接続に対応したと発表した。既存の接続方法との互換性は明記されていない。検証環境での動作確認が必要になる。";
  await writeFile(dir + "/pages/data/news.json", JSON.stringify({articles: [
    {id:"a",url, title:"API 接続機能", publishedAt:"2026-12-23T10:00Z", category:"engineer", sourceName:"source", description},
    {id:"b",url:url+"-other", title:"監視システムの改善", publishedAt:"2026-12-23T09:00Z", category:"engineer", sourceName:"other", description},
    {id:"c",url:"https://example.net/short", title:"短い告知", publishedAt:"2026-12-23T09:00Z", category:"engineer", sourceName:"short", description:"告知"}
  ]}));
  await writeFile(dir + "/mock.mjs", `global.fetch=async(url,options)=>{
    if(!url.includes("gemini-3.8-flash:generateContent")||options.headers["x-goog-api-key"]!=="mock")throw Error();
    if(process.env.MODE==="limit")return new Response("",{status:429});
    if(process.env.MODE==="truncated")return Response.json({candidates:[{finishReason:"MAX_TOKENS",content:{parts:[{text:"["}]}}]});
    const pending=JSON.parse(JSON.parse(options.body).contents[0].parts[0].text);
    const entry=(text,evidence)=>({text,evidence});
    const row={headline:"技術の変更",summary:"技術記事でAPIの接続に対応したと発表した。既存の接続方法との互換性は明記されていない。検証環境での動作確認が必要になる。",fact:"API接続に対応したと発表",implication:"検証環境の確認が必要になる可能性",why:"接続方式を確認したい読者向け",
      threeLines:[entry("API接続に対応","技術記事でAPIの接続に対応したと発表した。"),entry("互換性は未確認","既存の接続方法との互換性は明記されていない。"),entry("検証環境で動作確認が必要","検証環境での動作確認が必要になる。")],
      technical:[entry("API接続に対応","技術記事でAPIの接続に対応したと発表した。")],
      comparison:[],impact:[],actions:[],keywords:[entry("API","技術記事でAPIの接続に対応したと発表した。")]};
    const rows=pending.map(({id})=>({...row,id}));
    if(process.env.MODE==="bad")rows[0].fact="999件";
    if(process.env.MODE==="malformed")rows[0].technical=[{text:{trim:true},evidence:"a"}];
    if(process.env.MODE==="evidence")rows[0].technical=[entry("機能追加","原文には存在しない完全に別の文章")];
    if(process.env.MODE==="incomplete")delete rows[0].threeLines;
    if(process.env.MODE==="missing")rows.shift();
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(rows)}]}}]});
  }`);
  for (const [mode, expected] of [
    ["none", "APIキー未設定"], ["limit", "HTTP 429"], ["bad", "根拠にない数値"],
    ["malformed", "根拠抜粋との不一致"], ["evidence","根拠抜粋との不一致"], ["incomplete","形式不一致"],
    ["missing","記事単位の応答なし"], ["truncated","出力上限到達"], ["ok", "3行まとめ"]
  ]) {
    const run = file => execFileSync(process.execPath, ["--import","./mock.mjs","scripts/"+file+".mjs"],
      {cwd:dir, env:{REPORT_DATE:"2026-12-24", MODE:mode, GEMINI_API_KEY:mode==="none"?"":"mock"}});
    // Ensure runs don't inherit previous successes unless explicitly checking persistence.
    await rm(dir+"/pages/daily/2026-12-24.json",{force:true});
    run("build-daily-report"); run("summarize-daily");
    const path = dir+"/pages/daily/2026-12-24.json";
    const json = JSON.parse(await readFile(path,"utf8"));
    const items=json.sections.flatMap(s=>s.items);
    const good=items.filter(it=>it.structuredSummary);
    const html=await readFile(dir+"/pages/daily/2026-12-24.html","utf8");
    assert.ok(html.includes(expected),mode);
    assert.ok(html.includes(url));
    assert.match(html,/重要度 [SABC]/);
    assert.match(html,/抜粋不足/);
    assert.equal(good.length, ["none","limit","truncated"].includes(mode)?0:mode==="ok"?2:1,mode);
    if(mode==="ok"){
      for(const heading of ["重要ポイント（技術）","既存技術との違い","実務への影響（何が変わるか）","次アクション（試す／読む／実装）","関連キーワード","比較に必要な記述は抜粋から未確認"])assert.ok(html.includes(heading),heading);
      run("build-daily-report");
      const rebuilt=JSON.parse(await readFile(path,"utf8")).sections.flatMap(s=>s.items);
      assert.equal(rebuilt.filter(it=>it.structuredSummary).length,2);
    }
  }
});

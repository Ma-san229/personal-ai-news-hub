import test from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { join } from "node:path";

class Node {
  constructor(){this.children=[];this.options=[];this.handlers={};this.hidden=false;this.value="";this.nodes=new Map();this.classList={toggle(){}};}
  querySelector(s){if(!this.nodes.has(s))this.nodes.set(s,new Node());return this.nodes.get(s);}
  querySelectorAll(){return [];}
  add(n){this.options.push(n);}
  append(n){if(n.isBatch)this.children.push(...n.children);else this.children.push(n);}
  set innerHTML(v){this.html=v;this.children=[];}
  get innerHTML(){return this.html||"";}
  get lastElementChild(){return this.children.at(-1);}
  addEventListener(name,fn){this.handlers[name]=fn;}
  setAttribute(){}
  removeAttribute(){}
  before(){}
  focus(){}
  scrollIntoView(){}
}
const wait=async(predicate)=>{for(let i=0;i<100;i++){if(predicate())return;await new Promise(r=>setTimeout(r,5));}assert.fail("state did not arrive");};
test("homepage shows daily report before delayed full news; fetches shared, lists progressively and searches all",async()=>{
  const document=new Node();
  document.createElement=()=>new Node();
  document.createDocumentFragment=()=>Object.assign(new Node(),{isBatch:true});
  document.querySelector("#articleTemplate").content={cloneNode:()=>new Node()};
  globalThis.document=document;
  globalThis.location={href:"https://example.test/news/",search:"",hash:""};
  globalThis.window=new Node();
  globalThis.history={pushState(_s,_t,hash){location.hash=hash;}};
  globalThis.localStorage={getItem:()=>null,setItem(){}};
  globalThis.Option=class {constructor(text,value){this.textContent=text;this.value=value;}};
  globalThis.matchMedia=()=>({matches:false});
  const calls=new Map();
  let resolveNews;
  const held=new Promise(r=>resolveNews=r);
  const news={articles:Array.from({length:510},(_,i)=>({id:"a"+i,title:i===509?"unique-last-item":"API news "+i,url:"https://example.org/"+i,description:"Cloudflare Workersの技術的な配信元抜粋です。確認できます。",sourceName:"fixture",category:"engineer",publishedAt:"2026-12-23T10:00Z"}))};
  globalThis.fetch=async(path,options)=>{
    calls.set(path,(calls.get(path)||0)+1);
    assert.equal(options.cache,"no-cache");
    if(path.endsWith("/news.json")){await held;return Response.json(news);}
    return Response.json(path.includes("daily-index")?{latest:"2026-12-24",dates:["2026-12-24"],counts:{"2026-12-24":1}}:
      path.includes("/daily/")?{date:"2026-12-24",sections:[{id:"engineer",items:[{headline:"Cloudflare Workers API fixture",sourceExcerpt:"Cloudflare Workers APIのリリース情報です。動作を確認できます。",sourceMetadata:{tags:["ゲーム"]},facts:[{source_url:"https://example.org/0",source_date:"2026-12-24"}]}]}]}:
      path.includes("feeds.json")?{feeds:[]}:{articles:[]});
  };
  await import(process.env.SIGNAL_SHELF_ARTIFACT ? pathToFileURL(join(process.env.SIGNAL_SHELF_ARTIFACT,"app.js")).href : "../pages/app.js");
  const digest=document.querySelector("#dailyDigest"),grid=document.querySelector("#articleGrid");
  await wait(()=>digest.innerHTML.includes("API fixture"));
  assert.equal(grid.children.length,0);
  assert.equal(document.querySelector("#lastUpdated").textContent,"DAILY / 2026-12-24");
  assert.equal(document.querySelector("#allNewsPanel").hidden,true);
  assert.equal(calls.has("./data/news.json"),false);
  document.querySelector("#allTab").handlers.click();
  assert.equal(document.querySelector("#allNewsPanel").hidden,false);
  assert.equal(calls.get("./data/news.json"),1);
  assert.equal(calls.get("./data/daily-index.json"),1);
  assert.match(digest.innerHTML,/dateCalendar/);
  assert.match(digest.innerHTML,/#ゲーム/);
  resolveNews();
  await wait(()=>grid.children.length===40);
  const more=document.querySelector("#moreArticles");
  assert.equal(more.hidden,false);
  more.handlers.click();
  assert.equal(grid.children.length,80);
  document.querySelector("#searchInput").handlers.input({target:{value:"unique-last-item"}});
  assert.equal(grid.children.length,1);
  assert.equal(grid.children[0].querySelector("h2").textContent,"unique-last-item");
  assert.equal(more.hidden,true);
});

test("numeric entities are decoded safely for the daily report", async()=>{
 const {cleanExcerpt}=await import("../pages/daily-view.mjs");
 assert.equal(cleanExcerpt("&#x3053;&#x3093;&#x306B;&#x3061;&#x306F;"),"こんにちは");
 assert.equal(cleanExcerpt("日本語の抜粋&#x30AF"),"日本語の抜粋…");
 assert.equal(cleanExcerpt("中間の&#x30AF 文字"),"中間の&#x30AF 文字");
 assert.equal(cleanExcerpt("&#x3c;script&#x3e;bad&#x3c;/script&#x3e;安全"),"安全");
});

test("legacy report needs metadata, new report is self-contained",async()=>{
 const {needsDigestEnrichment,renderDigest}=await import("../pages/daily-view.mjs");
 const item={headline:"API release",facts:[{source_url:"https://example.org/test"}]};
 const report={date:"2026-12-24",sections:[{items:[item]}]};
 assert.equal(needsDigestEnrichment(report),true);
 item.sourceMetadata={tags:["ゲーム"]};
 assert.equal(needsDigestEnrichment(report),false);
 assert.match(renderDigest(report),/#ゲーム/);
});

test("legacy supplement updates the tags and missing excerpt without replacing digest",async()=>{
 const {enrichDigest}=await import("../pages/daily-view.mjs");
 const item={headline:"API release",facts:[{source_url:"https://example.org/test"}]};
 const report={date:"2026-12-24",sections:[{items:[item]}]};
 const tag=new Node();tag.contains=()=>false;tag.ownerDocument={activeElement:null};
 const missing=new Node();const digest=new Node();digest.innerHTML="preserved calendar";
 digest.querySelectorAll=()=>[tag];digest.querySelector=()=>missing;
 enrichDigest(digest,report,[{url:item.facts[0].source_url,tags:["ゲーム"],description:"これは配信元の抜粋です。技術ニュースの内容を確認するための十分な文章です。"}]);
 assert.match(tag.innerHTML,/#ゲーム/);
 assert.match(missing.innerHTML,/配信元の抜粋/);
 assert.equal(digest.innerHTML,"preserved calendar");
});

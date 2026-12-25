import test from "node:test";
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
import {join} from "node:path";

class El {
 constructor(){this.nodes=new Map();this.handlers={};this.children=[];this.dataset={};this.value="";this.innerHTML="";}
 querySelector(s){if(!this.nodes.has(s))this.nodes.set(s,new El());return this.nodes.get(s);}
 querySelectorAll(){return [];}
 addEventListener(name,fn){this.handlers[name]=fn;}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 before(){}
 setAttribute(){}
 focus(){}
 scrollIntoView(){}
}
const date="2026-12-25",older="2026-12-24",base="https://example.test/news/";
const report=d=>({date:d,sections:[{items:[{headline:"Article "+d,summary:"確認済みのテスト用要約",sourceMetadata:{tags:["MCP"]},facts:[{text:"Example",source_url:"https://example.org/"+d,source_date:d}]}]}]});
const index={latest:date,dates:[date,older],counts:{[date]:1,[older]:1}};
const modulePath=name=>process.env.SIGNAL_SHELF_ARTIFACT?pathToFileURL(join(process.env.SIGNAL_SHELF_ARTIFACT,name)).href:"../pages/"+name;
const wait=async(predicate)=>{for(let i=0;i<100;i++){if(predicate())return;await new Promise(r=>setTimeout(r,5));}assert.fail("entrypoint state did not arrive");};
function browser(href){
 globalThis.document=new El();document.createElement=()=>new El();document.hidden=true;
 globalThis.location=new URL(href);
 globalThis.window=new El();window.localStorage={getItem:()=>null,setItem(){}};
 globalThis.history={pushState(_a,_b,url){globalThis.location=new URL(url,location.href);}};
 globalThis.matchMedia=()=>({matches:false});
 globalThis.Option=class{constructor(text,value){this.value=value;this.textContent=text;}};
 return document;
}
test("historical HTML entry loads matching report and next date without a full reload",async()=>{
 const doc=browser(base+"daily/"+older+".html");
 const digest=doc.querySelector("#dailyDigest");digest.querySelector("#digestDate").value=older;
 // The archive list is absent on the historical HTML page.
 const qs=doc.querySelector.bind(doc);doc.querySelector=s=>s==="#dailyArchive"?null:qs(s);
 const calls=[];
 globalThis.fetch=async path=>{calls.push(path);return Response.json(path.includes("daily-index")?index:report(path.match(/(\d{4}-\d{2}-\d{2})\.json/)[1]));};
 await import(modulePath("daily-page.mjs"));
 await wait(()=>digest.innerHTML.includes("Article "+older));
 assert.match(digest.innerHTML,/#MCP/);
 digest.handlers.change({target:{id:"digestDate",value:date}});
 await wait(()=>digest.innerHTML.includes("Article "+date));
 assert.equal(location.href,base+"?date="+date+"#dailyDigest");
 assert.equal(calls.filter(p=>p.includes("daily-index")).length,1);
 assert.equal(calls.filter(p=>p.includes(date+".json")).length,1);
});
test("review entry aggregates existing dated reports and preserves adoption button",async()=>{
 const doc=browser(base+"review.html");
 doc.querySelector("#period").value="week";
 globalThis.fetch=async path=>Response.json(path.includes("daily-index")?index:report(path.match(/(\d{4}-\d{2}-\d{2})\.json/)[1]));
 await import(modulePath("review-page.mjs"));
 const target=doc.querySelector("#review");
 await wait(()=>target.children.some(c=>c?.className==="digest-card"));
 const cards=target.children.filter(c=>c?.className==="digest-card");
 assert.equal(cards.length,2);
 const card=cards[0];assert.ok(card.children.some(c=>c?.dataset?.adoptUrl));
 assert.equal(typeof doc.querySelector("#export").handlers.click,"function");
});

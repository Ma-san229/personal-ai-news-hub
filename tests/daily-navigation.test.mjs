import test from "node:test";
import assert from "node:assert/strict";
import { createDailyLoader, parseDailyLink, installDailyNavigation } from "../pages/daily-navigation.mjs";

const base="https://example.test/news/";
const dates=["2026-12-25","2026-12-24","2026-11-30"];
const report=date=>({date,sections:[{items:[{headline:"Report "+date,facts:[],sourceMetadata:{tags:[]}}]}]});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const wait=async(predicate)=>{for(let i=0;i<100;i++){if(predicate())return;await delay(5);}assert.fail("state did not arrive");};

test("only same-site date navigation intercepted, modifier/external links remain native",()=>{
 assert.equal(parseDailyLink(base+"?date=2026-12-24#dailyDigest",base).date,dates[1]);
 assert.equal(parseDailyLink(base+"?date=2026-12-24&month=2026-11#dateCalendar",base).month,"2026-11");
 for(const href of ["https://other.test/?date=2026-12-24#dailyDigest",base+"?date=2026-02-30#dailyDigest",base+"?tag=MCP#allNews",base+"#topic-0-0",base+"daily/?date=2026-12-24#dailyDigest",base+"?date=2026-12-24&x=1#dailyDigest"])assert.equal(parseDailyLink(href,base),null);
});
test("loader reuses index and low-priority in-flight report; failed requests can retry",async()=>{
 const calls=[];let fail=true;
 const loader=createDailyLoader({indexPath:"index",reportPath:d=>d,newsPath:"news",fetcher:async (path,options)=>{
  calls.push([path,options?.priority]);await delay(20);
  if(path==="index")return {latest:dates[0],dates};
  if(path===dates[2]&&fail){fail=false;throw Error();}
  return report(path);
 }});
 await Promise.all([loader.index(),loader.index()]);
 assert.equal(calls.filter(c=>c[0]==="index").length,1);
 const start=performance.now();await Promise.all([loader.report(dates[1],"low"),loader.report(dates[1])]);
 const first=performance.now()-start;
 const cached=performance.now();await loader.report(dates[1]);const repeat=performance.now()-cached;
 assert.equal(calls.filter(c=>c[0]===dates[1]).length,1);
 assert.ok(repeat<first);console.log("delayed fetch ms",first.toFixed(1),"cached repeat ms",repeat.toFixed(1));
 await assert.rejects(loader.report(dates[2]));await loader.report(dates[2]);
 assert.deepEqual(loader.adjacent(dates,dates[1]),[dates[2],dates[0]]);
});

class El {
 constructor(){this.handlers={};this.innerHTML="";this.hidden=false;this.nodes=new Map();}
 before(){}
 append(){}
 addEventListener(n,fn){this.handlers[n]=fn;}
 querySelector(s){if(!this.nodes.has(s))this.nodes.set(s,new El());return this.nodes.get(s);}
 querySelectorAll(){return [];}
 setAttribute(){}
 scrollIntoView(){}
 focus(){}
}
test("actual digest controller: month navigation is fetch-free, rapid clicks and Back keep latest report, failure retains prior view",async()=>{
 const target=new El(),win=new El(),doc=new El();doc.createElement=()=>new El();doc.hidden=true;
 globalThis.document=doc;globalThis.window=win;globalThis.matchMedia=()=>({matches:true});
 const setLocation=href=>{globalThis.location=new URL(href);};
 setLocation(base);
 let pushes=[];globalThis.history={pushState(_s,_t,url){pushes.push(url);setLocation(url);}};
 const calls=[];let releaseSlow,releaseFast;
 const slow=new Promise(r=>releaseSlow=r),fast=new Promise(r=>releaseFast=r);
 let fail=false;
 const nav=installDailyNavigation({target,fetcher:async path=>{
  calls.push(path);
  if(path.includes("index"))return {latest:dates[0],dates,counts:{}};
  const d=path.match(/(\d{4}-\d{2}-\d{2})\.json$/)?.[1];
  if(d===dates[1]){await slow;if(fail)throw Error();}
  if(d===dates[2])await fast;
  return report(d);
 }});
 await nav.ready;assert.match(target.innerHTML,/Report 2026-12-25/);
 const click=href=>{const state=parseDailyLink(href,base);return nav.navigate(state,{push:true});};
 let prevented=false;
 target.handlers.click({button:0,target:{closest:()=>({href:base+"?date="+dates[0]+"&month=2026-11#dateCalendar"})},preventDefault(){prevented=true;}});
 await wait(()=>pushes.length===1);assert.equal(prevented,true);
 assert.equal(calls.length,2);assert.match(target.querySelector(".digest-sidebar").outerHTML,/2026年11月/);
 fail=true;const bad=click(base+"?date="+dates[1]+"#dailyDigest");releaseSlow();await bad;
 assert.match(target.innerHTML,/Report 2026-12-25/);assert.equal(pushes.length,1);
 fail=false;
 const old=click(base+"?date="+dates[2]+"#dailyDigest");
 const newer=click(base+"?date="+dates[1]+"#dailyDigest");await newer;releaseFast();await old;
 assert.match(target.innerHTML,/Report 2026-12-24/);assert.equal(pushes.length,2);
 setLocation(base+"?date="+dates[0]+"&month=2026-11#dateCalendar");win.handlers.popstate();
 await wait(()=>target.innerHTML.includes("Report 2026-12-25"));
 assert.equal(calls.filter(p=>p.includes("index")).length,1);
 assert.equal(calls.filter(p=>p.includes(dates[0])).length,1);
});

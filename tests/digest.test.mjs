import test from "node:test";
import assert from "node:assert/strict";
import { canonical, merge, select } from "../scripts/lib/rank-articles.mjs";
const a = {
  url: "https://example.com/?id=2",
  title: "Cloudflare API",
  id: "old",
  publishedAt: "2026-12-23T10:00Z",
  sourceName: "original",
};
test("tracking aliases retain read IDs and update metadata", () => {
  const rows = merge(
    [a],
    [
      {
        ...a,
        id: "new",
        url: a.url + "&utm_medium=x",
        sourceName: "hatena",
        feedId: "digest-0",
        bookmarks: 25,
      },
    ],
    a.publishedAt,
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, "old");
  assert.equal(rows[0].bookmarks, 25);
  assert.equal(rows[0].sourceRefs.length, 2);
  assert.notEqual(canonical(a.url), canonical("https://example.com/?id=3"));
});
test("domain cap, stable window, missing metric and related headlines", () => {
  const rows = Array.from({ length: 4 }, (_, i) => ({
    ...a,
    id: String(i),
    url: a.url + i,
    title: a.title + Math.min(i, 2),
  }));
  const end = Date.parse("2026-12-23T15:00Z");
  assert.equal(select(rows, end, 15).length, 2);
  assert.equal(select([a], end - 86400000, 15).length, 0);
  assert.equal(select([a], end, 15).length, 1);
  assert.equal(select([a, { ...a, id: "z" }], end, 15)[0].related.length, 1);
});

import {mkdtemp,cp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
test('offline collection handles RDF, RSS, Atom and failed feeds',async t=>{
  const root=await mkdtemp(resolve('.digest-test-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  await cp('scripts',root+'/scripts',{recursive:true});
  await mkdir(root+'/pages/data',{recursive:true});
  await cp('pages/daily-view.mjs',root+'/pages/daily-view.mjs');
  const feeds=['rdf','rss','atom','404','timeout','bad'].map(id=>({id,name:id,url:id,enabled:true,category:'engineer'}));
  await writeFile(root+'/pages/data/feeds.json',JSON.stringify({feeds}));
  await writeFile(root+'/pages/data/news.json','{}');
  await writeFile(root+'/mock.mjs',`global.fetch=async url=>{
    if(url==='timeout')throw new Error('timeout');
    if(url==='404')return new Response('',{status:404});
    return new Response({
      rdf:'<rdf:RDF><item><title>A</title><link>https://a.test/</link><dc:date>2026-12-23T01:00Z</dc:date><hatena:bookmarkcount>12</hatena:bookmarkcount></item></rdf:RDF>',
      rss:'<rss><channel><item><title>B</title><link>https://b.test/</link></item></channel></rss>',
      atom:'<feed><entry><title>C</title><link href="https://c.test/"/></entry></feed>'
    }[url]||'<broken>');
  }`);
  const run=name=>execFileSync(process.execPath,['--import','./mock.mjs','scripts/'+name+'.mjs'],{cwd:root,stdio:'pipe',env:{REPORT_DATE:'2026-12-24'}});
  run('collect-static-news');
  const read=async file=>JSON.parse(await readFile(root+'/pages/'+file,'utf8'));
  const news=await read('data/news.json');
  assert.equal(news.articles.length,3);
  assert.equal(news.articles.find(x=>x.title==='A').bookmarks,12);
  assert.equal((await read('data/feeds.json')).feeds.filter(f=>f.lastStatus.startsWith('error')).length,3);
  run('build-daily-report');
  run('summarize-daily');
  assert.equal((await read('daily/2026-12-24.json')).sections[1].items.find(x=>x.headline==='A').summaryStatus,'抜粋不足');
});

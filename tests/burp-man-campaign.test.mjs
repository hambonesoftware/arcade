import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const ctx={};runInNewContext(readFileSync(new URL('../burp-man/campaign.js',import.meta.url),'utf8'),ctx);
const c=ctx.BurpCampaign;
test('campaign has ten distinct authored districts and achievable target quotas',()=>{
 assert.equal(c.levels.length,10);
 assert.equal(new Set(c.levels.map(x=>x.title)).size,10);
 assert.equal(new Set(c.levels.map(x=>x.theme)).size,10);
 for(const l of c.levels){assert.ok(l.sodas<=l.route.length);assert.ok(l.hits<=(l.kind==='npc'?6:l.kind==='any'?25:l.kind==='prop'?22+l.props.length:7+l.props.length));assert.ok(l.finish[0]>=-9&&l.finish[0]<=9&&l.finish[1]>=-32&&l.finish[1]<=14);}
});
test('unlock progression survives reload, rejects skips and preserves best scores',()=>{
 let saved=null;const store={getItem(){return saved},setItem(k,v){saved=v;}};
 let p=c.load(store);assert.equal(p.unlocked,1);assert.equal(c.choose(10,p),1);assert.equal(c.finish(p,3,99,store).unlocked,1);
 for(let i=1;i<=10;i++){p=c.finish(p,i,i*100,store);assert.equal(p.unlocked,Math.min(10,i+1));assert.equal(c.load(store).completed[i].score,i*100);}
 p=c.finish(p,1,10,store);assert.equal(p.completed[1].score,100);assert.equal(Object.keys(p.completed).length,10);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,unlinkSync,rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {orders,seed,pending,first,extra} from '../docs/sample.js';
import {DataError} from '../docs/engine.js';
import {Ledger} from '../api/ledger.js';
import {service} from '../api/server.js';
import {walkthrough} from '../api/walkthrough.js';
import {initial,project} from '../docs/state.js';

function local(t){
  const dir=mkdtempSync(join(tmpdir(),'bills-test-'));
  const file=join(dir,'trial.db');
  t.after(()=>{unlinkSync(file);rmdirSync(dir);});
  return file;
}
async function open(t){
  const ledger=new Ledger();
  const server=service(ledger);
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));ledger.close();});
  const url=`http://127.0.0.1:${server.address().port}/v1/batch`;
  const get=()=>fetch(url);
  const post=(id='op1',body=pending,version='"16"',headers={})=>fetch(url,{
    method:'POST',headers:{'Content-Type':'application/json',...(id?{'Idempotency-Key':id}:{}),
      ...(version?{'If-Match':version}:{}),...headers},body:typeof body==='string'?body:JSON.stringify(body)
  });
  return {url,get,post};
}
test('freshly seeded snapshot persists after reopening',t=>{
  const file=local(t);
  const one=new Ledger(file);
  assert.equal(one.append('arrive',16,pending).seq,17);
  one.close();
  const two=new Ledger(file);
  assert.equal(two.snapshot().version,17);
  assert.deepEqual(two.append('arrive',16,pending),{replay:true,version:17,seq:17});
  two.close();
  assert.throws(()=>new Ledger(file,orders.slice(1),[]),DataError);
});
test('two database handles enforce the same revision and key',t=>{
  const file=local(t);const a=new Ledger(file);const b=new Ledger(file);
  a.append('request',16,pending);
  assert.throws(()=>b.append('other',16,pending),e=>e.status===412);
  assert.throws(()=>b.append('request',16,first),e=>e.status===409);
  assert.equal(b.append('request',16,pending).replay,true);
  assert.equal(a.snapshot().version,17);
  a.close();b.close();
});
test('empty local ledger starts with version zero',()=>{
  const l=new Ledger(':memory:',orders,[]);
  assert.equal(l.snapshot().version,0);
  assert.equal(l.append('first',0,first).version,1);
  l.close();
});
test('invalid inputs leave the snapshot and key usable',()=>{
  const l=new Ledger();
  assert.throws(()=>l.append('retry',16,{...pending,lines:[]}),DataError);
  assert.equal(l.append('retry',16,pending).replay,false);l.close();
});
test('SQL projection independently verifies all five balances and append-only records',t=>{
  const file=local(t),ledger=new Ledger(file),db=new DatabaseSync(file);
  assert.equal(db.prepare('SELECT count(*) n FROM balances').get().n,5);
  assert.equal(db.prepare('SELECT * FROM problems').all().length,0);
  assert.throws(()=>db.exec('DELETE FROM documents WHERE seq=1'),/append-only/);
  assert.throws(()=>db.exec("UPDATE documents SET request_id='OTHER' WHERE seq=1"),/append-only/);
  db.exec("UPDATE decisions SET status='ready' WHERE seq=5");
  assert.ok(db.prepare("SELECT 1 FROM problems WHERE check_name='quantity'").get());
  assert.throws(()=>ledger.snapshot(),/Inconsistencia/);
  db.close();ledger.close();
});
test('a failed decision write rolls back the complete append',t=>{
  const file=local(t),ledger=new Ledger(file),db=new DatabaseSync(file);
  db.exec("CREATE TRIGGER stop_test BEFORE INSERT ON decisions WHEN NEW.seq=17 BEGIN SELECT RAISE(ABORT,'simulated'); END;");
  assert.throws(()=>ledger.append('attempt',16,pending),/simulated/);
  assert.equal(ledger.snapshot().version,seed.length);
  db.exec('DROP TRIGGER stop_test');
  assert.equal(ledger.append('attempt',16,pending).seq,17);
  db.close();ledger.close();
});
test('GET exposes revision, totals and no-store header',async t=>{
  const {get}=await open(t),r=await get();
  assert.equal(r.status,200);assert.equal(r.headers.get('etag'),'"16"');
  assert.equal(r.headers.get('cache-control'),'no-store');
  assert.equal((await r.json()).summary.ready,4);
});
test('two simultaneous writers cannot both mutate the same revision',async t=>{
  const {get,post}=await open(t);
  const requests=await Promise.all([post('a'),post('b')]);
  assert.deepEqual(requests.map(x=>x.status).sort(),[201,412]);
  const snapshot=await (await get()).json();
  assert.equal(snapshot.version,17);assert.equal(snapshot.summary.ready,5);
});
test('idempotent HTTP replay and business duplicate are different',async t=>{
  const {get,post}=await open(t);
  assert.equal((await post()).status,201);
  assert.equal((await post()).status,200);
  assert.equal((await post('op1',first)).status,409);
  assert.equal((await post('op2',pending,'"17"')).status,201);
  const r=await (await get()).json();
  assert.equal(r.version,18);assert.equal(r.summary.receiptRepeats,1);
  assert.equal(r.positions[0].received,120);
});
test('missing or ambiguous revision and id failures',async t=>{
  const {post}=await open(t);
  assert.equal((await post('',pending)).status,400);
  assert.equal((await post('a',pending,null)).status,428);
  for(const v of ['*','W/"16"','"16", "18"','16','"016"'])
    assert.equal((await post('a',pending,v)).status,400);
});
test('wrong endpoints, browser origins and unsupported media are rejected',async t=>{
  const {post,url}=await open(t);
  assert.equal((await fetch(url+'/no-such-resource')).status,404);
  assert.equal((await fetch(url,{method:'DELETE'})).status,405);
  assert.equal((await post('a',pending,'"16"',{Origin:'null'})).status,403);
  assert.equal((await post('a',pending,'"16"',{'Content-Type':'text/plain'})).status,415);
});
test('invalid, oversized and structurally incorrect requests do not advance version',async t=>{
  const {get,post}=await open(t);
  assert.equal((await post('a','{')).status,400);
  assert.equal((await post('a','x'.repeat(40000))).status,413);
  assert.equal((await post('a',{...pending,unknown:1})).status,422);
  assert.equal((await get()).headers.get('etag'),'"16"');
});

test('the manual entry, HTTP walkthrough and posted view agree on stock as well as money',async()=>{
  const instructions=readFileSync(new URL('../API.md',import.meta.url),'utf8');
  const manual=instructions.match(/--data '(\{[^\r\n]+\})'/);
  assert.ok(manual,'The manual request needs a JSON body.');
  const result=await walkthrough();
  const panel=project({...initial,mode:'posted'});
  assert.deepEqual(result.receipt,JSON.parse(manual[1]));
  assert.deepEqual(result.receipt,panel.report.rows.at(-1).doc);
  assert.deepEqual(result.after,panel.totals);
  assert.deepEqual(result.states,[201,200,412,409]);
  for(const row of panel.report.positions.filter(x=>x.po===result.receipt.po)){
    assert.equal(result.unassigned.after[row.sku],row.received-row.allocated);
  }
});

test('SQL distinguishes two receipts with the same invoice total in separate clean batches',t=>{
  const scenarios=[
    [extra('E-032',19),1428100,39,20,'hold'],
    [extra('E-032',20),1824975,0,15,'ready'],
    [pending,1824975,20,25,'ready']
  ];
  for(const [entry,cents,labels,tape,status] of scenarios){
    const file=local(t),ledger=new Ledger(file),db=new DatabaseSync(file,{readOnly:true});
    try{
      ledger.append('ensayo1',16,entry);
      const report=ledger.snapshot();
      assert.equal(report.summary.cents.MXN,cents);
      const free=db.prepare("SELECT sku, received-allocated AS qty FROM balances WHERE po='OC-421'").all();
      assert.deepEqual(Object.fromEntries(free.map(r=>[r.sku,r.qty])),{'ET-11':labels,'CT-08':tape});
      assert.equal(db.prepare("SELECT status FROM decisions WHERE seq=5").get().status,status);
      assert.equal(db.prepare('SELECT count(*) n FROM problems').get().n,0);
    }finally{db.close();ledger.close();}
  }
});

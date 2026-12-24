import {test} from 'node:test';
import assert from 'node:assert/strict';
import {orders,seed,first,pending,extra} from '../docs/sample.js';
import {summary,reconcile,normalize,DataError,exactNet} from '../docs/engine.js';

const run=docs=>reconcile(orders,docs);
const original=seed[3];
const decision=(patch={})=>run([first,{...original,...patch}]).rows[1];
const edit=(doc,fn)=>{const next=structuredClone(doc);fn(next);return next;};
const change=(doc,key,value)=>edit(doc,d=>{d.lines[0][key]=value;if(d.net)d.net=exactNet(d.lines);});

test('initial totals in cents and separate hold count',()=>{
  assert.deepEqual(summary(run(seed)),{receipts:3,receiptHolds:0,receiptRepeats:0,
    invoices:13,ready:4,hold:8,repeat:1,cents:{MXN:1428100}});
});
test('late receipt changes only the supported bill',()=>{
  const before=run(seed),after=run([...seed,pending]);
  assert.deepEqual(before.rows.filter((row,i)=>row.status!==after.rows[i].status).map(r=>r.doc.ref),['F-302']);
  assert.equal(summary(after).cents.MXN,1824975);
});
test('pending quantity computed after earlier invoices',()=>{
  const e=run(seed).rows[4];
  assert.equal(e.status,'hold');
  assert.deepEqual(e.reasons,['RECEIPT_LIMIT']);
  const item=e.evidence[0];
  assert.equal(item.requested-(item.received-item.allocated),20);
});
test('multiple lines must pass together',()=>{
  const report=run([first,seed[4],{...original,ref:'F-308'},seed[5]]);
  assert.equal(report.rows[1].status,'ready');
  assert.equal(report.rows[2].status,'hold');
  assert.equal(report.positions[1].allocated,5);
});
test('duplicate item lines are summed before checking capacity',()=>{
  const lines=[original.lines[0],original.lines[0]];
  assert.deepEqual(decision({lines,net:exactNet(lines)}).reasons,['RECEIPT_LIMIT']);
});
test('repeating a document never consumes quantities twice',()=>{
  const r=run([first,first,original,original]);
  assert.deepEqual(r.rows.map(d=>d.status),['counted','repeat','ready','repeat']);
  assert.equal(r.positions[0].received,80);
  assert.equal(r.positions[0].allocated,60);
  assert.equal(r.rows[3].first,3);
});
test('changed document under a reused number invalidates all versions',()=>{
  const r=run([first,original,original,change(original,'qty',30)]);
  for(const d of r.rows.slice(1))assert.deepEqual(d.reasons,['COLLISION']);
  assert.equal(r.positions[0].allocated,0);
});
test('document identity is scoped by provider and kind',()=>{
  const second={...seed[7],ref:original.ref};
  const r=run([first,seed[1],original,second]);
  assert.deepEqual(r.rows.slice(-2).map(r=>r.status),['ready','ready']);
  assert.equal(run([{...first,ref:original.ref},original]).rows[1].status,'ready');
});
test('one cent price mismatch is visible even when arithmetic is consistent',()=>{
  assert.deepEqual(run(seed).rows[5].reasons,['PRICE']);
});
test('mismatched header, supplier, item and currency are distinct',()=>{
  for(const [patch,flag] of [[{net:original.net+1},'NET'],[{vendor:'PV-09'},'SUPPLIER'],
    [{po:'OC-989'},'NO_ORDER'],[{currency:'USD'},'CURRENCY'],[change(original,'sku','UNKNOWN'),'ITEM']])
    assert.deepEqual(decision(patch).reasons,[flag]);
});
test('two units cannot be conflated by a matching quantity',()=>{
  assert.deepEqual(decision(change(original,'unit','PZA')).reasons,['UNIT']);
});
test('explicit limits distinguish a short receipt from an excessive bill',()=>{
  const row=decision(change(original,'qty',121));
  assert.deepEqual(row.reasons,['ORDER_LIMIT','RECEIPT_LIMIT']);
});
test('a receipt with one excessive quantity leaves all balances unchanged',()=>{
  const r=run([first,change(pending,'qty',41)]);
  assert.deepEqual(r.rows[1].reasons,['INBOUND_LIMIT']);
  assert.equal(r.positions[1].received,30);
});
test('conflicting inbound record removes its earlier apparent support',()=>{
  const r=run([first,original,change(first,'qty',70)]);
  assert.deepEqual(r.rows[1].reasons,['RECEIPT_LIMIT']);
  assert.equal(r.positions[0].received,0);
});
test('reject malformed input, fractions, exponential strings and metadata',()=>{
  for(const d of [null,{},[],{...original,kind:'payment'},{...original,lines:[]},
      {...first,net:12},{...original,ref:'A B'}, {...original,other:0},
      {...original,lines:Array(41).fill(original.lines[0])},{...original,net:1.1}])
    assert.throws(()=>normalize(d),DataError);
  for(const v of [0,-1,Infinity,NaN,1.1,'1e1',null,1e9]){
    assert.throws(()=>normalize(change(first,'qty',v)),DataError);
    assert.throws(()=>normalize(change(original,'price',v)),DataError);
  }
});
test('invalid catalog and duplicates fail before posting',()=>{
  for(const catalog of [[...orders,orders[0]],null,[{...orders[0],lines:[orders[0].lines[0],orders[0].lines[0]]}]])
    assert.throws(()=>reconcile(catalog,seed),DataError);
  assert.throws(()=>run(Array(5001).fill(first)),DataError);
});
test('reordering JSON keys is not an identity change',()=>{
  const d=Object.fromEntries(Object.entries(original).reverse());
  assert.equal(run([first,original,d]).rows.at(-1).status,'repeat');
});
test('source data stays unchanged across batches',()=>{
  const before=JSON.stringify({orders,seed});const r=run(seed);
  r.rows[0].doc.lines[0].qty=18;r.positions[0].received=0;
  assert.equal(JSON.stringify({orders,seed}),before);
  assert.equal(run(seed).positions[0].received,80);
});
test('accepted quantity never exceeds received or ordered',()=>{
  const r=run([...seed,extra('E-098',20),extra('E-099',21)]);
  for(const p of r.positions)assert.ok(p.allocated<=p.received&&p.received<=p.qty);
});
test('currency totals stay separate',()=>{
  const catalog=edit(orders,o=>o[1].currency='USD');
  const result=summary(reconcile(catalog,[first,seed[1],original,{...seed[7],currency:'USD'}]));
  assert.deepEqual(result.cents,{MXN:600750,USD:237300});
});
test('unsafe aggregate is refused',()=>{
  assert.throws(()=>summary({rows:Array(250).fill({status:'ready',doc:{kind:'invoice',currency:'MXN',net:40000000000000}})}),DataError);
});

test('an invoice has one net header and a unit price on each line',()=>{
  const bill=structuredClone(seed[4]);
  assert.equal(bill.net,40*9650+5*2175);
  assert.equal(normalize(bill).net,396875);
  const lineNet=edit(bill,d=>{d.lines[0].net=d.net;delete d.net;});
  const headerPrice=edit(bill,d=>{d.price=d.lines[0].price;delete d.lines[0].price;});
  const partial=edit(bill,d=>{delete d.lines[1].price;});
  for(const doc of [lineNet,headerPrice,partial])assert.throws(()=>normalize(doc),DataError);
});

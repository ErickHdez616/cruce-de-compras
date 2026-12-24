import assert from 'node:assert/strict';
import {reconcile} from './docs/engine.js';
import {project,initial} from './docs/state.js';
import {orders,pending} from './docs/sample.js';
import {Ledger} from './api/ledger.js';

const line=(n,p)=>({sku:'A-1',qty:n,unit:'PZA',price:p});
const cat=[{po:'O-1',vendor:'V-1',currency:'MXN',lines:[line(12,139)]}];
const rec=n=>({kind:'receipt',ref:'E-1',po:'O-1',vendor:'V-1',lines:[{sku:'A-1',qty:n,unit:'PZA'}]});
const inv=(ref,n,p=139)=>({kind:'invoice',ref,vendor:'V-1',po:'O-1',currency:'MXN',net:n*p,lines:[line(n,p)]});
let cases=0,notifications=0,scenarios=0;
for(let incoming=1;incoming<=15;incoming++)for(let first=1;first<=15;first++)
  for(let second=1;second<=15;second++)for(const price of [138,139,140]){
    const x=rec(incoming),a=inv('F-A',first),b=inv('F-B',second,price);
    const got=reconcile(cat,[a,x,b,b,x]);
    // Independent capacity model. Each tile is one item, maximum twelve.
    const tiles=Array(incoming<=12?incoming:0).fill('available');
    function reserve(n,correctPrice=true){
      if(!correctPrice||n>tiles.length)return 'hold';
      tiles.splice(0,n);return 'ready';
    }
    const status=[reserve(first),incoming<=12?'counted':'hold',reserve(second,price===139),'repeat','repeat'];
    assert.deepEqual(got.rows.map(r=>r.status),status);
    assert.equal(got.positions[0].received-got.positions[0].allocated,tiles.length);
    cases++;
  }
for(const mode of ['original','posted','replay','conflict'])for(let n=1;n<=40;n++){
  const v=project({...initial,quantity:n,mode});
  const needed=20;
  const usable=['posted','replay'].includes(mode)&&n>=needed;
  assert.equal(v.target.status,usable?'ready':'hold');
  assert.equal(v.totals.cents.MXN,usable?1824975:1428100);
  scenarios++;
}
const log=new Ledger(':memory:',orders);
const ticket='DOCK-02';
const first=log.append(ticket,16,pending);
assert.equal(first.replay,false);
for(let i=0;i<500;i++){
  const msg=log.append(ticket,16,pending);
  assert.equal(msg.replay,true);
  assert.equal(msg.seq,first.seq);
  notifications++;
}
const snapshot=log.snapshot();
assert.equal(snapshot.version,17);
assert.equal(snapshot.summary.ready,5);
log.close();
console.log(JSON.stringify({cases,scenarios,replayedRequests:notifications,addedRows:snapshot.version-16},null,2));

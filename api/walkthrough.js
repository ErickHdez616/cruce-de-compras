import {service} from './server.js';
import {Ledger} from './ledger.js';
import {extra} from '../docs/sample.js';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

function unassigned(report,po){
  return Object.fromEntries(report.positions.filter(row=>row.po===po)
    .map(row=>[row.sku,row.received-row.allocated]));
}

export async function walkthrough(){
  const ledger=new Ledger(),server=service(ledger);
  const receipt=extra('E-032',20);
  try{
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    const url='http://127.0.0.1:'+server.address().port+'/v1/batch';
    const first=await fetch(url);
    assert.equal(first.status,200);
    const etag=first.headers.get('etag');
    const before=await first.json();
    assert.equal(etag,'"16"');

    // Keep the original revision on all four requests, including both deliberate failures.
    const post=async(id,body)=>{
      const response=await fetch(url,{method:'POST',headers:{
        'Content-Type':'application/json','If-Match':etag,'Idempotency-Key':id
      },body:JSON.stringify(body)});
      return {status:response.status,body:await response.json()};
    };
    const created=await post('ensayo1',receipt);
    const replay=await post('ensayo1',receipt);
    const other=await post('ensayo2',receipt);
    const changed=await post('ensayo1',extra('E-032',21));
    const states=[created,replay,other,changed].map(r=>r.status);
    assert.deepEqual(states,[201,200,412,409]);
    assert.deepEqual(created.body,{seq:17,version:17,replay:false});
    assert.deepEqual(replay.body,{seq:17,version:17,replay:true});

    const last=await fetch(url);
    assert.equal(last.status,200);
    assert.equal(last.headers.get('etag'),'"17"');
    const after=await last.json();
    assert.equal(after.version,before.version+1);
    const free={before:unassigned(before,receipt.po),after:unassigned(after,receipt.po)};
    assert.deepEqual(free.before,{'ET-11':20,'CT-08':20});
    assert.deepEqual(free.after,{'ET-11':0,'CT-08':15});
    assert.equal(after.summary.cents.MXN-before.summary.cents.MXN,396875);
    return {before:before.summary,states,after:after.summary,receipt,unassigned:free};
  }finally{
    if(server.listening)await new Promise(resolve=>server.close(resolve));
    ledger.close();
  }
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  console.log(JSON.stringify(await walkthrough(),null,2));

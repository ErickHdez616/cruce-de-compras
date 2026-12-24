import {service} from './server.js';
import {Ledger} from './ledger.js';
import {pending} from '../docs/sample.js';
import {once} from 'node:events';
import assert from 'node:assert/strict';

const ledger=new Ledger(),server=service(ledger);
server.listen(0,'127.0.0.1');
await once(server,'listening');
const url='http://127.0.0.1:'+server.address().port+'/v1/batch';
const first=await fetch(url);
const etag=first.headers.get('etag');
const post=(id,body)=>fetch(url,{method:'POST',headers:{
  'Content-Type':'application/json','If-Match':etag,'Idempotency-Key':id
},body:JSON.stringify(body)});
try{
  const before=await first.json();
  const created=await post('entrance',pending);
  const replay=await post('entrance',pending);
  const other=await post('secondary',pending);
  const changed=await post('entrance',{...pending,ref:'E-099'});
  const states=[created,replay,other,changed].map(r=>r.status);
  assert.deepEqual(states,[201,200,412,409]);
  const after=await (await fetch(url)).json();
  assert.equal(after.version,before.version+1);
  console.log(JSON.stringify({before:before.summary,states,after:after.summary},null,2));
}finally{
  await new Promise(resolve=>server.close(resolve));ledger.close();
}

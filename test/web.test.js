import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {build} from '../src/render.js';
import {initial,project,coverage,transition} from '../docs/state.js';

test('generated markup matches the served file',()=>{
  const html=readFileSync(new URL('../docs/index.html',import.meta.url),'utf8').replaceAll('\r','');
  assert.equal(html,build());
  assert.equal((html.match(/<h1[ >]/g)||[]).length,1);
  assert.equal((html.match(/data-seq=/g)||[]).length,13);
  assert.ok(html.includes('14,281.00')&&html.includes('F-302'));
});
test('all landing page IDs are unique and button names are present',()=>{
  const html=build(),ids=[...html.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length);
  assert.equal(html.includes('<button></button>'),false);
  assert.ok(html.includes('for="qty"'));
});
test('the progress bar expresses coverage of the request, even if the shipment is larger',()=>{
  assert.deepEqual(coverage(20,5),{value:5,max:5,missing:0,label:'Alcanza'});
  assert.equal(coverage(39,40).label,'Falta 1');
  assert.deepEqual(coverage(20,40),{value:20,max:40,missing:20,label:'Faltan 20'});
  for(const [a,b] of [[-1,4],[1,0],[1.1,2]])assert.throws(()=>coverage(a,b));
});
test('each filter chooses a visible record and never changes global totals',()=>{
  for(const [f,size] of Object.entries({ready:4,hold:8,all:13,repeat:1})){
    const s=transition(initial,{type:'filter',value:f});
    const p=project(s);
    assert.equal(p.visible.length,size);
    assert.ok(p.visible.some(r=>r.seq===s.seq));
    assert.equal(p.totals.cents.MXN,1428100);
  }
});
test('changing the quantity explicitly resets the scenario and highlights the affected invoice',()=>{
  const posted=transition(initial,{type:'mode',value:'posted'});
  assert.equal(project(posted).target.status,'ready');
  const changed=transition(posted,{type:'quantity',value:19});
  assert.equal(changed.mode,'original');
  assert.equal(project(transition(changed,{type:'mode',value:'posted'})).target.status,'hold');
  assert.equal(changed.seq,5);
});
test('select, replay, conflict and reset retain deterministic statuses',()=>{
  const posted=transition(initial,{type:'mode',value:'posted'});
  assert.equal(transition(posted,{type:'select',value:6}).seq,6);
  const replay=transition(posted,{type:'mode',value:'replay'});
  assert.equal(project(replay).totals.receiptRepeats,1);
  const conflict=transition(replay,{type:'mode',value:'conflict'});
  assert.equal(project(conflict).target.status,'hold');
  assert.equal(project(conflict).totals.receiptHolds,2);
  assert.deepEqual(transition(conflict,{type:'reset'}),initial);
});
test('bad values cannot create a hidden selection or a fake receipt',()=>{
  for(const command of [
    {type:'select',value:1},{type:'quantity',value:0},{type:'quantity',value:41},
    {type:'quantity',value:2.1},{type:'filter',value:'absent'},{type:'mode',value:'conflict'},
    {type:'mode',value:'err'},{type:'other'}])
    assert.throws(()=>transition(initial,command),RangeError);
});

test('all 640 filter states expose the expected invoices across 4,160 selections',()=>{
  let filters=0,selections=0;
  for(let quantity=1;quantity<=40;quantity++){
    const original=transition(initial,{type:'quantity',value:quantity});
    const posted=transition(original,{type:'mode',value:'posted'});
    const replay=transition(posted,{type:'mode',value:'replay'});
    const conflict=transition(posted,{type:'mode',value:'conflict'});
    for(const state of [original,posted,replay,conflict]){
      const enough=(state===posted||state===replay)&&quantity>=20;
      const ready=enough?[4,5,8,12,16]:[4,8,12,16];
      const all=Array.from({length:13},(_,i)=>i+4);
      const hold=all.filter(seq=>!ready.includes(seq)&&seq!==7);
      for(const [filter,expected] of Object.entries({all,ready,hold,repeat:[7]})){
        const filtered=transition(state,{type:'filter',value:filter});
        const view=project(filtered);
        assert.deepEqual(view.visible.map(r=>r.seq),expected);
        assert.equal(view.totals.cents.MXN,enough?1824975:1428100);
        filters++;
        for(const seq of expected){
          const selected=transition(filtered,{type:'select',value:seq});
          assert.deepEqual(selected,{...filtered,seq});
          assert.equal(project(selected).active.seq,seq);
          selections++;
        }
      }
    }
  }
  assert.deepEqual({filters,selections},{filters:640,selections:4160});
});

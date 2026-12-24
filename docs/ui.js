import {initial,project,coverage,stageLabels,transition,fmt,modes} from './state.js';
import {names} from './sample.js';
import {reasons,nextStep,exactNet} from './engine.js';

const id=key=>document.getElementById(key);
const text=(key,value)=>{id(key).textContent=String(value);};
const el=(tag,cls,content)=>{
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(content!==undefined)node.textContent=content;
  return node;
};
let state={...initial};

function evidence(row){
  const doc=row.doc;
  text('current',`Factura ${doc.ref}`);
  text('facts',`${doc.vendor}  ·  ${doc.po}  ·  ${doc.currency} ${fmt(doc.net)}  ·  #${row.seq}`);
  text('status',stageLabels[row.status]);id('status').className='pill '+row.status;
  const notes=id('issue');notes.className=row.status;notes.replaceChildren();
  const label=doc.lines[0];
  const main=row.reasons[0];
  const mismatch=row.evidence.find(e=>e.requested>e.received-e.allocated);
  let title=reasons[main]||'Importe y cantidades conciliados.';
  let step=nextStep[main]||'Falta el visto bueno de la persona responsable. Este ejercicio no autoriza pagos.';
  switch(main){
    case 'RECEIPT_LIMIT':{
      const due=mismatch.requested-mismatch.received+mismatch.allocated;
      title=`Faltan ${due} ${mismatch.unit} de ${names[mismatch.sku].toLowerCase()}`;
      if(mismatch.unit==='PAQ')title=`Faltan ${due} ${due===1?'paquete':'paquetes'} de etiquetas`;
      if(due===1)title=title.replace('Faltan','Falta');
      step=`Hay ${mismatch.received-mismatch.allocated} disponibles y la factura pide ${mismatch.requested}. Verifica si llegó otra entrega.`;break;
    }
    case 'REPLAY':step=`La fila #${row.first} ya contiene esta factura. La copia queda fuera del neto.`;break;
    case 'PRICE':title=`${label.sku} figura a $${fmt(label.price)}. La orden indica $${fmt(row.evidence[0].price)}.`;break;
    case 'NET':title=`Los renglones suman $${fmt(exactNet(doc.lines))}. El encabezado dice $${fmt(doc.net)}.`;break;
    case 'UNIT':title=`La factura indica ${label.unit}. La orden usa otra unidad.`;break;
  }
  notes.append(el('strong','',title),el('p','',step));
  const body=id('details');body.replaceChildren();
  for(const item of row.evidence){
    const free=item.received-item.allocated;
    const amount=coverage(free,item.requested);
    const wrap=el('article','line');
    const header=el('div','lineHead');
    header.append(el('b','',names[item.sku]+' · '+item.sku),el('span','',item.unit));
    wrap.append(header);
    const numbers=el('div','fields');
    for(const [k,v] of [['Pedido',item.qty],['Recibido',item.received],['Asignado',item.allocated],['Solicita',item.requested]]){
      const pair=el('div');pair.append(el('small','',k),el('strong','',v));numbers.append(pair);
    }
    const track=el('div','tracks');
    const progress=el('progress',amount.missing?'short':'');
    const legend=`${free} libres para ${item.requested} solicitados`;
    progress.max=amount.max;progress.value=amount.value;
    progress.setAttribute('aria-label',legend);track.append(progress);
    const tail=el('div','lineFoot');
    tail.append(el('small','',legend),el('small',amount.missing?'missing':'',amount.label));
    wrap.append(numbers,track,tail,el('small','sources','Entradas · '+(item.receipts.join(' + ')||'ninguna')));
    body.append(wrap);
  }
  if(!row.evidence.length){
    body.append(el('h3','','Renglones de la factura'));
    for(const l of doc.lines)body.append(el('p','line',`${l.sku} · ${l.qty} ${l.unit} × $${fmt(l.price)}`));
  }
  text('raw',JSON.stringify({documento:doc,alertas:row.reasons,comparacion:row.evidence},null,2));
}

function render(){
  const v=project(state),n=v.totals;
  for(const k of ['ready','hold','repeat'])text(k,n[k]);
  text('net','$'+fmt(n.cents.MXN||0));
  text('count',v.visible.length+' de '+n.invoices);
  document.querySelectorAll('[data-filter]').forEach(b=>{
    b.setAttribute('aria-pressed',String(b.dataset.filter===state.filter));
  });
  const keys=new Set(v.visible.map(r=>r.seq));
  for(const row of v.all){
    const ticket=document.querySelector('[data-seq="'+row.seq+'"]');
    ticket.hidden=!keys.has(row.seq);
    ticket.setAttribute('aria-pressed',String(v.active?.seq===row.seq));
    const pill=ticket.querySelector('.pill');
    pill.className='pill '+row.status;
    pill.textContent=stageLabels[row.status];
  }
  if(v.active)evidence(v.active);
  id('qty').value=state.quantity;
  text('selected',state.quantity);
  id('post').disabled=state.mode==='posted';
  id('replay').disabled=state.mode==='original'||state.mode==='replay';
  id('conflict').disabled=state.mode==='original'||state.mode==='conflict';
  text('notice',modes[state.mode]+` F-302 queda con ${v.available} paquetes disponibles de los 40 requeridos.`);
  for(const p of v.report.positions){
    const cells=id('p-'+p.po+'-'+p.sku).cells;
    [p.received,p.allocated,p.received-p.allocated].forEach((x,i)=>{cells[i+5].textContent=x;});
  }
}
function act(type,value){
  state=transition(state,{type,value});
  if(type!=='select')id('queue').scrollTop=0;
  if(type!=='quantity')document.querySelector('.source').open=false;
  render();
}
for(const [button,mode] of [['post','posted'],['replay','replay'],['conflict','conflict']])
  id(button).addEventListener('click',()=>act('mode',mode));
id('reset').addEventListener('click',()=>act('reset'));
id('qty').addEventListener('input',e=>act('quantity',Number(e.target.value)));
document.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>act('filter',b.dataset.filter)));
document.querySelectorAll('[data-seq]').forEach(b=>b.addEventListener('click',()=>act('select',Number(b.dataset.seq))));
id('download').addEventListener('click',()=>{
  const result=project(state);
  const value={kind:'synthetic-demo',scenario:state,totals:result.totals,report:result.report};
  const file=new Blob([JSON.stringify(value,null,2)+'\n'],{type:'application/json'});
  const url=URL.createObjectURL(file);
  const anchor=el('a');anchor.href=url;anchor.download='revision-'+state.mode+'-'+state.quantity+'.json';
  anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
render();

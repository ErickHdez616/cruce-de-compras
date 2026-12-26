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
  let step=nextStep[main]||'La factura cuadra. Queda pendiente la autorización de pago.';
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
    const wrap=el('details','line');wrap.open=body.childElementCount===0;
    const header=el('summary','lineHead');
    header.append(el('b','',names[item.sku]),el('span','partCode',item.sku+' · '+item.unit),el('span',amount.missing?'missing':'clear',amount.label));
    wrap.append(header);
    const numbers=el('div','fields');
    for(const [k,v,hint] of [
      ['Orden',item.qty,'Pedido'],
      ['Entrada',item.received,item.allocated+' asignados'],
      ['Factura',item.requested,free+' disponibles']
    ]){
      const pair=el('div');
      pair.append(el('small','',k),el('strong','',v),el('small','',hint));numbers.append(pair);
    }
    const track=el('div','tracks');
    const progress=el('progress',amount.missing?'short':'');
    const legend=`${amount.value} de ${item.requested} con respaldo`;
    progress.max=amount.max;progress.value=amount.value;
    progress.setAttribute('aria-label',legend);track.append(progress);
    const tail=el('div','lineFoot');
    tail.append(el('small','',legend),el('small','sources','Entradas · '+(item.receipts.join(' + ')||'ninguna')));
    wrap.append(numbers,track,tail);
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
  const required=v.target.evidence[0].requested;
  const missing=Math.max(0,required-v.available);
  const booked=state.mode!=='original';
  const subject=missing===1?'Falta 1':'Faltan '+missing;
  text('dockTop',missing?subject:'Factura');
  text('dockBottom',missing?(missing===1?'paquete':'paquetes'):'cubierta');
  const info=missing?
    'F-302 tiene '+v.available+' de los '+required+' paquetes de etiquetas.' :
    'F-302 ya suma $'+fmt(v.target.doc.net)+' MXN al total conciliado.';
  text('dockStatus',state.mode==='conflict'?'Dos cantidades para E-032. Ambas entradas quedaron fuera.':
    booked?info:'F-302 pide '+required+' paquetes de etiquetas. Hay '+v.available+' disponibles.');
  id('anden').dataset.status=!booked?'open':missing?'short':'ready';
  text('dockAction',booked?'Deshacer entrada':'Registrar '+state.quantity+(state.quantity===1?' paquete':' paquetes'));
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
  const revised=state.quantity===1?2:state.quantity-1;
  text('conflict',`Registrar E-032 con ${revised} ${revised===1?'paquete':'paquetes'}`);
  id('post').disabled=state.mode==='posted';
  id('replay').disabled=state.mode==='original'||state.mode==='replay';
  id('conflict').disabled=state.mode==='original'||state.mode==='conflict';
  const message=state.mode==='conflict'
    ? `E-032 indicaba ${state.quantity} ${state.quantity===1?'paquete':'paquetes'}. La segunda versión indica ${revised}. Se excluyeron ambas versiones.`
    : modes[state.mode];
  text('notice',message+ (v.available>=40 ? ' F-302 queda conciliada.' : ` F-302 tiene respaldo para ${v.available} de 40 paquetes.`));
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
const toggleMenu=expand=>id('navAction').setAttribute('aria-expanded',String(expand));
id('navAction').onclick=()=>toggleMenu(id('navAction').getAttribute('aria-expanded')!=='true');
id('sections').onclick=()=>toggleMenu(false);
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&id('navAction').getAttribute('aria-expanded')==='true'){
    toggleMenu(false);
    id('navAction').focus();
  }
});
document.addEventListener('click',e=>{if(!e.target.closest('.bar'))toggleMenu(false);});
document.addEventListener('focusin',e=>{if(!e.target.closest('.bar'))toggleMenu(false);});
id('dockAction').addEventListener('click',()=>state.mode==='original'?act('mode','posted'):act('quantity',state.quantity));
id('reset').addEventListener('click',()=>act('reset'));
id('qty').addEventListener('input',e=>act('quantity',Number(e.target.value)));
document.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>act('filter',b.dataset.filter)));
document.querySelectorAll('[data-seq]').forEach(b=>b.addEventListener('click',()=>{act('select',Number(b.dataset.seq));if(matchMedia('(max-width: 999px)').matches){id('current').tabIndex=-1;id('current').focus({preventScroll:true});document.querySelector('.evidence').scrollIntoView({block:'start'});}else if(id('current').getBoundingClientRect().top<0){id('current').scrollIntoView({block:'nearest'});}}));
id('download').addEventListener('click',()=>{
  const result=project(state);
  const value={kind:'purchase-reconciliation',source:'generated-ledger',scenario:state,totals:result.totals,report:result.report};
  const file=new Blob([JSON.stringify(value,null,2)+'\n'],{type:'application/json'});
  const url=URL.createObjectURL(file);
  const anchor=el('a');anchor.href=url;anchor.download='revision-'+state.mode+'-'+state.quantity+'.json';
  anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
render();

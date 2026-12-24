import {reconcile,summary} from './engine.js';
import {orders,seed,extra} from './sample.js';

export const initial=Object.freeze({quantity:20,mode:'original',filter:'all',seq:5});
export const stageLabels=Object.freeze({ready:'Cuadra',hold:'Revisar',repeat:'Copia'});
export const modes=Object.freeze({
  original:'La entrada aún no se suma al lote.',
  posted:'Se volvió a conciliar el lote con una entrada nueva.',
  replay:'Dos copias idénticas de E-032 cuentan una vez.',
  conflict:'E-032 tiene dos cantidades distintas. Se aislaron ambas.'
});
export const filters=Object.freeze({all:'Todas',hold:'Revisar',ready:'Cuadran',repeat:'Copias'});
export const fmt=cents=>(cents/100).toLocaleString('es-MX',{minimumFractionDigits:2,maximumFractionDigits:2});

export function coverage(free,requested) {
  if(!Number.isSafeInteger(free)||free<0||!Number.isSafeInteger(requested)||requested<=0)
    throw new RangeError('coverage');
  const missing=Math.max(0,requested-free);
  return {value:Math.min(free,requested),max:requested,missing,
    label:missing===0?'Alcanza':missing===1?'Falta 1':'Faltan '+missing};
}

export function project(state){
  if(!Object.hasOwn(modes,state.mode)||!Object.hasOwn(filters,state.filter)||
     !Number.isSafeInteger(state.quantity)||state.quantity<1||state.quantity>40)throw new RangeError('scenario');
  const events=[...seed];
  if(state.mode!=='original')events.push(extra('E-032',state.quantity));
  if(state.mode==='replay')events.push(extra('E-032',state.quantity));
  if(state.mode==='conflict')events.push(extra('E-032',state.quantity===1?2:state.quantity-1));
  const report=reconcile(orders,events);
  const all=report.rows.filter(r=>r.doc.kind==='invoice');
  const visible=all.filter(r=>state.filter==='all'||r.status===state.filter);
  const active=visible.find(row=>row.seq===state.seq)||visible[0]||null;
  const target=all.find(r=>r.seq===5);
  const available=target.evidence[0].received-target.evidence[0].allocated;
  return {report,totals:summary(report),all,active,target,visible,available};
}

export function transition(state,action){
  let next=state;
  switch(action.type){
    case 'reset':return {...initial};
    case 'mode':
      if(state.mode==='original'&&['replay','conflict'].includes(action.value))throw new RangeError('post first');
      next={...state,mode:action.value,seq:5,filter:'all'};break;
    case 'filter':next={...state,filter:action.value};break;
    case 'select':
      if(!project(state).visible.some(r=>r.seq===action.value))throw new RangeError('hidden');
      next={...state,seq:action.value};break;
    case 'quantity':next={...state,quantity:action.value,mode:'original',seq:5,filter:'all'};break;
    default:throw new RangeError('action');
  }
  return {...next,seq:project(next).active?.seq||null};
}

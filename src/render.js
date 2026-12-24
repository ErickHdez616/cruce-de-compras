import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {project,initial,filters,fmt,stageLabels,modes} from '../docs/state.js';
import {orders,names} from '../docs/sample.js';

const tx=(tag,className,text)=>h(tag,{className},text);
const button=(id,text,extra={})=>h('button',{type:'button',id,...extra},text);
function Header(){
  return h('header',null,h('div',{className:'rail bar'},
    h('a',{className:'home',href:'#lote'},h('span',{'aria-hidden':'true',className:'mark'},'≋'),'Cruce de compras'),
    h('nav',{'aria-label':'Secciones'},h('a',{href:'#entrada'},'Simular recepción'),h('a',{href:'#base'},'Órdenes'),h('a',{href:'#reglas'},'Reglas')),
    tx('span','tag','Datos ficticios')));
}
function Counter({id,label,value,hint}){
  return h('div',{className:'kpi'},h('dt',null,label),h('dd',{id},value),h('dd',{className:'hint'},hint));
}
function Metrics({totals:t}){
  return h('dl',{className:'numbers'},
    h(Counter,{id:'ready',label:'Cruce completo',value:t.ready,hint:'Pasan a revisión final'}),
    h(Counter,{id:'hold',label:'Con diferencias',value:t.hold,hint:'Requieren aclaración'}),
    h(Counter,{id:'repeat',label:'Copias idénticas',value:t.repeat,hint:'Excluidas del cálculo'}),
    h(Counter,{id:'net',label:'Neto que cuadra · MXN',value:'$'+fmt(t.cents.MXN),hint:'Importe provisional sin impuestos'}));
}
function Invoice({row:r,active}){
  return h('button',{className:'ticket',type:'button','data-seq':r.seq,'aria-pressed':r.seq===active.seq},
    h('span',null,h('strong',null,r.doc.ref),h('small',null,r.doc.po+' · #'+r.seq)),
    h('span',{className:'money'},'$'+fmt(r.doc.net)),h('span',{className:'pill '+r.status},stageLabels[r.status]));
}
function Queue({view}){
  return h('section',{className:'panel list','aria-labelledby':'queueTitle'},
    h('div',{className:'panelHead'},h('h2',{id:'queueTitle'},'Facturas'),h('span',{id:'count'},'13 registros')),
    h('div',{className:'filters',role:'group','aria-label':'Filtrar por resultado'},
      Object.entries(filters).map(([id,name])=>button('f-'+id,name,{key:id,'data-filter':id,'aria-pressed':id==='all'}))),
    h('div',{className:'scroll',id:'queue',role:'region','aria-label':'Resultados del lote',tabIndex:0},
      view.all.map(r=>h(Invoice,{key:r.seq,row:r,active:view.active}))));
}
function Receiving(){
  return h('section',{className:'panel incoming',id:'entrada','aria-labelledby':'enterTitle'},
    h('div',{className:'panelHead'},h('h2',{id:'enterTitle'},'Simular una entrega'),tx('span','ref','E-032')),
    h('p',null,'Recibe paquetes de etiquetas para la orden OC-421 y observa qué cambia en F-302.'),
    h('div',{className:'slider'},h('label',{htmlFor:'qty'},'Paquetes recibidos'),h('output',{id:'selected',htmlFor:'qty'},String(initial.quantity))),
    h('input',{id:'qty',type:'range',min:1,max:40,step:1,defaultValue:initial.quantity}),
    h('div',{className:'range'},h('span',null,'1'),h('span',null,'40')),
    h('div',{className:'actions'},button('post','Sumar entrada',{className:'solid'}),button('reset','Reiniciar')),
    h('div',{className:'actions tests'},button('replay','Repetir folio',{disabled:true}),button('conflict','Cambiar cantidad con el mismo folio',{disabled:true})),
    h('p',{id:'notice',role:'status','aria-live':'polite'},modes.original));
}
function Inspector(){
  return h('section',{className:'panel evidence','aria-labelledby':'current'},
    h('div',{className:'panelHead'},tx('span','eyebrow','Cruce por documento'),h('span',{id:'status',className:'pill hold'},'Revisar')),
    h('h2',{id:'current'},'Factura F-302'),
    h('p',{className:'facts',id:'facts'},'PV-03 · OC-421 · MXN 3,968.75'),
    h('div',{id:'issue',role:'status','aria-live':'polite'}),
    h('div',{id:'details'}),
    h('details',{className:'source'},h('summary',null,'Renglones originales y evidencia'),h('pre',{id:'raw'})));
}
function Catalogue(){
  return h('details',{id:'base',className:'explain',open:true},
    h('summary',null,'Órdenes de compra y saldos del escenario'),
    h('div',{className:'tablewrap',role:'region','aria-label':'Saldos por clave',tabIndex:0},
      h('table',null,
        h('caption',null,'Unidades del pedido. Precios en MXN, sin impuestos.'),
        h('thead',null,h('tr',null,['Orden','Artículo','Unidad','Precio','Pedido','Recibido','Asignado','Libre'].map(v=>h('th',{key:v,scope:'col'},v)))),
        h('tbody',null,orders.flatMap(o=>o.lines.map(l=>h('tr',{key:o.po+l.sku,id:'p-'+o.po+'-'+l.sku},
          h('th',{scope:'row'},o.po),h('td',null,l.sku+' · '+names[l.sku]),h('td',null,l.unit),h('td',null,'$'+fmt(l.price)),
          h('td',null,l.qty),h('td',null,'—'),h('td',null,'—'),h('td',null,'—'))))))));
}
function Rules(){
  return h('section',{className:'explain',id:'reglas'},
    h('h2',null,'Qué resuelve el cruce'),
    h('div',{className:'rules'},
      h('p',null,h('b',null,'01 · Compra'),'Se exige la misma orden, moneda, clave, proveedor, unidad y precio sin tolerancia. Cada importe está expresado en centavos.'),
      h('p',null,h('b',null,'02 · Almacén'),'Se suman entradas aceptadas. Una entrada que rebasa el pedido se aparta completa. Un folio con dos contenidos distintos se aísla en todas sus versiones.'),
      h('p',null,h('b',null,'03 · Revisión'),'El lote se vuelve a calcular por orden de registro. Una factura con diferencias no consume existencias. Toda coincidencia queda pendiente de revisión humana.')),
    h('p',{className:'hint'},'Simulación local sin datos reales, pagos ni conexión a un sistema de almacén. Al recargar se restaura el ejemplo.'));
}
export function build(){
  const view=project(initial);
  const page=h('html',{lang:'es-MX'},h('head',null,
    h('meta',{charSet:'utf-8'}),h('meta',{name:'viewport',content:'width=device-width, initial-scale=1'}),
    h('meta',{name:'description',content:'Compara órdenes, entradas de almacén y facturas en un lote ficticio con folios repetidos, precios y entregas parciales.'}),
    h('meta',{name:'referrer',content:'no-referrer'}),
    h('meta',{httpEquiv:'Content-Security-Policy',content:"default-src 'self'; object-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none'"}),
    h('title',null,'Cruce de compras · Laboratorio de conciliación'),
    h('link',{rel:'stylesheet',href:'app.css'}),h('script',{type:'module',src:'ui.js'})),
    h('body',null,h('a',{className:'skip',href:'#entrada'},'Ir a la simulación'),h(Header),
      h('main',{className:'rail',id:'lote'},
        h('section',{className:'cover'},
          h('div',null,tx('span','eyebrow','Almacén central  /  Lote 016'),
            h('h1',null,'Orden, entrada y factura'),h('p',null,'Revisa las diferencias antes de entregar el lote a contabilidad.')),
          button('download','Exportar revisión ↓')),
        h('noscript',null,'Activa JavaScript para ver el detalle de los documentos y simular una recepción.'),
        h(Metrics,{totals:view.totals}),
        h('div',{className:'board'},h(Queue,{view}),h(Inspector),h(Receiving)),
        h(Catalogue),h(Rules)),
      h('footer',{className:'rail'},h('p',null,'Demostración de escritorio y móvil · Sin pagos'),h('a',{href:'https://github.com/ErickHdez616/cruce-de-compras'},'Código, API local y pruebas ↗'))));
  return '<!doctype html>\n'+renderToStaticMarkup(page)+'\n';
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  writeFileSync(new URL('../docs/index.html',import.meta.url),build());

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
    h('a',{className:'home',href:'#anden'},h('svg',{className:'mark',viewBox:'0 0 32 32',width:'30',height:'30','aria-hidden':'true'},
      h('path',{fill:'currentColor',d:'M1 8 16 1l15 7-7 3.4L9 4.4 7 5.4l15 7L16 15zM1 10l14 6.7v14L1 24zm16 6.7 6-3v6l3-1.5v-6l5-2.2v14l-14 6.7z'})),'Cruce de compras'),
    button('navAction','Menú',{'aria-expanded':'false','aria-controls':'sections'}),
    h('nav',{id:'sections','aria-label':'Secciones'},h('a',{href:'#lote'},'Lote'),h('a',{href:'#queueTitle'},'Facturas'),h('a',{href:'#entrada'},'Recepción'),h('a',{href:'#base'},'Órdenes'),h('a',{href:'#reglas'},'Reglas'))));
}
function Dock(){
  return h('div',{className:'dock',id:'anden'},
    h(Header),
    h('div',{className:'rail dockBody'},
      h('div',{className:'dockAction'},
        h('h1',{id:'dockTitle'},h('span',{id:'dockTop'},'Faltan 20'),h('span',{id:'dockBottom'},'paquetes')),
        h('p',{id:'dockStatus',role:'status','aria-live':'polite'},'F-302 pide 40 paquetes de etiquetas. Hay 20 disponibles.'),
        button('dockAction','Registrar 20 paquetes',{className:'dispatch'})),
      h('div',{className:'cargo','aria-hidden':'true'},
        h('img',{src:'etiquetas.svg',width:1020,height:958,alt:'',decoding:'sync',fetchPriority:'high'}),
        h('svg',{className:'complete',viewBox:'0 0 120 120'},
          h('circle',{cx:60,cy:60,r:53}),h('path',{d:'M31 58l21 22 37-44',fill:'none',stroke:'white',strokeWidth:13})))));
}
function Counter({id,label,value,hint}){
  return h('div',{className:'kpi'},h('dt',null,label),h('dd',{id},value),h('dd',{className:'hint'},hint));
}
function Metrics({totals:t}){
  return h('dl',{className:'numbers'},
    h(Counter,{id:'ready',label:'Conciliadas',value:t.ready,hint:'Listas para revisión final'}),
    h(Counter,{id:'hold',label:'Con diferencias',value:t.hold,hint:'Pendientes de aclarar'}),
    h(Counter,{id:'repeat',label:'Copias',value:t.repeat,hint:'Excluidas del cálculo'}),
    h(Counter,{id:'net',label:'Neto conciliado · MXN',value:'$'+fmt(t.cents.MXN),hint:'Antes de impuestos'}));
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
    h('div',{className:'panelHead'},h('h2',{id:'enterTitle'},'Entrada de almacén'),tx('span','ref','E-032')),
    h('p',null,'Etiquetas ET-11 de la orden OC-421. La recepción se coteja con F-302.'),
    h('div',{className:'slider'},h('label',{htmlFor:'qty'},'Paquetes recibidos'),h('output',{id:'selected',htmlFor:'qty'},String(initial.quantity))),
    h('input',{id:'qty',type:'range',min:1,max:40,step:1,defaultValue:initial.quantity}),
    h('div',{className:'range'},h('span',null,'1'),h('span',null,'40')),
    h('div',{className:'actions'},button('post','Registrar entrada',{className:'solid'}),button('reset','Restaurar')),
    h('div',{className:'actions tests'},button('replay','Reenviar E-032',{disabled:true}),button('conflict','Registrar E-032 con 19 paquetes',{disabled:true})),
    h('p',{id:'notice',role:'status','aria-live':'polite'},modes.original));
}
function Inspector(){
  return h('section',{className:'panel evidence','aria-labelledby':'current'},
    h('div',{className:'panelHead'},tx('span','eyebrow','Conciliación'),h('span',{id:'status',className:'pill hold'},'Revisar')),
    h('h2',{id:'current'},'Factura F-302'),
    h('p',{className:'facts',id:'facts'},'PV-03 · OC-421 · MXN 3,968.75'),
    h('div',{id:'issue',role:'status','aria-live':'polite'}),
    h('div',{id:'details'}),
    h('details',{className:'source'},h('summary',null,'Ver el documento y sus referencias'),h('pre',{id:'raw'})));
}
function Catalogue(){
  return h('details',{id:'base',className:'explain',open:true},
    h('summary',null,'Órdenes y saldo por artículo'),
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
    h('h2',null,'Cómo concilio el lote'),
    h('div',{className:'rules'},
      h('p',null,h('b',null,'Compra'),'Se exige la misma orden, moneda, clave, proveedor, unidad y precio sin tolerancia. Cada importe está expresado en centavos.'),
      h('p',null,h('b',null,'Almacén'),'Se suman entradas aceptadas. Una entrada que rebasa el pedido se aparta completa. Un folio con dos contenidos distintos se aísla en todas sus versiones.'),
      h('p',null,h('b',null,'Revisión'),'El lote se vuelve a calcular por orden de registro. Una factura con diferencias no consume existencias. Toda coincidencia queda pendiente de revisión humana.')),
    h('p',{className:'hint'},'Generé tres órdenes, cinco artículos y trece registros de facturas para comparar entregas parciales. Las entradas se mantienen hasta recargar la página. El dictamen contable queda a cargo de quien autoriza el pago.'));
}
export function build(){
  const view=project(initial);
  const page=h('html',{lang:'es-MX'},h('head',null,
    h('meta',{charSet:'utf-8'}),h('meta',{name:'viewport',content:'width=device-width, initial-scale=1'}),
    h('meta',{name:'description',content:'Conciliación de compras por partida. Separa facturas con faltantes, importes distintos y folios repetidos antes del cierre.'}),
    h('meta',{name:'referrer',content:'no-referrer'}),
    h('meta',{httpEquiv:'Content-Security-Policy',content:"default-src 'self'; object-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none'"}),
    h('title',null,'Cruce de compras · Recepción y facturas'),
    h('link',{rel:'stylesheet',href:'app.css'}),h('script',{type:'module',src:'ui.js'})),
    h('body',null,h('a',{className:'skip',href:'#entrada'},'Ir a la recepción'),h(Dock),
      h('main',{className:'rail',id:'lote'},
        h('section',{className:'cover'},
          h('h2',null,'Orden, entrada y factura'),
          button('download','Exportar revisión')),
        h('noscript',null,'Activa JavaScript para consultar las partidas y registrar entregas.'),
        h(Metrics,{totals:view.totals}),
        h('div',{className:'board'},h(Inspector),h(Receiving),h(Queue,{view})),
        h(Catalogue),h(Rules)),
      h('footer',{className:'rail'},h('p',null,'Cruce de compras · Erick Hernández'),h('a',{href:'https://github.com/ErickHdez616/cruce-de-compras'},'Código y documentación'))));
  return '<!doctype html>\n'+renderToStaticMarkup(page)+'\n';
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  writeFileSync(new URL('../docs/index.html',import.meta.url),build());

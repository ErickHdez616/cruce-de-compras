// Entirely fictional. Quantity is a whole number of order units.
import {exactNet} from './engine.js';
export const orders=[
  {po:'OC-421',vendor:'PV-03',currency:'MXN',lines:[
    {sku:'ET-11',unit:'PAQ',qty:120,price:9650},
    {sku:'CT-08',unit:'PZA',qty:40,price:2175}
  ]},
  {po:'OC-422',vendor:'PV-07',currency:'MXN',lines:[
    {sku:'CJ-19',unit:'PZA',qty:200,price:1120},
    {sku:'FN-04',unit:'PZA',qty:300,price:695}
  ]},
  {po:'OC-423',vendor:'PV-09',currency:'MXN',lines:[
    {sku:'CB-41',unit:'ROL',qty:24,price:38500}
  ]}
];
export const names={'ET-11':'Etiquetas','CT-08':'Cinta de papel','CJ-19':'Caja plegable','FN-04':'Funda de tela','CB-41':'Cordón'};
function receipt(ref,idx,qty){
  const {po,vendor,lines}=orders[idx];
  return {kind:'receipt',vendor,ref,po,lines:qty.map((q,i)=>({sku:lines[i].sku,unit:lines[i].unit,qty:q})).filter(l=>l.qty)};
}
function bill(ref,idx,qty){
  const {po,vendor,currency,lines}=orders[idx];
  const detail=qty.map((q,i)=>({...lines[i],qty:q})).filter(r=>r.qty);
  return {kind:'invoice',vendor,ref,po,currency,net:exactNet(detail),lines:detail};
}
const priceDiff=bill('F-303',0,[10,2]);
priceDiff.lines[0].price+=1;
priceDiff.net=exactNet(priceDiff.lines);
const unitDiff=bill('F-406',1,[10]);
unitDiff.lines[0].unit='CAJA';
const changed=bill('F-512',2,[7]);
export const pending=receipt('E-032',0,[40,10]);
export const first=receipt('E-031',0,[80,30]);
export const seed=[
  first,receipt('E-040',1,[200,180]),receipt('E-050',2,[24]),
  bill('F-301',0,[60,10]),
  bill('F-302',0,[40,5]),
  priceDiff,
  bill('F-301',0,[60,10]),
  bill('F-405',1,[125,140]),unitDiff,
  {...bill('F-407',1,[15,10]),net:23690},
  bill('F-408',1,[100,10]),
  bill('F-511',2,[15]),
  changed,bill('F-512',2,[6]),
  {...bill('F-514',2,[1]),po:'OC-099'},
  bill('F-409',1,[5,10])
];
export function extra(ref,quantity){
  return receipt(ref,0,[quantity,0]);
}

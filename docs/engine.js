// Pure batch reconciliation. Amounts are integer cents. No payments or inventory writes.
const ident=/^[A-Z0-9][A-Z0-9-]{0,23}$/;
const currency=/^[A-Z]{3}$/;
const positive=(v,max)=>Number.isSafeInteger(v)&&v>0&&v<=max;
const hasCode=v=>typeof v==='string'&&ident.test(v);

function keysOnly(d,allowed) {
  return d && typeof d==='object' && !Array.isArray(d) &&
    Object.keys(d).length===allowed.length && allowed.every(k=>Object.hasOwn(d,k));
}
export class DataError extends Error {}

// Normalize key order; a change in the order of rows is deliberately a new payload.
export function normalize(input) {
  const receipt=input?.kind==='receipt';
  const fields=receipt?['kind','vendor','ref','po','lines']:['kind','vendor','ref','po','lines','currency','net'];
  if(!keysOnly(input,fields)||!['receipt','invoice'].includes(input.kind)||
     ![input.ref,input.po,input.vendor].every(hasCode)||
     !Array.isArray(input.lines)||!positive(input.lines.length,40))
    throw new DataError('Documento incompleto o identificador inválido.');
  const {kind,vendor,ref,po}=input;
  const lines=Array.from(input.lines,row=>{
    if(!keysOnly(row,receipt?['sku','unit','qty']:['sku','unit','qty','price'])||
      !hasCode(row.sku)||!hasCode(row.unit)||!positive(row.qty,100000))
      throw new DataError('Renglón inválido. Usa unidades enteras positivas.');
    const {sku,unit,qty}=row;
    if(receipt)return {sku,unit,qty};
    if(!positive(row.price,10000000))throw new DataError('Precio fuera de escala.');
    return {sku,unit,qty,price:row.price};
  });
  const out={kind,vendor,ref,po,lines};
  if(receipt)return out;
  if(typeof input.currency!=='string'||!currency.test(input.currency)||!positive(input.net,40000000000000))
    throw new DataError('Importe o moneda inválidos.');
  return {...out,currency:input.currency,net:input.net};
}

const key=doc=>[doc.kind,doc.vendor,doc.ref].join('/');
export const exactNet=lines=>lines.reduce((total,line)=>total+line.qty*line.price,0);
export const reasons=Object.freeze({
  REPLAY:'Reintento idéntico. Se considera solo la primera copia.',
  COLLISION:'Hay versiones distintas bajo el mismo folio. Aislar todas.',
  NO_ORDER:'La orden no existe en el catálogo.',
  SUPPLIER:'El proveedor difiere de la orden.',
  CURRENCY:'La moneda difiere de la orden.',
  NET:'El neto escrito difiere de la suma de renglones.',
  ITEM:'El artículo no figura en esta orden.',
  UNIT:'La unidad no coincide. Se necesita equivalencia autorizada.',
  PRICE:'El precio unitario difiere incluso en centavos.',
  ORDER_LIMIT:'La cantidad acumulada rebasa el pedido.',
  RECEIPT_LIMIT:'La cantidad acumulada rebasa lo recibido.',
  INBOUND_LIMIT:'La recepción rebasaría lo pedido. Revisar el documento completo.'
});
export const nextStep=Object.freeze({
  REPLAY:'Conservar una sola entrega en el historial.',
  COLLISION:'Pedir al responsable la versión vigente y un folio distinto para una corrección.',
  NO_ORDER:'Localizar la orden original y validar su folio.',
  SUPPLIER:'Confirmar el proveedor con compras.',
  CURRENCY:'Confirmar moneda sin aplicar un tipo de cambio implícito.',
  NET:'Recalcular el subtotal con el documento fuente.',
  ITEM:'Validar la clave de catálogo y el pedido.',
  UNIT:'Confirmar el empaque sin convertir cajas en piezas por intuición.',
  PRICE:'Pedir una corrección o la orden de cambio correspondiente.',
  ORDER_LIMIT:'Revisar cantidades ya asignadas y pedir la ampliación documentada si corresponde.',
  RECEIPT_LIMIT:'Esperar la entrega faltante y verificar la entrada en almacén.',
  INBOUND_LIMIT:'Recontar la mercancía y cotejar las entradas previas.'
});

function loadOrders(orders) {
  if(!Array.isArray(orders)||orders.length>500)throw new DataError('Catálogo inválido.');
  const map=new Map();
  for(const o of orders){
    if(!keysOnly(o,['po','vendor','currency','lines'])||!hasCode(o.po)||!hasCode(o.vendor)||
       typeof o.currency!=='string'||!currency.test(o.currency)||map.has(o.po)||
       !Array.isArray(o.lines)||!positive(o.lines.length,40))
      throw new DataError('Orden inválida o repetida.');
    const items=new Map();
    for(const row of o.lines){
      if(!keysOnly(row,['sku','unit','qty','price'])||!hasCode(row.sku)||!hasCode(row.unit)||
         !positive(row.price,10000000)||!positive(row.qty,100000)||items.has(row.sku))
        throw new DataError('Clave inválida o repetida en una orden.');
      items.set(row.sku,{...row,po:o.po,received:0,allocated:0,receipts:[]});
    }
    map.set(o.po,{...o,items});
  }
  return map;
}

export function reconcile(orders,events) {
  const book=loadOrders(orders);
  if(!Array.isArray(events)||events.length>5000)throw new DataError('Lote fuera de escala.');
  const docs=Array.from(events,normalize);
  const groups=new Map();
  for(const [index,doc] of docs.entries()){
    const id=key(doc);
    if(!groups.has(id))groups.set(id,{first:index,payloads:new Set()});
    groups.get(id).payloads.add(JSON.stringify(doc));
  }
  const rows=[];
  // Receipts first, then invoices in ledger order. Every pass is provisional.
  for(const kind of ['receipt','invoice']){
    for(const [index,d] of docs.entries()){
      if(d.kind!==kind)continue;
      const group=groups.get(key(d));
      const row={seq:index+1,doc:d,status:'hold',reasons:[],evidence:[],first:group.first+1};
      rows.push(row);
      if(group.payloads.size>1){row.reasons.push('COLLISION');continue;}
      if(group.first!==index){row.status='repeat';row.reasons.push('REPLAY');continue;}
      const o=book.get(d.po);
      if(!o){row.reasons.push('NO_ORDER');continue;}
      const flags=new Set(),totals=new Map();
      const invoice=kind==='invoice';
      if(d.vendor!==o.vendor)flags.add('SUPPLIER');
      if(invoice&&d.currency!==o.currency)flags.add('CURRENCY');
      if(invoice&&exactNet(d.lines)!==d.net)flags.add('NET');
      for(const line of d.lines){
        const item=o.items.get(line.sku);
        if(!item){flags.add('ITEM');continue;}
        if(item.unit!==line.unit){flags.add('UNIT');continue;}
        if(invoice&&item.price!==line.price)flags.add('PRICE');
        totals.set(line.sku,(totals.get(line.sku)||0)+line.qty);
      }
      for(const [sku,requested] of totals){
        const item=o.items.get(sku);
        const {qty,received,allocated,unit,price}=item;
        row.evidence.push({sku,qty,received,allocated,requested,unit,price,receipts:[...item.receipts]});
        if(!invoice && received+requested>qty)flags.add('INBOUND_LIMIT');
        if(invoice && allocated+requested>qty)flags.add('ORDER_LIMIT');
        if(invoice && allocated+requested>received)flags.add('RECEIPT_LIMIT');
      }
      if(flags.size){row.reasons=[...flags];continue;}
      row.status=invoice?'ready':'counted';
      for(const [sku,amount] of totals){
        const item=o.items.get(sku);
        if(invoice)item.allocated+=amount;
        else {item.received+=amount;item.receipts.push(d.ref);}
      }
    }
  }
  const positions=[...book.values()].flatMap(o=>[...o.items.values()]);
  return {rows:rows.sort((a,b)=>a.seq-b.seq),positions,version:events.length};
}

export function summary(report) {
  const out={receipts:0,receiptHolds:0,receiptRepeats:0,invoices:0,ready:0,hold:0,repeat:0,cents:{}};
  for(const {doc,status} of report.rows){
    if(doc.kind==='receipt'){
      out.receipts++;
      if(status==='hold')out.receiptHolds++;
      if(status==='repeat')out.receiptRepeats++;
      continue;
    }
    out.invoices++;
    out[status]++;
    if(status==='ready'){
      // A sum in different currencies would be misleading. Refuse unsafe totals.
      const next=(out.cents[doc.currency]||0)+doc.net;
      if(!Number.isSafeInteger(next))throw new DataError('Dividir el lote para sumar con precisión.');
      out.cents[doc.currency]=next;
    }
  }
  return out;
}

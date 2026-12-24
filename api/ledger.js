import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {normalize,reconcile,summary,DataError} from '../docs/engine.js';
import {orders as defaultOrders,seed} from '../docs/sample.js';

const schema=readFileSync(new URL('schema.sql',import.meta.url),'utf8');
export class RequestError extends Error {
  constructor(status,message){super(message);this.status=status;}
}

export class Ledger {
  #db;
  #catalog;
  constructor(path=':memory:',catalog=defaultOrders,initial=seed){
    if(!Array.isArray(initial))throw new DataError('Se esperaba una lista de documentos.');
    reconcile(catalog,[]);
    this.#catalog=structuredClone(catalog);
    this.#db=new DatabaseSync(path);
    try{
      this.#db.exec(schema);
      this.#transaction(()=>{
        const saved=this.#db.prepare('SELECT catalog FROM config WHERE singleton=1').get();
        const cat=JSON.stringify(this.#catalog);
        if(saved && saved.catalog!==cat)throw new DataError('El archivo pertenece a otro catálogo.');
        if(!saved){
          this.#db.prepare('INSERT INTO config VALUES (1,?)').run(cat);
          const put=this.#db.prepare('INSERT INTO documents(request_id,payload) VALUES(?,?)');
          initial.forEach((doc,i)=>put.run('SEED/'+i,JSON.stringify(normalize(doc))));
          this.#record();
        }else this.#check(this.#report());
      });
    }catch(err){this.#db.close();throw err;}
  }
  close(){this.#db.close();}
  #transaction(fn,mode='IMMEDIATE'){
    this.#db.exec('BEGIN '+mode);
    try{const value=fn();this.#db.exec('COMMIT');return value;}
    catch(err){this.#db.exec('ROLLBACK');throw err;}
  }
  #report(){
    const docs=this.#db.prepare('SELECT payload FROM documents ORDER BY seq').all().map(d=>JSON.parse(d.payload));
    const report=reconcile(this.#catalog,docs);
    return {...report,summary:summary(report)};
  }
  #check(report) {
    const db=this.#db;
    if(db.prepare('SELECT * FROM problems LIMIT 1').get())throw new Error('Inconsistencia en el cruce.');
    const saved=db.prepare('SELECT * FROM decisions ORDER BY seq').all();
    if(saved.length!==report.rows.length||saved.some((d,i)=>d.seq!==report.rows[i].seq||
      d.status!==report.rows[i].status||d.reasons!==JSON.stringify(report.rows[i].reasons)))
      throw new Error('La bitácora no cuadra con las decisiones.');
    const positions=new Map(report.positions.map(p=>[p.po+'/'+p.sku,p]));
    const checks=db.prepare('SELECT * FROM balances').all();
    if(checks.length!==positions.size)throw new Error('Catálogo incompleto.');
    for(const b of checks){
      const p=positions.get(b.po+'/'+b.sku);
      if(!p||b.allocated!==p.allocated||b.received!==p.received||b.ordered!==p.qty)
        throw new Error('Diferencia en el saldo.');
    }
    const totals=db.prepare("SELECT currency,sum(net) AS total FROM documents JOIN decisions USING(seq) WHERE status='ready' GROUP BY currency").all();
    if(totals.length!==Object.keys(report.summary.cents).length||
       totals.some(t=>report.summary.cents[t.currency]!==t.total))
      throw new Error('Diferencia en los importes.');
  }
  #record(){
    const report=this.#report();
    const put=this.#db.prepare('INSERT OR REPLACE INTO decisions VALUES(?,?,?)');
    for(const row of report.rows)put.run(row.seq,row.status,JSON.stringify(row.reasons));
    this.#check(report);
    return report;
  }
  snapshot(){
    return this.#transaction(()=>{
      const report=this.#report();
      this.#check(report);return report;
    },'DEFERRED');
  }
  append(requestId,expected,event){
    if(typeof requestId!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(requestId))
      throw new RequestError(400,'Falta una clave de operación válida.');
    if(expected===undefined||expected===null)throw new RequestError(428,'Incluye If-Match.');
    if(!Number.isSafeInteger(expected)||expected<0)throw new RequestError(400,'Versión inválida.');
    const payload=JSON.stringify(normalize(event));
    return this.#transaction(()=>{
      const current=this.#db.prepare('SELECT count(*) AS v FROM documents').get().v;
      const saved=this.#db.prepare('SELECT seq,payload FROM documents WHERE request_id=?').get(requestId);
      if(saved){
        if(saved.payload!==payload)throw new RequestError(409,'La clave ya existe con otro contenido.');
        return {replay:true,seq:saved.seq,version:current};
      }
      if(expected!==current)throw new RequestError(412,'El lote cambió. Actualiza la vista.');
      if(current>=5000)throw new RequestError(409,'Límite del lote alcanzado.');
      const write=this.#db.prepare('INSERT INTO documents(request_id,payload) VALUES(?,?)').run(requestId,payload);
      const report=this.#record();
      return {replay:false,seq:write.lastInsertRowid,version:report.version};
    });
  }
}

import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
import {Ledger,RequestError} from './ledger.js';
import {DataError} from '../docs/engine.js';

function send(res,status,value){
  const hdr={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
  if(Number.isInteger(value.version))hdr.ETag='"'+value.version+'"';
  res.writeHead(status,hdr);res.end(JSON.stringify(value));
}
async function read(req){
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']||''))
    throw new RequestError(415,'Se requiere JSON.');
  const parts=[];
  let size=0;
  for await (const part of req){
    size+=part.length;
    if(size>32768)throw new RequestError(413,'Documento demasiado grande.');
    parts.push(part);
  }
  try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts)));}
  catch{throw new RequestError(400,'JSON inválido.');}
}

export function service(ledger){
  return createServer(async(req,res)=>{
    try{
      // Local CLI exercise only. Do not expose this server on a network.
      const port=req.socket.localPort;
      if(req.headers.origin||!['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host))
        throw new RequestError(403,'Solo llamadas locales desde la terminal.');
      if(req.url!=='/v1/batch')throw new RequestError(404,'Ruta desconocida.');
      if(req.method==='GET')return send(res,200,ledger.snapshot());
      if(req.method!=='POST')throw new RequestError(405,'Método no admitido.');
      const expected=req.headers['if-match'];
      if(expected!==undefined&&!/^"(?:0|[1-9][0-9]{0,4})"$/.test(expected))
        throw new RequestError(400,'Se requiere una sola versión entre comillas.');
      const data=await read(req);
      const result=ledger.append(req.headers['idempotency-key'],expected===undefined?undefined:Number(expected.slice(1,-1)),data);
      return send(res,result.replay?200:201,result);
    }catch(error){
      if(error instanceof RequestError)return send(res,error.status,{error:error.message});
      if(error instanceof DataError)return send(res,422,{error:error.message});
      return send(res,500,{error:'Se detuvo el cálculo. Revisa el archivo local.'});
    }
  });
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const port=Number(process.env.PORT||8817);
  if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('Puerto inválido.');
  const ledger=new Ledger(process.argv[2]||':memory:');
  const server=service(ledger);
  server.on('close',()=>ledger.close());
  server.listen(port,'127.0.0.1',()=>console.log(`Lote local en http://127.0.0.1:${port}/v1/batch`));
}

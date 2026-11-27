import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { allowedRequest, configured, githubClient, validateMission, planMission } from './core.mjs';
const port=Number(process.env.PORT||4317);
if(!Number.isInteger(port)||port<1024||port>65535) throw new Error('Invalid PORT');
const github=githubClient();
const assets={'/':['index.html','text/html; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8']};
function send(res,status,body){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(body));}
async function body(req){
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>20000) throw new Error('Request too large.');chunks.push(chunk);}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
let planning=false;
const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  if(!allowedRequest(req,port)) return send(res,403,{error:'Local workspace request denied.'});
  try{
    if(req.method==='GET' && Object.hasOwn(assets,req.url)){
      const [name,type]=assets[req.url];const data=await readFile(new URL('../public/'+name,import.meta.url));
      res.writeHead(200,{'Content-Type':type});return res.end(data);
    }
    if(req.method==='GET' && req.url==='/api/status') return send(res,200,{version:'0.1.0',githubConfigured:configured(process.env),model:process.env.SAKO_MODEL||null,mode:'observer',spendPolicy:'No paid resources requested'});
    if(req.method==='GET' && req.url==='/api/repos') return send(res,200,await github.repositories());
    if(req.method==='POST' && req.url==='/api/plan'){
      if(planning) return send(res,409,{error:'A planning request is already running.'});
      planning=true;
      try{
        const input=validateMission(await body(req));
        const {repositories}=await github.repositories();
        if(!repositories.some(r=>r.name===input.repo)) return send(res,403,{error:'Repository not authorized.'});
        return send(res,200,await planMission(input,process.env.SAKO_MODEL));
      }finally{planning=false;}
    }
    return send(res,404,{error:'Not found'});
  }catch(e){return send(res,400,{error:e instanceof SyntaxError?'Invalid JSON.':(e.message?.startsWith('GitHub')||e.message?.startsWith('Local model')||e.message?.startsWith('Enter')||e.message?.startsWith('Select')||e.message?.startsWith('Request too')?e.message:'Request failed. Check local configuration.')});}
});
server.requestTimeout=75000;
server.listen(port,'127.0.0.1',()=>console.log('SAKO workspace: http://127.0.0.1:'+port));

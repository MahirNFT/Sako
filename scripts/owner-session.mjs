export async function equal(a,b){if(!a||!b||a.length>256||b.length>256)return false;const enc=new TextEncoder();const h=async x=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(x)));const x=await h(a),y=await h(b);let v=0;for(let i=0;i<x.length;i++)v|=x[i]^y[i];return v===0;}
export const SESSION_AGE=30*24*60*60;
export const COOKIE='__Host-sako-film';
export const cookie=(value,age)=>COOKIE+'='+value+'; Path=/; Max-Age='+age+'; HttpOnly; Secure; SameSite=Strict';
async function sign(secret,body){
 const enc=new TextEncoder();
 const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode('SAKO-film-session-v1:'+body)));
 return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}
export async function createSession(secret){
 const body=Math.floor(Date.now()/1000+SESSION_AGE)+'.'+crypto.randomUUID();
 return body+'.'+await sign(secret,body);
}
export async function validSession(request,secret){
 const matches=(request.headers.get('cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(COOKIE+'='));
 if(matches.length!==1)return false;
 const token=matches[0].slice(COOKIE.length+1);
 if(!/^\d{10,11}\.[a-f0-9-]{36}\.[a-f0-9]{64}$/.test(token))return false;
 const [expires,nonce,mac]=token.split('.');
 const now=Math.floor(Date.now()/1000);
 if(Number(expires)<=now||Number(expires)>now+SESSION_AGE)return false;
 return equal(mac,await sign(secret,expires+'.'+nonce));
}

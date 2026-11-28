export const MODEL='gemini-3.1-flash-lite';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const instructions={
 enhance:'Rewrite the supplied creative brief as one vivid production-ready image prompt. Preserve requested subjects, identity, culture and composition. Describe lighting, lens, framing and style. Return only the prompt, at most 1800 characters.',
 storyboard:'Create a concise cinematic storyboard from the supplied brief, with numbered shots, camera angle, action, lighting, duration and continuity. Return plain text.',
 script:'Write a concise original short-film script from the supplied brief, including scene headings, action, dialogue in the requested language, and a strong ending. Return plain text.'
};
async function sameSecret(a,b){if(!a||!b||a.length>256||b.length>256)return false;const enc=new TextEncoder();const x=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(a)));const y=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(b)));let diff=0;for(let i=0;i<x.length;i++)diff|=x[i]^y[i];return diff===0;}
export async function handleCreative(request,env,fetchImpl=fetch){
 if(request.headers.get('origin')!==new URL(request.url).origin)return reply({error:'Open the SAKO creative assistant directly.'},403);
 const auth=request.headers.get('authorization')||'';
 if(!auth.startsWith('Bearer ')||auth.length>263)return reply({error:'Owner access code required.'},401);
 if(!env.SAKO_ACCESS_KEY||!env.GEMINI_API_KEY)return reply({error:'Owner credentials are not configured.'},503);
 if(!await sameSecret(auth.slice(7),env.SAKO_ACCESS_KEY))return reply({error:'Invalid owner access code.'},401);
 if(!(request.headers.get('content-type')||'').startsWith('application/json'))return reply({error:'JSON required.'},415);
 let input;try{const reader=request.body.getReader();let size=0,raw='';const decoder=new TextDecoder();try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>16000){await reader.cancel();return reply({error:'Brief too large.'},413);}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();input=JSON.parse(raw);}finally{reader.releaseLock();}}catch{return reply({error:'Invalid request.'},400);}
 if(!input||!Object.hasOwn(instructions,input.mode)||typeof input.prompt!=='string'||!input.prompt.trim()||input.prompt.length>3000||input.confirmFreePlan!==true)return reply({error:'Choose a task, enter a brief of up to 3000 characters and confirm free-plan use.'},400);
 try{
 const response=await fetchImpl('https://generativelanguage.googleapis.com/v1beta/models/'+MODEL+':generateContent',{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),headers:{'Content-Type':'application/json','x-goog-api-key':env.GEMINI_API_KEY},body:JSON.stringify({systemInstruction:{parts:[{text:instructions[input.mode]}]},contents:[{role:'user',parts:[{text:input.prompt.trim()}]}],generationConfig:{maxOutputTokens:1200,temperature:0.8}})});
 if(!response.ok)return reply({error:response.status===429?'Gemini quota exhausted. No paid fallback was attempted.':response.status===403||response.status===401?'Gemini rejected the configured key.':'Gemini is currently unavailable.',providerStatus:response.status},response.status===429?429:502);
 const data=await response.json();const output=data?.candidates?.[0]?.content?.parts?.filter(p=>!p.thought&&typeof p.text==='string').map(p=>p.text).join('\n').trim();
 if(!output)return reply({error:'Gemini returned no usable text.'},502);
 return reply({output:output.slice(0,12000),model:MODEL});
 }catch{return reply({error:'Creative request timed out or failed.'},502);}
}

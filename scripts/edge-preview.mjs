import { readFile, writeFile, rm, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { replaceOnce } from './brand.mjs';
const root=resolve('.sako/studio');
const patch=async (file,fn)=>{const p=resolve(root,file);await writeFile(p,fn(await readFile(p,'utf8')));};
await patch('components/StandaloneShell.js',s=>{
 s=replaceOnce(s,'if (!apiKey) {\n    return <ApiKeyModal onSave={handleKeySave} locale={locale} />;\n  }','// Cloud preview: never prompt for provider credentials.');
 s=replaceOnce(s,"const stored = localStorage.getItem(STORAGE_KEY);","const stored = null;");
 s=replaceOnce(s,'onClick={() => setShowSettings(true)}','disabled title="Provider settings disabled in preview"');
 s=replaceOnce(s,'{/* Main Body Layout: Left Sidebar + Studio Content Area */}','<div role="status" className="shrink-0 px-4 py-2 bg-cyan-950 text-cyan-100 text-xs text-center">SAKO studio preview · <a href="/sako-home.html" className="font-bold underline">Create workspace</a> · <a href="/sako-create.html" className="font-bold underline">Image Lab</a> · <a href="/sako-film.html" className="font-bold underline">Film Studio</a>. Legacy generation tools are not connected.</div>\n      {/* Main Body Layout: Left Sidebar + Studio Content Area */}');
 return s;
});
// Preview-only reference image import; no network upload or provider credentials.
await writeFile(resolve(root,'packages/studio/src/sakoLocalImage.js'),await readFile(resolve('scripts/local-image.mjs'),'utf8'));
await patch('packages/studio/src/muapi.js',s=>{
 const start=s.indexOf('export function uploadFile(apiKey, file, onProgress) {');
 const end=s.indexOf('export async function getUserBalance',start);
 if(start<0||end<0)throw new Error('Upstream upload helper changed');
 return "import { importLocalImage } from './sakoLocalImage.js';\n"+s.slice(0,start)+"export function uploadFile(apiKey, file, onProgress) { return importLocalImage(file,onProgress); }\n\n"+s.slice(end);
});
await patch('packages/studio/src/components/ImageStudio.jsx',s=>{
 s=replaceOnce(s,'alert(t.uploadFailedAlert.replace("{message}", err.message));','toast.error(err.message);');
 s=replaceOnce(s,'alert(copy.uploadButton.uploadFailedAlert.replace("{message}", err.message));','toast.error(err.message);');
 const start=s.indexOf('  const handleGenerate = async () => {');
 const end=s.indexOf('  const placeholderText =',start);
 if(start<0||end<0)throw Error('Image Studio generation handler changed');
 s=s.slice(0,start)+"  const handleGenerate = async () => {\n    if (generating) return;\n    if (!prompt.trim() || prompt.trim().length>2048) {toast.error('Enter a prompt of 1–2048 characters.');return;}\n    if (!['1:1','9:16','16:9'].includes(selectedAr)) {toast.error('Choose 1:1, 9:16 or 16:9.');return;}\n    if (uploadedImageUrls.length>1 || swapImageUrl || uploadedImageUrls.some(u=>!u.startsWith('data:image/jpeg;base64,'))) {toast.error('Use at most one locally imported reference image.');return;}\n    setGenerating(true);setGenerateError(null);let started=false;\n    try {\n      const token=await new Promise(resolve=>{\n        const d=document.createElement('dialog');d.style.cssText='max-width:min(90vw,420px);padding:20px;border-radius:16px;background:#101720;color:white;border:1px solid #475569';\n        const f=document.createElement('form');f.method='dialog';\n        const h=document.createElement('h2');h.textContent='Generate with FLUX.2 Klein 4B';\n        const p=document.createElement('p');p.textContent='Seedream is not connected. Generate one image using a dedicated Workers AI token, not your deployment token. Reference images are sent only on confirmation. Provider quota applies.';\n        const l=document.createElement('label');l.textContent='Workers AI token';\n        const k=document.createElement('input');k.type='password';k.required=true;k.minLength=20;k.maxLength=200;k.autocomplete='off';k.style.cssText='display:block;width:100%;padding:8px;color:white;background:#253243;margin:8px 0';l.append(k);\n        const c=document.createElement('label'),box=document.createElement('input');box.type='checkbox';box.required=true;c.append(box,document.createTextNode(' I verified Workers Free and accept one inference request.'));\n        const go=document.createElement('button');go.type='submit';go.textContent='Generate one image';go.style.cssText='display:block;background:#22d3ee;color:black;padding:10px;margin-top:12px;border-radius:8px';\n        const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancel';cancel.style.padding='10px';cancel.onclick=()=>d.close();\n        let value=null;f.onsubmit=e=>{e.preventDefault();if(f.reportValidity()){value=k.value.trim();d.close();}};\n        d.addEventListener('close',()=>{k.value='';d.remove();resolve(value);},{once:true});\n        f.append(h,p,l,c,go,cancel);d.append(f);document.body.append(d);d.showModal();\n      });\n      if(!token)return;started=true;onGenerationStart?.();\n      let image='';\n      if(uploadedImageUrls.length){\n        const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=()=>no(Error('Reference could not be decoded.'));img.src=uploadedImageUrls[0];});\n        const scale=Math.min(1,511/Math.max(img.naturalWidth,img.naturalHeight));\n        const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.floor(img.naturalWidth*scale));canvas.height=Math.max(1,Math.floor(img.naturalHeight*scale));\n        const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image processing unavailable.');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);image=canvas.toDataURL('image/jpeg',.7);\n      }\n      const r=await fetch('/api/sako/generate',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({prompt:prompt.trim(),ratio:selectedAr,image,confirmFreePlan:true}),cache:'no-store',signal:AbortSignal.timeout(100000)});\n      const data=await r.json();if(!r.ok)throw Error(data.error||'Image generation failed.');\n      if(typeof data.image!=='string'||!['data:image/jpeg;base64,','data:image/png;base64,','data:image/webp;base64,'].some(p=>data.image.startsWith(p)))throw Error('Provider returned an invalid image.');\n      const entry={id:crypto.randomUUID(),url:data.image,prompt:prompt.trim(),model:'FLUX.2 Klein 4B',aspect_ratio:selectedAr,timestamp:new Date().toISOString()};\n      addToHistory(entry);onGenerationComplete?.({url:entry.url,model:entry.model,prompt:entry.prompt,type:'image'});\n    }catch(e){const message=e.message||'Image generation failed.';if(onGenerationError)onGenerationError(message);else toast.error(message);}\n    finally{setGenerating(false);if(started)onGenerationEnd?.();}\n  };\n\n"+s.slice(end);
 s=replaceOnce(s,'<span>{copy.promptBar.generateButton}</span>','<span>Generate with FLUX · 1 image</span>');
 return s;
});
await rm(resolve(root,'app/api'),{recursive:true,force:true});
await mkdir(resolve(root,'app/api/[[...path]]'),{recursive:true});
await writeFile(resolve(root,'app/api/[[...path]]/route.js'),"const disabled=()=>Response.json({error:'Generation and provider APIs are disabled in the SAKO preview.'},{status:503,headers:{'Cache-Control':'no-store'}}); export {disabled as GET,disabled as POST,disabled as PUT,disabled as PATCH,disabled as DELETE,disabled as OPTIONS};\n");
await mkdir(resolve(root,'app/api/sako/generate'),{recursive:true});
await writeFile(resolve(root,'app/api/sako/generate/route.js'),await readFile(resolve('scripts/generation-route.mjs'),'utf8'));
await mkdir(resolve(root,'app/api/sako/creative'),{recursive:true});
await writeFile(resolve(root,'app/api/sako/creative/owner-session.mjs'),await readFile(resolve('scripts/owner-session.mjs'),'utf8'));
await writeFile(resolve(root,'app/api/sako/creative/logic.js'),await readFile(resolve('scripts/creative-route.mjs'),'utf8'));
await writeFile(resolve(root,'app/api/sako/creative/route.js'),"import { env } from 'cloudflare:workers';\nimport { handleCreative } from './logic.js';\nexport async function POST(request){return handleCreative(request,env);}\n");
await mkdir(resolve(root,'app/api/sako/film'),{recursive:true});
await writeFile(resolve(root,'app/api/sako/film/owner-session.mjs'),await readFile(resolve('scripts/owner-session.mjs'),'utf8'));
await writeFile(resolve(root,'app/api/sako/film/logic.js'),await readFile(resolve('scripts/film-route.mjs'),'utf8'));
await writeFile(resolve(root,'app/api/sako/film/route.js'),"import { env } from 'cloudflare:workers';\nimport { handleFilm } from './logic.js';\nexport async function POST(request){return handleFilm(request,env);}\n");
for(const name of ['sako-create.html','sako-create.js','sako-creative.html','sako-creative.js','sako-film.html','sako-film.js','sako-home.html','sako-workspace.css'])await writeFile(resolve(root,'public',name),await readFile(resolve('web',name),'utf8'));
await patch('middleware.js',s=>{
 s=replaceOnce(s,"const url = request.nextUrl;","const url = request.nextUrl;\n    if (!['/api/sako/generate','/api/sako/creative','/api/sako/film'].includes(url.pathname) && (url.pathname === '/api' || url.pathname.startsWith('/api/'))) return addSecurityHeaders(NextResponse.json({error:'Cloud preview: provider APIs disabled'},{status:503}));");
 return replaceOnce(s,"connect-src 'self' https://muapi.ai https://*.muapi.ai;","connect-src 'self'; form-action 'self'; frame-ancestors 'none';");
});
await patch('app/layout.js',s=>replaceOnce(s,'SAKO — Creative Intelligence Studio','SAKO — Creative Intelligence Studio | Cloud Preview'));
console.log('Cloud preview overlay prepared. Only scoped SAKO generation route is enabled.');

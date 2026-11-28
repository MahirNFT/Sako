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
 s=s.slice(0,start)+"  const handleGenerate = async () => {\n    if (generating) return;\n    if (!prompt.trim() || prompt.trim().length>2048) {toast.error('Enter a prompt of 1–2048 characters.');return;}\n    if (!['1:1','9:16','16:9'].includes(selectedAr)) {toast.error('Choose 1:1, 9:16 or 16:9.');return;}\n    if (uploadedImageUrls.length>1 || swapImageUrl || uploadedImageUrls.some(u=>!u.startsWith('data:image/jpeg;base64,'))) {toast.error('Use at most one locally imported reference image.');return;}\n    setGenerating(true);setGenerateError(null);let started=false;\n    try {\n      if(!window.confirm('Generate one image using your SAKO account and Workers AI free quota?'))return;started=true;onGenerationStart?.();\n      let image='';\n      if(uploadedImageUrls.length){\n        const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=()=>no(Error('Reference could not be decoded.'));img.src=uploadedImageUrls[0];});\n        const scale=Math.min(1,511/Math.max(img.naturalWidth,img.naturalHeight));\n        const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.floor(img.naturalWidth*scale));canvas.height=Math.max(1,Math.floor(img.naturalHeight*scale));\n        const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image processing unavailable.');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);image=canvas.toDataURL('image/jpeg',.7);\n      }\n      const r=await fetch('/api/sako/generate',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({prompt:prompt.trim(),ratio:selectedAr,image,confirmFreePlan:true}),cache:'no-store',signal:AbortSignal.timeout(100000)});\n      const data=await r.json();if(r.status===401){window.location.assign('/sako-create.html');return;}if(!r.ok)throw Error(data.error||'Image generation failed.');\n      if(typeof data.image!=='string'||!['data:image/jpeg;base64,','data:image/png;base64,','data:image/webp;base64,'].some(p=>data.image.startsWith(p)))throw Error('Provider returned an invalid image.');\n      const entry={id:crypto.randomUUID(),url:data.image,prompt:prompt.trim(),model:'SAKO Image Engine',aspect_ratio:selectedAr,timestamp:new Date().toISOString()};\n      addToHistory(entry);onGenerationComplete?.({url:entry.url,model:entry.model,prompt:entry.prompt,type:'image'});\n    }catch(e){const message=e.message||'Image generation failed.';if(onGenerationError)onGenerationError(message);else toast.error(message);}\n    finally{setGenerating(false);if(started)onGenerationEnd?.();}\n  };\n\n"+s.slice(end);
 s=replaceOnce(s,'<span>{copy.promptBar.generateButton}</span>','<span>Generate image</span>');
 return s;
});
await rm(resolve(root,'app/api'),{recursive:true,force:true});
await mkdir(resolve(root,'app/api/[[...path]]'),{recursive:true});
await writeFile(resolve(root,'app/api/[[...path]]/route.js'),"const disabled=()=>Response.json({error:'Generation and provider APIs are disabled in the SAKO preview.'},{status:503,headers:{'Cache-Control':'no-store'}}); export {disabled as GET,disabled as POST,disabled as PUT,disabled as PATCH,disabled as DELETE,disabled as OPTIONS};\n");
await mkdir(resolve(root,'app/api/sako/generate'),{recursive:true});
await writeFile(resolve(root,'app/api/sako/runtime.mjs'),await readFile(resolve('scripts/runtime.mjs'),'utf8'));
await writeFile(resolve(root,'app/api/sako/generate/owner-session.mjs'),await readFile(resolve('scripts/owner-session.mjs'),'utf8'));
await writeFile(resolve(root,'app/api/sako/generate/logic.js'),(await readFile(resolve('scripts/generation-route.mjs'),'utf8')).replace('./runtime.mjs','../runtime.mjs'));
await writeFile(resolve(root,'app/api/sako/generate/route.js'),"import { env } from 'cloudflare:workers';\nimport { handleImage } from './logic.js';\nimport { observe } from '../runtime.mjs';\nexport async function POST(request){return observe('generate',handleImage,request,env);}\n");
await mkdir(resolve(root,'app/api/sako/creative'),{recursive:true});
await writeFile(resolve(root,'app/api/sako/creative/owner-session.mjs'),await readFile(resolve('scripts/owner-session.mjs'),'utf8'));
await writeFile(resolve(root,'app/api/sako/creative/logic.js'),(await readFile(resolve('scripts/creative-route.mjs'),'utf8')).replace('./runtime.mjs','../runtime.mjs'));
await writeFile(resolve(root,'app/api/sako/creative/route.js'),"import { env } from 'cloudflare:workers';\nimport { handleCreative } from './logic.js';\nimport { observe } from '../runtime.mjs';\nexport async function POST(request){return observe('creative',handleCreative,request,env);}\n");
await mkdir(resolve(root,'app/api/sako/film'),{recursive:true});
await writeFile(resolve(root,'app/api/sako/film/owner-session.mjs'),await readFile(resolve('scripts/owner-session.mjs'),'utf8'));
await writeFile(resolve(root,'app/api/sako/film/logic.js'),await readFile(resolve('scripts/film-route.mjs'),'utf8'));
await writeFile(resolve(root,'app/api/sako/film/route.js'),"import { env } from 'cloudflare:workers';\nimport { handleFilm } from './logic.js';\nimport { observe } from '../runtime.mjs';\nexport async function POST(request){return observe('film',handleFilm,request,env);}\n");
for(const name of ['sako-create.html','sako-create.js','sako-image.css','sako-image-core.js','sako-creative.html','sako-creative.js','sako-creative.css','sako-film.html','sako-film.js','sako-home.html','sako-workspace.css'])await writeFile(resolve(root,'public',name),await readFile(resolve('web',name),'utf8'));
await patch('middleware.js',s=>{
 s=replaceOnce(s,"const url = request.nextUrl;","const url = request.nextUrl;\n    if (!['/api/sako/generate','/api/sako/creative','/api/sako/film'].includes(url.pathname) && (url.pathname === '/api' || url.pathname.startsWith('/api/'))) return addSecurityHeaders(NextResponse.json({error:'Cloud preview: provider APIs disabled'},{status:503}));");
 return replaceOnce(s,"connect-src 'self' https://muapi.ai https://*.muapi.ai;","connect-src 'self'; form-action 'self'; frame-ancestors 'none';");
});
await patch('app/layout.js',s=>replaceOnce(s,'SAKO — Creative Intelligence Studio','SAKO — Creative Intelligence Studio | Cloud Preview'));
console.log('Cloud preview overlay prepared. Only scoped SAKO generation route is enabled.');

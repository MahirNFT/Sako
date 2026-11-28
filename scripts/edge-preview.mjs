import { readFile, writeFile, rm, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { replaceOnce } from './brand.mjs';
const root=resolve('.sako/studio');
const patch=async (file,fn)=>{const p=resolve(root,file);await writeFile(p,fn(await readFile(p,'utf8')));};
await patch('components/StandaloneShell.js',s=>{
 s=replaceOnce(s,'if (!apiKey) {\n    return <ApiKeyModal onSave={handleKeySave} locale={locale} />;\n  }','// Cloud preview: never prompt for provider credentials.');
 s=replaceOnce(s,"const stored = localStorage.getItem(STORAGE_KEY);","const stored = null;");
 s=replaceOnce(s,'onClick={() => setShowSettings(true)}','disabled title="Provider settings disabled in preview"');
 s=replaceOnce(s,'{/* Main Body Layout: Left Sidebar + Studio Content Area */}','<div role="status" className="shrink-0 px-4 py-2 bg-cyan-950 text-cyan-100 text-xs text-center">SAKO studio preview · Reference images stay on this device. <a href="/sako-create.html" className="font-bold underline">Open AI image lab</a> · <a href="/sako-film.html" className="font-bold underline">Film Studio</a>. Legacy generation tools are not connected.</div>\n      {/* Main Body Layout: Left Sidebar + Studio Content Area */}');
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
 return s;
});
await rm(resolve(root,'app/api'),{recursive:true,force:true});
await mkdir(resolve(root,'app/api/[[...path]]'),{recursive:true});
await writeFile(resolve(root,'app/api/[[...path]]/route.js'),"const disabled=()=>Response.json({error:'Generation and provider APIs are disabled in the SAKO preview.'},{status:503,headers:{'Cache-Control':'no-store'}}); export {disabled as GET,disabled as POST,disabled as PUT,disabled as PATCH,disabled as DELETE,disabled as OPTIONS};\n");
await mkdir(resolve(root,'app/api/sako/generate'),{recursive:true});
await writeFile(resolve(root,'app/api/sako/generate/route.js'),await readFile(resolve('scripts/generation-route.mjs'),'utf8'));
await mkdir(resolve(root,'app/api/sako/creative'),{recursive:true});
await writeFile(resolve(root,'app/api/sako/creative/logic.js'),await readFile(resolve('scripts/creative-route.mjs'),'utf8'));
await writeFile(resolve(root,'app/api/sako/creative/route.js'),"import { env } from 'cloudflare:workers';\nimport { handleCreative } from './logic.js';\nexport async function POST(request){return handleCreative(request,env);}\n");
await mkdir(resolve(root,'app/api/sako/film'),{recursive:true});
await writeFile(resolve(root,'app/api/sako/film/logic.js'),await readFile(resolve('scripts/film-route.mjs'),'utf8'));
await writeFile(resolve(root,'app/api/sako/film/route.js'),"import { env } from 'cloudflare:workers';\nimport { handleFilm } from './logic.js';\nexport async function POST(request){return handleFilm(request,env);}\n");
for(const name of ['sako-create.html','sako-create.js','sako-creative.html','sako-creative.js','sako-film.html','sako-film.js'])await writeFile(resolve(root,'public',name),await readFile(resolve('web',name),'utf8'));
await patch('middleware.js',s=>{
 s=replaceOnce(s,"const url = request.nextUrl;","const url = request.nextUrl;\n    if (!['/api/sako/generate','/api/sako/creative','/api/sako/film'].includes(url.pathname) && (url.pathname === '/api' || url.pathname.startsWith('/api/'))) return addSecurityHeaders(NextResponse.json({error:'Cloud preview: provider APIs disabled'},{status:503}));");
 return replaceOnce(s,"connect-src 'self' https://muapi.ai https://*.muapi.ai;","connect-src 'self'; form-action 'self'; frame-ancestors 'none';");
});
await patch('app/layout.js',s=>replaceOnce(s,'SAKO — Creative Intelligence Studio','SAKO — Creative Intelligence Studio | Cloud Preview'));
console.log('Cloud preview overlay prepared. Only scoped SAKO generation route is enabled.');

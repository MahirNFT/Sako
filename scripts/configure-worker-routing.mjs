import {readFile,writeFile} from 'node:fs/promises';
const path=process.argv[2];if(!path)throw Error('Expected generated Worker config');
let source=await readFile(path,'utf8');
const flag='global_fetch_strictly_public';
if(!source.includes(flag)){
 const existing=/compatibilityFlags\s*:\s*\[/g;
 const matches=[...source.matchAll(existing)];
 if(matches.length===1){source=source.replace(existing,m=>m+'"'+flag+'", ');}
 else if(matches.length===0){
  const dates=[...source.matchAll(/compatibilityDate\s*:/g)];
  if(dates.length!==1)throw Error('Unexpected generated Worker configuration; refusing ambiguous edit');
  source=source.replace(/compatibilityDate\s*:/,'compatibilityFlags: ["'+flag+'"],\n    compatibilityDate:');
 }else throw Error('Ambiguous compatibility flags');
 await writeFile(path,source);
}
console.log('Enabled documented same-zone public Worker routing compatibility flag.');

if(!source.includes('bindings.ai(')){
 const envMatches=[...source.matchAll(/\benv\s*:\s*\{/g)];
 if(envMatches.length!==1)throw Error('Expected one generated Worker env binding block');
 if(!/import\s*\{[^}]*\bbindings\b[^}]*\}\s*from\s*['"]cf\/config['"]/.test(source))source="import { bindings as sakoBindings } from 'cf/config';\n"+source;
 const binding=source.includes('bindings as sakoBindings')?'sakoBindings':'bindings';
 source=source.replace(/\benv\s*:\s*\{/,'env: { AI: '+binding+'.ai(), ');
 await writeFile(path,source);
}
console.log('Configured server-side Workers AI binding.');

// Service binding deliberately replaces the public workers.dev hop for Film Studio.
if(!source.includes('RENDER_RELAY:')){
 const matches=[...source.matchAll(/\benv\s*:\s*\{/g)];
 if(matches.length!==1)throw Error('Expected one Worker binding block');
 source="import { bindings as sakoRelayBindings } from 'cf/config';\n"+source;
 source=source.replace(/\benv\s*:\s*\{/,"env: { RENDER_RELAY: sakoRelayBindings.worker({ worker: 'sako-render-agent' }), ");
 await writeFile(path,source);
}
console.log('Configured private SAKO renderer service binding.');

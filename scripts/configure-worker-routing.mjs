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

const owner=process.env.SAKO_ACCESS_KEY;
if(!owner)throw Error('Missing creative credentials');
const origin='https://sako.eddieaman475.workers.dev';
const res=await fetch(origin+'/api/sako/creative',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+owner,'Content-Type':'application/json',Accept:'application/x-ndjson'},body:JSON.stringify({mode:'script',prompt:'Write a short Amharic movie based on a village girl and city boy falling in love. Include two scenes and dialogue.',confirmFreePlan:true}),redirect:'error',signal:AbortSignal.timeout(160000)});
console.log('Creative gateway HTTP',res.status);
if(!res.ok||!res.headers.get('content-type')?.includes('application/x-ndjson'))throw Error('Live streaming unavailable');
let output='',finished=false,deltas=0,buffer='';
const decoder=new TextDecoder(),start=Date.now();
for await(const chunk of res.body){
 buffer+=decoder.decode(chunk,{stream:true});
 let end;
 while((end=buffer.indexOf('\n'))>=0){
  const raw=buffer.slice(0,end);buffer=buffer.slice(end+1);if(!raw.trim())continue;
  const event=JSON.parse(raw);
  if(event.type==='delta'){if(!deltas)console.log('First text received after',Date.now()-start,'ms from response headers');output+=event.text;deltas++;}
  else if(event.type==='done')finished=true;
  else if(event.type==='error')throw Error('Live stream interrupted');
 }
}
if(!finished||deltas<2||output.trim().length<100||!/[\u1200-\u137f]/u.test(output))throw Error('Live Amharic stream did not pass');
console.log('PASS: actual Amharic streaming with',deltas,'text deltas');

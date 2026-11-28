const $=id=>document.getElementById(id);
const status=t=>{$('status').textContent=t;};
const fields=['mode','subject','terms','script','voice','captionPosition','captionMode','captionAnimation','source','aspect','fit','motion','transition'];
const numeric=['speed','volume','fontSize','clipDuration','clipSpeed'];
let busy=false,timer=null,active=null,running=false,blocked=false,serial=0,signedIn=false,authBusy=true,rendererReady=false,queueReady=false,probeBusy=false,connectionTimer=null;
const queue=[],history=[];
const panel=document.createElement('details');panel.className='panel';
const heading=document.createElement('summary');heading.textContent='Batch production queue';panel.append(heading);
const note=document.createElement('p');note.textContent='Add different briefs, then run them one at a time. No daily SAKO job cap. Keep this tab open; the queue is not stored. Provider quotas and renderer resources still apply.';panel.append(note);
function button(label,fn){const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=label;b.addEventListener('click',fn);return b;}
const add=button('Add current brief to queue',()=>{if(!$('form').reportValidity())return;queue.push({number:++serial,input:brief()});paint();});
const run=button('Run / resume queue',()=>{if(busy||active||blocked||!queue.length||!signedIn||!(rendererReady||queueReady))return;running=true;next();});
const pause=button('Pause after current job',()=>{running=false;paint();});
const clear=button('Clear waiting jobs',()=>{queue.length=0;running=false;paint();});
const listing=document.createElement('div'),results=document.createElement('div');
panel.append(add,run,pause,clear,listing,results);$('form').after(panel);
function paint(){
 add.disabled=busy;run.disabled=busy||!!active||blocked||!queue.length||running||!signedIn||authBusy||!(rendererReady||queueReady);
 pause.disabled=!running;clear.disabled=!queue.length;
 $('start').disabled=busy||!!active||blocked||running||!!queue.length||!signedIn||authBusy||!(rendererReady||queueReady);
 $('check').disabled=busy||!signedIn||authBusy;$('refresh').disabled=busy||!signedIn||authBusy;
 $('login').disabled=authBusy||busy;$('logout').disabled=authBusy||busy||!!active;
 $('connectionState').textContent=authBusy?'Checking access…':!signedIn?'Sign in to your private workspace.':rendererReady?'Connected · Ready to create':queueReady?'Renderer offline · Queue available':'Signed in · Renderer connection required';
 $('createHint').textContent=rendererReady?'Your output will appear below.':queueReady?'Your job will wait securely until the phone reconnects (up to 24 hours).':'Creation requires a reachable renderer or queue.';
 $('signin').hidden=signedIn||authBusy;$('logout').hidden=!signedIn;
 $('task').readOnly=!!active;
 listing.textContent=queue.length+' waiting · '+history.length+' finished or unresolved'+(active?' · rendering job '+active.number:'')+(blocked?' · submission outcome uncertain; check renderer before continuing':'');
 results.replaceChildren();
 for(const job of history){const row=document.createElement('div');const p=document.createElement('p');p.textContent='Job '+job.number+' · '+job.state+(job.id?' · '+job.id:'');row.append(p);
 for(const name of job.files||[])row.append(button('Download '+name,()=>download(job.id,name)));
 if(job.id)row.append(button('Copy task ID',async()=>{try{await navigator.clipboard.writeText(job.id);}catch{status('Task ID: '+job.id);}}));
 results.append(row);}
}
function brief(){const input={action:'start',confirm:$('confirm').checked,captions:$('captions').checked};for(const k of fields)input[k]=$(k).value;for(const k of numeric)input[k]=Number($(k).value);return input;}
async function call(input,download=false,code=''){
 const r=await fetch('/api/sako/film',{method:'POST',headers:{'Content-Type':'application/json',...(code?{Authorization:'Bearer '+code}:{})},credentials:'same-origin',body:JSON.stringify(input),cache:'no-store',signal:AbortSignal.timeout(download?120000:35000)});
 if(!r.ok){if(r.status===401){signedIn=false;rendererReady=false;queueReady=false;running=false;$('connection').open=true;$('sessionStatus').textContent='Sign in to continue.';paint();}let msg='Request failed ('+r.status+')';try{msg=(await r.json()).error||msg;}catch{}const e=Error(msg);e.http=r.status;throw e;}return download?r.blob():r.json();
}
async function download(id,name){try{const blob=await call({action:'download',taskId:id,file:name},true);const link=document.createElement('a');const url=URL.createObjectURL(blob);link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}catch(e){status(e.message);}}
async function probeRenderer(){if(probeBusy)return;probeBusy=true;try{const result=await call({action:'check'});rendererReady=result.connected===true;queueReady=result.queueAvailable===true;if(result.capabilities?.native){for(const option of $('source').options)option.disabled=!result.capabilities[option.value];if($('source').selectedOptions[0]?.disabled){const available=[...$('source').options].find(o=>!o.disabled);if(available)$('source').value=available.value;}updateMode();if(!result.capabilities.local&&!result.capabilities.pexels)$('sourceHelp').textContent='Add a local MP4 on your rendering device before creating video.';}$('sessionStatus').textContent=rendererReady?'Signed in · Renderer connected.':queueReady?'Phone offline. One job can wait for reconnection.':'Renderer not ready.';$('lastSeen').textContent=result.lastSeen?'Last phone contact: '+new Date(result.lastSeen).toLocaleString():'No recent phone contact reported.';}catch(e){rendererReady=false;queueReady=false;$('sessionStatus').textContent=e.message;$('lastSeen').textContent='Connection check unsuccessful; retrying automatically.';}finally{probeBusy=false;paint();}}
async function restoreSession(){
 authBusy=true;paint();
 try{await call({action:'session'});signedIn=true;$('sessionStatus').textContent='Signed in on this device.';await probeRenderer();}
 catch(e){signedIn=false;$('sessionStatus').textContent=e.http===401?'Sign in once to remember this device.':e.message;}
 finally{authBusy=false;paint();}
}
$('login').addEventListener('click',async()=>{
 if(authBusy||busy)return;
 const code=$('key').value.trim();if(code.length<24){$('sessionStatus').textContent='Enter your owner access code.';return;}
 authBusy=true;paint();
 try{await call({action:'login'},false,code);await call({action:'session'});signedIn=true;$('sessionStatus').textContent='Signed in for up to 30 days.';await probeRenderer();}
 catch(e){signedIn=false;$('sessionStatus').textContent=e.message;}
 finally{$('key').value='';authBusy=false;paint();}
});
$('key').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('login').click();}});
$('logout').addEventListener('click',async()=>{if(authBusy||busy||active)return;authBusy=true;running=false;paint();try{await call({action:'logout'});signedIn=false;rendererReady=false;queueReady=false;$('connection').open=true;clearTimeout(timer);$('sessionStatus').textContent='Signed out.';}catch(e){$('sessionStatus').textContent=e.message;}finally{authBusy=false;paint();}});
function updateMode(){const mode=$('mode').value,video=mode==='videos';$('topic').hidden=!video;$('editing').hidden=!video;$('subject').required=video;$('terms').required=video&&$('source').value!=='local';$('stockTerms').hidden=!video||$('source').value==='local';$('sourceHelp').textContent=$('source').value==='local'?'Uses one owner-provided MP4 on the renderer, looped to match the narration. No stock API key required.':'Requires a configured stock provider.';$('captionToggle').hidden=!video;$('studioTitle').textContent=video?'Film Studio':mode==='audio'?'Voice Studio':'Subtitle Studio';$('studioIntro').textContent=video?'Turn your script and footage into a narrated video.':mode==='audio'?'Turn written text into spoken narration.':'Create subtitle files from your narration.';$('start').textContent=video?'Create video':mode==='audio'?'Create narration':'Create subtitles';}
const requestedMode=new URLSearchParams(location.search).get('mode');if(['videos','audio','subtitle'].includes(requestedMode))$('mode').value=requestedMode;
$('mode').addEventListener('change',updateMode);$('source').addEventListener('change',updateMode);updateMode();
$('check').addEventListener('click',async()=>{if(busy)return;busy=true;paint();try{await probeRenderer();status(rendererReady?'Renderer connected.':queueReady?'Cloud queue ready. Waiting for phone.':'Renderer not connected. See account settings.');}catch(e){status(e.message);}finally{busy=false;paint();}});
async function next(){
 if(busy||active||blocked||!running||!queue.length){if(!queue.length)running=false;paint();return;}
 const job=queue.shift();busy=true;paint();$('progress').value=0;$('files').replaceChildren();$('task').value='';status('Submitting job '+job.number+'…');
 try{const d=await call(job.input);job.id=d.taskId;active=job;$('task').value=d.taskId;status(rendererReady?'Job accepted.':'Job saved to cloud queue. Waiting for phone.');}
 catch(e){running=false;const rejected=[400,401,403,415,429,503].includes(e.http);if(rejected){queue.unshift(job);}else{blocked=true;history.push({...job,state:'submission unconfirmed; inspect renderer before retrying'});}status(e.message+' — queue paused.');}
 finally{busy=false;paint();if(active)refresh();}
}
async function refresh(){
 if(busy||!$('task').value)return;clearTimeout(timer);busy=true;paint();let again=false,advance=false;
 try{const id=$('task').value;const data=await call({action:'status',taskId:id});$('progress').value=data.progress;status(data.waiting?'Waiting for the Android renderer to claim this job.':data.state+' · '+data.progress+'%');$('files').replaceChildren();
 for(const name of data.files)$('files').append(button('Download '+name,()=>download(id,name)));
 if(data.state==='processing'){if(!active){active={number:++serial,id};}again=true;}
 else if(active&&active.id===id){history.push({number:active.number,id,state:data.state,files:data.files});active=null;if(data.state!=='completed')running=false;advance=running;}
 }catch(e){running=false;status(e.message+' — queue paused; refresh the current task to resolve.');}
 finally{busy=false;paint();if(again)timer=setTimeout(refresh,5000);else if(advance)next();}
}
$('refresh').addEventListener('click',refresh);
$('form').addEventListener('submit',e=>{e.preventDefault();if(busy||active||blocked||running||queue.length||!signedIn||authBusy||!(rendererReady||queueReady))return;queue.push({number:++serial,input:brief()});running=true;next();});
function watchConnection(){clearTimeout(connectionTimer);connectionTimer=setTimeout(async()=>{if(!document.hidden&&signedIn&&!authBusy&&!busy)await probeRenderer();watchConnection();},20000);}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&signedIn&&!busy&&!authBusy)probeRenderer();});
window.addEventListener('pagehide',()=>{$('key').value='';clearTimeout(timer);clearTimeout(connectionTimer);running=false;});
window.addEventListener('pageshow',watchConnection);
restoreSession();watchConnection();

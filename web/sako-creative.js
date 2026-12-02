const $=id=>document.getElementById(id);
let busy=false,signedIn=false,checking=true,lastFailed=null;
const history=[];
function status(message,kind=''){$('status').textContent=message;$('status').dataset.kind=kind;}
function account(open=true){$('account').hidden=!open;$('account').open=open;$('settings').setAttribute('aria-expanded',String(open));}
function paint(){$('go').disabled=busy||checking||!signedIn||!$('free').checked||!$('prompt').value.trim();$('signin').hidden=checking||signedIn;$('logout').hidden=!signedIn;$('logout').disabled=busy||checking;$('login').disabled=checking||busy;$('new').disabled=busy;$('mode').disabled=busy;$('retry').hidden=!lastFailed||busy;$('retry').disabled=!signedIn||!$('free').checked;$('count').textContent=$('prompt').value.length+' / 3000';$('go').setAttribute('aria-busy',String(busy));}
async function session(action,code=''){const r=await fetch('/api/sako/film',{method:'POST',headers:{'Content-Type':'application/json',...(code?{Authorization:'Bearer '+code}:{})},credentials:'same-origin',cache:'no-store',body:JSON.stringify({action}),signal:AbortSignal.timeout(15000)});if(!r.ok){const e=Error(r.status===401?'Sign in to your SAKO account.':'Account connection unavailable. Try again.');e.http=r.status;throw e;}return r.json();}
async function restore(){checking=true;paint();try{await session('session');signedIn=true;$('accountStatus').textContent='Signed in on this device.';account(!$('free').checked);}catch(e){signedIn=false;account();$('accountStatus').textContent=e.message;}finally{checking=false;paint();}}
$('settings').onclick=()=>account($('account').hidden);
$('login').onclick=async()=>{if(checking||busy)return;const code=$('code').value.trim();if(code.length<24){$('accountStatus').textContent='Enter your owner access code.';return;}checking=true;paint();try{await session('login',code);await restore();}catch(e){signedIn=false;$('accountStatus').textContent=e.message;}finally{$('code').value='';checking=false;paint();}};
$('code').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('login').click();}});
$('logout').onclick=async()=>{if(busy||checking)return;checking=true;paint();try{await session('logout');signedIn=false;reset();account();$('accountStatus').textContent='Signed out.';}catch(e){$('accountStatus').textContent=e.message;}finally{checking=false;paint();}};
$('free').onchange=()=>{try{sessionStorage.setItem('sako-ai-consent',$('free').checked?'yes':'no');}catch{}if(signedIn&&$('free').checked)account(false);paint();};
try{$('free').checked=sessionStorage.getItem('sako-ai-consent')==='yes';}catch{}
function resize(){const p=$('prompt');p.style.height='auto';p.style.height=Math.min(200,p.scrollHeight)+'px';paint();}
$('prompt').addEventListener('input',resize);
document.querySelectorAll('.idea').forEach(b=>b.onclick=()=>{if(busy)return;$('mode').value=b.dataset.mode;$('prompt').value=b.dataset.prompt;resize();$('prompt').focus();});
function reset(){history.length=0;lastFailed=null;$('messages').replaceChildren();$('welcome').hidden=false;$('prompt').value='';status('');resize();}
$('new').onclick=()=>{if(!busy&&(!history.length||window.confirm('Start a new conversation? This tab’s current chat will be cleared.')))reset();};
function renderText(body,text){
 const fragment=document.createDocumentFragment();
 for(const row of text.split('\n')){
  const heading=/^#{1,6}\s+/.test(row),bullet=/^\s*[-*]\s+/.test(row);
  if(/^\s*[-*_]{3,}\s*$/.test(row)){fragment.append(document.createElement('hr'));continue;}
  const p=document.createElement(heading?'h3':'div');
  p.className=bullet?'stream-line bullet':'stream-line';
  const content=row.replace(/^#{1,6}\s+/,'').replace(/^\s*[-*]\s+/,'');
  if(bullet)p.append(document.createTextNode('• '));
  for(const part of content.split(/(\*\*[^*\n]+\*\*)/g)){
   if(part.startsWith('**')&&part.endsWith('**')&&part.length>4){const strong=document.createElement('strong');strong.textContent=part.slice(2,-2);p.append(strong);}
   else p.append(document.createTextNode(part));
  }
  if(!row)p.append(document.createTextNode('\u00a0'));
  fragment.append(p);
 }
 body.replaceChildren(fragment);
}
function nearBottom(){return document.documentElement.scrollHeight-window.scrollY-window.innerHeight<200;}
function follow(){window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'});}
function addTurn(role,text,model,truncated=false,scroll=true){const article=document.createElement('article');article.className='turn '+role;if(role==='user'){article.textContent=text;}else{const head=document.createElement('div');head.className='turn-head';const mark=document.createElement('span');mark.textContent='✳';head.append(mark,document.createTextNode('SAKO AI'));const body=document.createElement('div');body.className='turn-text';renderText(body,text);const actions=document.createElement('div');actions.className='turn-actions';const make=(label,fn)=>{const b=document.createElement('button');b.type='button';b.className='quiet';b.textContent=label;b.onclick=fn;actions.append(b);};make('Copy',async()=>{try{await navigator.clipboard.writeText(text);status('Copied to clipboard.');}catch{status('Select the response to copy it.');}});make('Download .txt',()=>{const u=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download='sako-creative.txt';a.click();setTimeout(()=>URL.revokeObjectURL(u),10000);});make('Continue writing',()=>{$('prompt').value='Continue and complete the previous response, preserving the language and characters.';resize();$('prompt').focus();});article.append(head,body,actions);if(truncated){const p=document.createElement('small');p.textContent='Response reached the output limit. Use Continue writing to extend it.';article.append(p);}}$('messages').append(article);$('welcome').hidden=true;if(scroll)article.scrollIntoView({block:'nearest'});return article;}
function context(){const out=[];let length=0;for(let i=history.length-2;i>=0&&out.length<4;i-=2){const pair=history.slice(i,i+2).map(m=>({role:m.role,content:m.content.slice(0,3200)}));const n=pair.reduce((a,m)=>a+m.content.length,0);if(length+n>6400)break;out.unshift(...pair);length+=n;}return out;}
async function generate(brief,existing=null){
 if(busy||!signedIn||!$('free').checked)return;
 busy=true;
 if(lastFailed?.partial)lastFailed.partial.remove();
 lastFailed=null;
 const userTurn=existing||addTurn('user',brief.prompt);
 $('prompt').value='';resize();status('');
 const partial=document.createElement('article');partial.className='turn assistant streaming';
 const head=document.createElement('div');head.className='turn-head';head.textContent='✳ SAKO AI';
 const body=document.createElement('div');body.className='turn-text';
 const cursor=document.createElement('span');cursor.className='stream-cursor';cursor.setAttribute('aria-hidden','true');
 partial.append(head,body,cursor);$('messages').append(partial);follow();
 let output='',truncated=false,complete=false,reader=null;
 try{
  const r=await fetch('/api/sako/creative',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/x-ndjson'},credentials:'same-origin',body:JSON.stringify({...brief,history:context(),confirmFreePlan:true}),cache:'no-store',signal:AbortSignal.timeout(150000)});
  if(r.status===401){signedIn=false;account();$('accountStatus').textContent='Your session expired. Sign in again.';}
  if(!r.ok){const d=await r.json().catch(()=>({}));throw Error(d.error||'Connection failed.');}
  if(!r.headers.get('content-type')?.includes('application/x-ndjson')||!r.body)throw Error('Live writing is unavailable. Try again after the update.');
  reader=r.body.getReader();const decoder=new TextDecoder();let buffer='';
  while(!complete){
   const {done,value}=await reader.read();
   if(done)break;
   buffer+=decoder.decode(value,{stream:true});
   if(buffer.length>262144)throw Error('Invalid response frame.');
   let end;
   while((end=buffer.indexOf('\n'))>=0){
    const raw=buffer.slice(0,end);buffer=buffer.slice(end+1);if(!raw.trim())continue;
    const event=JSON.parse(raw);
    if(event.type==='delta'&&typeof event.text==='string'){
     if(output.length+event.text.length>12000)throw Error('Response exceeded its limit.');
     const pinned=nearBottom();output+=event.text;renderText(body,output);if(pinned)follow();
    }else if(event.type==='done'){complete=true;truncated=event.truncated===true;break;}
    else if(event.type==='error')throw Error(event.error||'Response interrupted.');
   }
  }
  if(!complete||!output.trim())throw Error('Response interrupted. Your message is preserved.');
  history.push({role:'user',content:brief.prompt},{role:'assistant',content:output});
  if(history.length>12)history.splice(0,history.length-12);
  const pinned=nearBottom();partial.remove();addTurn('assistant',output,null,truncated,pinned);if(pinned)follow();status('');
 }catch(e){
  cursor.remove();
  if(!output)partial.remove();else{partial.classList.remove('streaming');const notice=document.createElement('small');notice.textContent='Interrupted response';partial.append(notice);}
  lastFailed={brief,userTurn,partial:output?partial:null};$('prompt').value=brief.prompt;
  status(e.name==='TimeoutError'?'Request timed out. Your message is preserved.':e.message||'Connection failed.','error');
 }finally{if(reader){try{await reader.cancel();}catch{}}busy=false;resize();}
}
$('form').addEventListener('submit',e=>{e.preventDefault();const p=$('prompt').value.trim();if(!p||busy)return;if(lastFailed&&lastFailed.brief.prompt===p&&lastFailed.brief.mode===$('mode').value){generate(lastFailed.brief,lastFailed.userTurn);return;}if(lastFailed){lastFailed.userTurn.remove();lastFailed.partial?.remove();lastFailed=null;}generate({mode:$('mode').value,prompt:p});});
$('retry').onclick=()=>{if(lastFailed){$('mode').value=lastFailed.brief.mode;generate(lastFailed.brief,lastFailed.userTurn);}};
$('prompt').addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();$('form').requestSubmit();}});
window.addEventListener('pagehide',()=>{$('code').value='';});restore();resize();

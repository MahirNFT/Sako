const $=id=>document.getElementById(id);
async function api(path,options={}){
  const response=await fetch('/api/'+path,{...options,headers:{'X-Sako-Client':'workspace','Content-Type':'application/json'}});
  const data=await response.json();if(!response.ok)throw new Error(data.error||'Request failed');return data;
}
function option(label,value){const o=document.createElement('option');o.textContent=label;o.value=value;return o;}
async function loadRepos(){
  $('refresh').disabled=true;$('submit').disabled=true;$('repo-summary').textContent='Loading authorized repositories…';
  $('repo').replaceChildren(option('Select repository',''));$('repo-list').replaceChildren();
  try{
    const data=await api('repos');
    for(const r of data.repositories){
      $('repo').append(option(r.name,r.name));const li=document.createElement('li');
      const a=document.createElement('a');a.textContent=r.name;a.href='https://github.com/'+r.name;a.target='_blank';a.rel='noopener noreferrer';
      li.append(a,document.createTextNode(' · '+(r.private?'Private':'Public')+' · '+r.branch));$('repo-list').append(li);
    }
    $('repo-summary').textContent=data.repositories.length+' authorized repositories'+(data.truncated?' (first 1000)':'');
    $('quota').textContent='GitHub API requests remaining: '+(data.remaining??'not reported');
    $('submit').disabled=!data.repositories.length;
  }catch(e){$('repo-summary').textContent=e.message;}finally{$('refresh').disabled=false;}
}
$('refresh').addEventListener('click',loadRepos);
$('form').addEventListener('submit',async event=>{
  event.preventDefault();$('submit').disabled=true;$('result').textContent='Generating engineering plan…';
  try{
    const data=await api('plan',{method:'POST',body:JSON.stringify({repo:$('repo').value,goal:$('goal').value})});
    const heading=document.createElement('h3');heading.textContent='Proposed plan';
    const meta=document.createElement('p');meta.textContent=data.source+' · '+data.execution;
    const ol=document.createElement('ol');for(const step of data.steps){const li=document.createElement('li');li.textContent=step;ol.append(li);}
    $('result').replaceChildren(heading,meta,ol);
    if(data.analysis){const pre=document.createElement('pre');pre.textContent=data.analysis;$('result').append(pre);}
  }catch(e){$('result').textContent=e.message;}finally{$('submit').disabled=false;}
});
try{const data=await api('status');$('status').textContent=(data.githubConfigured?'GitHub App configured (verification pending)':'GitHub App setup required')+' · '+(data.model?'Local model: '+data.model:'Checklist planning mode');if(data.githubConfigured)await loadRepos();}catch(e){$('status').textContent=e.message;}

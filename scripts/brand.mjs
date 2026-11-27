export function replaceOnce(source,oldValue,newValue){
  const count=source.split(oldValue).length-1;
  if(count!==1)throw new Error('Expected one upstream branding anchor: '+oldValue);
  return source.replace(oldValue,newValue);
}
export const patches={
 'app/layout.js':s=>replaceOnce(replaceOnce(s,"Open Generative AI — Free AI Image & Video Studio","SAKO — Creative Intelligence Studio"),"Generate AI images and videos using 200+ models — Flux, Midjourney, Kling, Veo, Seedance and more.","Create images, videos and cinematic projects with compatible AI models."),
 'app/studio/[[...slug]]/page.js':s=>replaceOnce(s,"Studio — Open Generative AI","Studio — SAKO"),
 'components/StandaloneShell.js':s=>replaceOnce(replaceOnce(replaceOnce(s,"{copy.shell.brand}","SAKO"),'tracking-tight hidden sm:block text-white','tracking-tight text-white'),"localStorage.getItem('vadoo_banner_dismissed') !== '1'","false"),
 'index.html':s=>replaceOnce(s,"Open Generative AI — Free Open-Source AI Image and Video Studio","SAKO — Creative Intelligence Studio"),
 'package.json':s=>{const p=JSON.parse(s);p.build.productName='SAKO';p.build.appId='studio.sako.creative';return JSON.stringify(p,null,2)+'\n';}
};

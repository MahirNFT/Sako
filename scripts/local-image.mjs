export const MAX_INPUT_BYTES=10*1024*1024;
export const MAX_EDGE=1024;
export const MAX_DATA_URL=180000;
export function validateImage(type,size,bytes) {
  if(!Number.isFinite(size)||size<=0||size>MAX_INPUT_BYTES)throw new Error('Choose an image between 1 byte and 10 MB.');
  const b=bytes;
  const png=b.length>=8&&[137,80,78,71,13,10,26,10].every((x,i)=>b[i]===x);
  const jpeg=b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255;
  const webp=b.length>=12&&String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP';
  const detected=png?'image/png':jpeg?'image/jpeg':webp?'image/webp':null;
  if(!detected|| (type&&type!==detected))throw new Error('Use a valid JPG, PNG or WebP image. Other media requires the cloud backend.');
  return detected;
}
export function scaledDimensions(width,height,edge=MAX_EDGE) {
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1||width*height>40_000_000)throw new Error('Image dimensions are too large or invalid.');
  const factor=Math.min(1,edge/Math.max(width,height));
  return {width:Math.max(1,Math.round(width*factor)),height:Math.max(1,Math.round(height*factor))};
}
export async function importLocalImage(file,onProgress) {
  if(!file||typeof file.slice!=='function')throw new Error('Choose a reference image.');
  if(file.size>MAX_INPUT_BYTES)throw new Error('Image exceeds 10 MB.');
  const type=validateImage(file.type,file.size,new Uint8Array(await file.slice(0,12).arrayBuffer()));
  onProgress?.(15);
  const source=URL.createObjectURL(new Blob([file],{type}));
  try {
    const img=new Image();
    await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('This image could not be decoded.'));img.src=source;});
    onProgress?.(45);
    const canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d');
    if(!ctx)throw new Error('Image processing is not supported in this browser.');
    // Bounded, raster-only reference previews; never transmit original files.
    for(const edge of [1024,768,512,384,256]){
      const {width,height}=scaledDimensions(img.naturalWidth,img.naturalHeight,edge);
      canvas.width=width;canvas.height=height;
      ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);ctx.drawImage(img,0,0,width,height);
      const data=canvas.toDataURL('image/jpeg',0.68);
      if(data.startsWith('data:image/jpeg;base64,')&&data.length<=MAX_DATA_URL){onProgress?.(100);return data;}
    }
    throw new Error('Image preview could not be compressed. Choose a smaller image.');
  } finally {URL.revokeObjectURL(source);}
}

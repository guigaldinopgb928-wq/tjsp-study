export function privateAsset(path, manifest, expectedSha) {
  const normalized=path.replaceAll('\\','/');
  if(!normalized.startsWith('data/private/')||normalized.split('/').some(part=>!part||part==='.'||part==='..'))throw Error('Invalid private asset path');
  const asset=Object.hasOwn(manifest,normalized)?manifest[normalized]:null;
  if(!asset||!Number.isSafeInteger(asset.size)||asset.size<1||!/^[a-f0-9]{64}$/.test(asset.sha256)||!asset.blobPath.startsWith(`materials/${asset.sha256}/`))throw Error('Unknown private asset');
  if(expectedSha&&asset.sha256!==expectedSha)throw Error('Source integrity mismatch');
  return asset;
}
export function byteRange(value,size){
 if(!value)return null;
 const match=/^bytes=(\d*)-(\d*)$/.exec(value);
 if(!match||(!match[1]&&!match[2]))return false;
 const first=Number(match[1]),last=Number(match[2]);
 if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last))return false;
 if(!match[1]&&last===0)return false;
 const start=match[1]?first:Math.max(0,size-last);
 const end=match[1]&&match[2]?Math.min(last,size-1):size-1;
 return start<=end&&start<size?{start,end}:false;
}

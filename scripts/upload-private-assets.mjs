import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {put,get,list} from '@vercel/blob';
const assets=JSON.parse(await readFile('data/curation/private-assets-manifest.json','utf8'));
if(process.env.BLOB_STORE_ID!=='store_WIdcgXaS88CmYaBE'&&process.env.BLOB_STORE_ID!=='WIdcgXaS88CmYaBE')throw Error('Unexpected private store target');
let cursor;const existing=new Map();
do{const page=await list({prefix:'materials/',cursor,limit:1000});for(const blob of page.blobs)existing.set(blob.pathname,blob);cursor=page.hasMore?page.cursor:undefined;}while(cursor);
const entries=Object.entries(assets), report=[], uploads=new Map();let next=0;
async function worker(){
 while(next<entries.length){const [path,asset]=entries[next++];
  const bytes=await readFile(resolve(path));
  if(bytes.length!==asset.size||createHash('sha256').update(bytes).digest('hex')!==asset.sha256)throw Error('Local source changed: '+path);
  if(!uploads.has(asset.blobPath))uploads.set(asset.blobPath,(async()=>{
   if(!existing.has(asset.blobPath))await put(asset.blobPath,bytes,{access:'private',addRandomSuffix:false,allowOverwrite:false,contentType:path.endsWith('.pdf')?'application/pdf':path.endsWith('.zip')?'application/zip':'image/png'});
   const response=await get(asset.blobPath,{access:'private',useCache:false});
   if(response?.statusCode!==200)throw Error('Uploaded asset unavailable');
   const hash=createHash('sha256');let size=0;for await(const chunk of response.stream){hash.update(chunk);size+=chunk.length;}
   if(size!==asset.size||hash.digest('hex')!==asset.sha256)throw Error('Cloud source integrity mismatch: '+path);
  })());
  await uploads.get(asset.blobPath);
  report.push({path,size:asset.size,sha256:asset.sha256});if(report.length%10===0)console.log(`${report.length}/${entries.length} private assets verified`);
 }
}
await Promise.all([worker(),worker(),worker()]);
await mkdir('work',{recursive:true});
await writeFile('work/cloud-assets-report.json',JSON.stringify({completedAt:new Date().toISOString(),assets:report},null,2));
console.log(`All ${report.length} private assets uploaded and hash-verified.`);

import test from 'node:test';
import assert from 'node:assert/strict';
import {privateAsset,byteRange} from '../lib/private-asset-policy.mjs';
const sha='a'.repeat(64),asset={sha256:sha,size:100,blobPath:`materials/${sha}/file.pdf`},manifest={'data/private/file.pdf':asset};
test('cloud materials require an exact trusted manifest path and source hash',()=>{
 assert.equal(privateAsset('data/private/file.pdf',manifest,sha),asset);
 for(const path of ['../file.pdf','data/private/../file.pdf','data/private//file.pdf','https://example.com/file.pdf','data/private/missing.pdf'])assert.throws(()=>privateAsset(path,manifest));
 assert.throws(()=>privateAsset('data/private/file.pdf',manifest,'b'.repeat(64)),/integrity/);
});
test('single ranges handle suffixes, bounds and invalid inputs',()=>{
 assert.equal(byteRange(null,100),null);
 assert.deepEqual(byteRange('bytes=0-0',100),{start:0,end:0});
 assert.deepEqual(byteRange('bytes=-10',100),{start:90,end:99});
 assert.deepEqual(byteRange('bytes=90-',100),{start:90,end:99});
 assert.deepEqual(byteRange('bytes=90-500',100),{start:90,end:99});
 for(const range of ['bytes=-0','bytes=100-','bytes=10-2','bytes=0-1,3-4','bytes=9007199254740993-','bytes=-'])assert.equal(byteRange(range,100),false);
});

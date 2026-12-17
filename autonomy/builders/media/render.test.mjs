import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,statSync,readdirSync,appendFileSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {localMedia,frameHash} from "./render.mjs";

function fixture(t,frames) {
 const folder=mkdtempSync(join(tmpdir(),"hrb-test-"));
 t.after(()=>rmSync(folder,{recursive:true,force:true}));
 const spec={tenant:"test-a",source:"test-pattern",width:96,height:64,fps:10,frames,externalCostHalalas:0};
 const pixels=Buffer.alloc(spec.width*spec.height*3*frames,24);
 // Synthetic luminance marker is present from 300 ms up to but excluding 700 ms.
 for(let frame=0;frame<frames;frame++) {
   if(frames>1&&(frame<3||frame>=7))continue;
   for(let row=16;row<48;row++){
     const start=3*((frame*spec.height+row)*spec.width+32);
     pixels.fill(220,start,start+32*3);
   }
 }
 const approvedSources=[{id:spec.source,tenant:spec.tenant,digest:frameHash(spec,pixels),allowed:true}];
 const author={tenant:spec.tenant,user:"producer",grants:["render"],approvedSources};
 const reviewer={...author,user:"auditor",grants:["review"]};
 const viewer={...author,user:"user",grants:["download","search"]};
 return {folder,store:localMedia(folder),spec,pixels,author,reviewer,viewer};
}
test("08 stored PNG with a source digest, tenant grants, approved download and tamper detection",t=>{
 const {folder,store,spec,pixels,author,reviewer,viewer}=fixture(t,1);
 const {key,receipt}=store.render(author,spec,pixels);
 assert.equal(receipt.format,"image/png");
 assert.equal(receipt.externalCostHalalas,0);
 assert.equal(receipt.raw_sha256,author.approvedSources[0].digest);
 assert.throws(()=>store.download(viewer,key),/NOT_FOUND/);
 assert.throws(()=>store.review({...reviewer,user:author.user},key,receipt.sha256),/INDEPENDENT/);
 assert.throws(()=>store.inspect(viewer,key),/FORBIDDEN/);
 const image=store.inspect(reviewer,key);
 assert.equal(image.file.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
 store.review(reviewer,key,createHash("sha256").update(image.file).digest("hex"));
 assert.deepEqual(localMedia(folder).download(viewer,key).file,image.file);
 t.diagnostic(JSON.stringify({key,receipt,approval:store.download(viewer,key).approval}));
 assert.throws(()=>store.download({...viewer,tenant:"test-b"},key),/NOT_FOUND/);
 assert.throws(()=>store.download({...viewer,approvedSources:[]},key),/APPROVAL/);
 const path=join(folder,readdirSync(folder)[0],receipt.sha256+".bin");
 assert.equal(statSync(path).mode&0o777,0o600);
 appendFileSync(path,"bad");
 assert.throws(()=>store.download(viewer,key),/BAD_MEDIA_HASH/);
});
test("08 source mismatch, cost, input size and unauthorized producer rejected before rendering",t=>{
 const {store,spec,pixels,author}=fixture(t,1);
 for(const patch of [{tenant:"test-b"},{width:97},{frames:0},{externalCostHalalas:1},{source:"other"}])
   assert.throws(()=>store.render(author,{...spec,...patch},pixels));
 assert.throws(()=>store.render({...author,grants:"render"},spec,pixels),/FORBIDDEN/);
 pixels[0]++;
 assert.throws(()=>store.render(author,spec,pixels),/NO_SOURCE_APPROVAL/);
});
test("09 independently reviewed playable H.264 MP4, 10 frames, no audio or external fee",t=>{
 const {store,spec,pixels,author,reviewer,viewer}=fixture(t,10);
 const {key,receipt}=store.render(author,spec,pixels);
 assert.equal(receipt.format,"video/mp4");
 assert.equal(receipt.codec,"h264");
 assert.equal(receipt.externalCostHalalas,0);
 assert.throws(()=>store.review(reviewer,key,"wrong"),/INDEPENDENT/);
 const {file}=store.inspect(reviewer,key);
 const child=spawnSync("ffprobe",["-v","error","-protocol_whitelist","pipe","-count_frames",
   "-show_entries","stream=codec_type,codec_name,nb_read_frames","-of","json","pipe:0"],{input:file});
 assert.equal(child.status,0);
 assert.deepEqual(JSON.parse(child.stdout).streams,[{codec_type:"video",codec_name:"h264",nb_read_frames:"10"}]);
 const review=store.review(reviewer,key,createHash("sha256").update(file).digest("hex"));
 assert.deepEqual(store.download(viewer,key).approval,review);
 t.diagnostic(JSON.stringify({key,receipt,approval:review}));
 assert.deepEqual(store.render(author,spec,pixels),{key,receipt});
});
test("26 measured time index, frame digests, alert threshold and access revocation",t=>{
 const {store,spec,pixels,author,reviewer,viewer}=fixture(t,10);
 const {key,receipt}=store.render(author,spec,pixels);
 store.review(reviewer,key,receipt.sha256);
 const params={lumaDelta:90,minChangedPixels:950};
 const result=store.search(viewer,key,params);
 assert.deepEqual(result.hits.map(row=>row.ms),[300,400,500,600]);
 assert.equal(result.alert.firstMs,300);
 assert.ok(result.hits.every(row=>row.frame_sha256.length===64));
 assert.equal(result.sha256,receipt.sha256);
 t.diagnostic(JSON.stringify({key,result}));
 assert.equal(store.search(viewer,key,{...params,minChangedPixels:1300}).alert,null);
 assert.throws(()=>store.search(viewer,key,{...params,lumaDelta:0}),/THRESHOLD/);
 assert.throws(()=>store.search({...viewer,grants:["download"]},key,params),/FORBIDDEN/);
 viewer.approvedSources[0].allowed=false;
 assert.throws(()=>store.search(viewer,key,params),/APPROVAL/);
});

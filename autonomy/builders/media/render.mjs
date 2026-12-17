// Only authorized raw RGB frames enter the encoder. The authenticated caller
// supplies the trusted source index, tenant, storage root and current grants.
import {createHash} from "node:crypto";
import {mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
const limit=32*1024*1024;
const check=(condition,error)=>{if(!condition)throw Error(error)};
const id=s=>typeof s==="string" && /^[A-Za-z0-9_-]{1,96}$/.test(s);
const validSha=s=>typeof s==="string" && /^[a-f0-9]{64}$/.test(s);
const digest=bytes=>createHash("sha256").update(bytes).digest("hex");
const bytes=value=>Buffer.from(JSON.stringify(value));
const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
const permit=(actor,key)=>{
 check(id(actor.tenant)&&id(actor.user)&&Array.isArray(actor.grants)&&actor.grants.includes(key),"FORBIDDEN");
};
function command(binary,args,input) {
 const child=spawnSync(binary,["-v","error","-protocol_whitelist","pipe",...args],{
   input,timeout:12000,maxBuffer:limit,shell:false,env:{PATH:process.env.PATH}
 });
 check(!child.error && child.status===0 && child.stdout.length && !child.stderr.length,"MEDIA_CODEC_FAILURE");
 return child.stdout;
}
export function frameHash(spec,pixels) {
 return digest(Buffer.concat([bytes([spec.width,spec.height,spec.fps,spec.frames]),pixels]));
}
function encode(spec,pixels) {
 const {width,height,fps,frames}=spec;
 const still=frames===1;
 const args=["-nostdin","-f","rawvideo","-pix_fmt","rgb24","-s:v",width+"x"+height,"-framerate",String(fps),"-i","pipe:0",
   "-frames:v",String(frames),"-an","-map_metadata","-1","-threads","1"];
 const options=still?["-c:v","png","-f","image2pipe"]:
   ["-c:v","libx264","-pix_fmt","yuv420p","-crf","18","-movflags","+frag_keyframe+empty_moov","-f","mp4"];
 const encoded=command("ffmpeg",[...args,...options,"pipe:1"],pixels);
 const probe=command("ffprobe",["-show_entries","stream=codec_name,width,height,nb_read_frames",
   "-count_frames","-select_streams","v:0","-of","json","pipe:0"],encoded);
 const stream=JSON.parse(probe).streams[0];
 check(stream.codec_name===(still?"png":"h264")&&stream.width===width&&stream.height===height&&
   Number(stream.nb_read_frames)===frames,"BAD_MEDIA_OUTPUT");
 return {encoded,format:still?"image/png":"video/mp4",codec:stream.codec_name};
}
export function localMedia(root) {
 function folder(ctx) {return join(root,digest(ctx.tenant))}
 function put(ctx,key,data) {
   mkdirSync(folder(ctx),{recursive:true,mode:0o700});
   const path=join(folder(ctx),key);
   try {writeFileSync(path,data,{mode:0o600,flag:"wx"})}
   catch(error){if(error.code!=="EEXIST")throw error;check(readFileSync(path).equals(data),"CONTENT_CONFLICT")}
 }
 function get(ctx,key) {
   try {return readFileSync(join(folder(ctx),key))}
   catch{throw Error("MEDIA_NOT_FOUND")}
 }
 function source(ctx,receipt) {
   const ref=ctx.approvedSources?.find(s=>s.id===receipt.source);
   check(ref && id(ref.id)&&ref.tenant===ctx.tenant&&ref.allowed===true&&ref.digest===receipt.raw_sha256,"NO_SOURCE_APPROVAL");
 }
 function render(ctx,spec,pixels) {
   permit(ctx,"render");
   const {width,height,frames,fps}=spec;
   check(ctx.tenant===spec.tenant&&spec.externalCostHalalas===0,"FOREIGN_OR_PAID");
   check(integer(width,16,1920)&&integer(height,16,1080)&&!(width%2||height%2)&&
     integer(frames,1,600)&&integer(fps,1,60)&&Buffer.isBuffer(pixels)&&pixels.length<=limit&&
     pixels.length===frames*width*height*3,"BAD_FRAMES");
   const raw_sha256=frameHash(spec,pixels);
   source(ctx,{source:spec.source,raw_sha256});
   const {encoded,codec,format}=encode(spec,pixels);
   const sha256=digest(encoded);
   const receipt={tenant:ctx.tenant,author:ctx.user,source:spec.source,raw_sha256,sha256,
     width,height,fps,frames,format,codec,externalCostHalalas:0,bytes:encoded.length};
   const key=digest(bytes(receipt));
   put(ctx,sha256+".bin",encoded);
   put(ctx,key+".json",bytes(receipt));
   return {key,receipt};
 }
 function open(ctx,key) {
   check(validSha(key),"BAD_KEY");
   const manifest=get(ctx,key+".json");
   check(digest(manifest)===key,"BAD_RECEIPT");
   const receipt=JSON.parse(manifest);
   check(receipt.tenant===ctx.tenant&&validSha(receipt.sha256),"FOREIGN_TENANT");
   source(ctx,receipt);
   const file=get(ctx,receipt.sha256+".bin");
   check(digest(file)===receipt.sha256,"BAD_MEDIA_HASH");
   return {file,receipt};
 }
 function review(ctx,key,expected) {
   permit(ctx,"review");
   const {receipt}=open(ctx,key);
   check(ctx.user!==receipt.author&&expected===receipt.sha256,"NO_INDEPENDENT_REVIEW");
   const approval={key,reviewer:ctx.user,sha256:expected,tenant:ctx.tenant};
   put(ctx,key+".approval",bytes(approval));
   return approval;
 }
 function download(ctx,key) {
   permit(ctx,"download");
   const out=open(ctx,key);
   const approval=JSON.parse(get(ctx,key+".approval"));
   check(approval.key===key&&approval.tenant===ctx.tenant&&approval.sha256===out.receipt.sha256&&
     id(approval.reviewer)&&approval.reviewer!==out.receipt.author,"INVALID_APPROVAL");
   return {...out,approval};
 }
 function search(ctx,key,{lumaDelta,minChangedPixels}) {
   permit(ctx,"search");
   const {file,receipt}=download(ctx,key);
   const {width,height,fps,frames,sha256}=receipt;
   const size=width*height;
   check(frames>1&&integer(lumaDelta,1,255)&&integer(minChangedPixels,1,size),"BAD_THRESHOLD");
   const values=command("ffmpeg",["-nostdin","-i","pipe:0","-an","-threads","1","-pix_fmt","gray","-f","rawvideo","pipe:1"],file);
   check(values.length===size*frames,"BAD_DECODE");
   const hits=[];
   for(let i=1;i<frames;i++) {
     let changed=0;
     for(let j=0;j<size;j++) if(Math.abs(values[i*size+j]-values[j])>=lumaDelta)changed++;
     if(changed>=minChangedPixels)hits.push({frame:i,ms:Math.round(i*1000/fps),changed,
       frame_sha256:digest(values.subarray(i*size,(i+1)*size))});
   }
   return {source:receipt.source,sha256,lumaDelta,minChangedPixels,hits,
     alert:hits.length?{id:digest(bytes([key,lumaDelta,minChangedPixels,hits])),firstMs:hits[0].ms}:null};
 }
 return {render,review,download,search,inspect(ctx,key){permit(ctx,"review");return open(ctx,key)}};
}

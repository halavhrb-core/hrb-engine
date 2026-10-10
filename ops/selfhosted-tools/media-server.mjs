import http from 'node:http';
import sharp from 'sharp';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const exec=promisify(execFile);
sharp.concurrency(1);sharp.cache(false);
let active=0;
async function processMedia(kind,payload){
 const {data,width=1080,height=1080}=payload;
 if(typeof data!=='string'||!/^([A-Za-z0-9+/])+={0,2}$/.test(data)||!Number.isInteger(width)||!Number.isInteger(height)||width<64||height<64||width>1920||height>1920)throw new Error('BAD_INPUT');
 const bytes=Buffer.from(data,'base64');
 if(bytes.length>5*1024*1024||bytes.toString('base64')!==data)throw new Error('BAD_INPUT');
 if(kind==='image'){
  const options={limitInputPixels:20_000_000,animated:false};
  const info=await sharp(bytes,options).metadata();
  if(!['jpeg','png','webp'].includes(info.format))throw new Error('UNSUPPORTED_IMAGE');
  const output=await sharp(bytes,options).rotate().resize(width,height,{fit:'inside',withoutEnlargement:true}).webp({quality:80}).toBuffer({resolveWithObject:true});
  return {mime:'image/webp',data:output.data.toString('base64'),width:output.info.width,height:output.info.height};
 }
 if(bytes.length<12||bytes.toString('ascii',4,8)!=='ftyp')throw new Error('UNSUPPORTED_VIDEO');
 const dir=await mkdtemp(join(tmpdir(),'hrb-media-'));
 try{
  const input=join(dir,'input.mp4'),output=join(dir,'output.mp4');
  await writeFile(input,bytes);
  await exec('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-threads','1','-protocol_whitelist','file,pipe','-format_whitelist','mov','-i',input,'-t','30','-vf','scale=w=720:h=1280:force_original_aspect_ratio=decrease:force_divisible_by=2','-c:v','libx264','-preset','veryfast','-crf','28','-threads','1','-c:a','aac','-b:a','96k','-movflags','+faststart','-fs','12000000',output],{timeout:35000,maxBuffer:65536});
  return {mime:'video/mp4',data:(await readFile(output)).toString('base64')};
 }finally{await rm(dir,{recursive:true,force:true});}
}
const server=http.createServer(async(req,res)=>{
 res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
 if(req.method==='GET'&&req.url==='/healthz'){res.end('{"status":"ready"}');return;}
 const kind=req.url==='/v1/image'?'image':req.url==='/v1/video'?'video':null;
 if(req.method!=='POST'||!kind){res.writeHead(404);res.end('{"error":"NOT_FOUND"}');return;}
 if(active>=2){res.writeHead(503);res.end('{"error":"BUSY"}');return;}
 active++;
 try{
  let size=0;const chunks=[];
  for await(const chunk of req){size+=chunk.length;if(size>7_100_000)throw new Error('BODY_TOO_LARGE');chunks.push(chunk);}
  const result=await processMedia(kind,JSON.parse(Buffer.concat(chunks).toString()));
  res.end(JSON.stringify(result));
 }catch{res.writeHead(422);res.end('{"error":"MEDIA_PROCESSING_FAILED"}');}
 finally{active--;}
});
server.requestTimeout=45000;server.headersTimeout=10000;server.maxConnections=8;
server.listen(8120,'0.0.0.0');

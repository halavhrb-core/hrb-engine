import { useEffect, useState } from "react";
import { trpc } from "@/lib/trpc";

export default function LocalContentTools({canPrepare,draft,scope="tenant"}:{canPrepare:boolean;draft?:string;scope?:"tenant"|"platform"}) {
 const [text,setText]=useState("");
 const [language,setLanguage]=useState<"ar"|"en-US">("ar");
 const [kind,setKind]=useState<"image"|"video">("image");
 const [file,setFile]=useState<File|null>(null);
 const [notice,setNotice]=useState("");
 const tenantProofread=trpc.chat.proofread.useMutation();
 const tenantMedia=trpc.chat.prepareMedia.useMutation();
 const ownerProofread=trpc.platformContent.proofread.useMutation();
 const ownerMedia=trpc.platformContent.prepareMedia.useMutation();
 const proofread=scope==="platform"?ownerProofread:tenantProofread;
 const media=scope==="platform"?ownerMedia:tenantMedia;
 useEffect(()=>{if(draft){setText(draft);proofread.reset();}},[draft]);
 const busy=proofread.isPending||media.isPending;
 async function check(){
  setNotice("");proofread.reset();
  try{await proofread.mutateAsync({text,language});}
  catch(e){setNotice(e instanceof Error?e.message:"تعذر التدقيق");}
 }
 async function prepare(){
  setNotice("");media.reset();
  if(!file||file.size>5*1024*1024){setNotice("اختر ملفاً لا يتجاوز 5 ميجابايت");return;}
  try{
   const data=await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();reader.onerror=()=>reject(new Error("تعذرت قراءة الملف"));
    reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.readAsDataURL(file);
   });
   await media.mutateAsync({kind,data,width:1080,height:1080});
  }catch(e){setNotice(e instanceof Error?e.message:"تعذرت معالجة الملف");}
 }
 return <section dir="rtl" aria-label="تجهيز المحتوى" className="space-y-4 rounded-2xl border border-border bg-card p-5">
  <h2 className="font-black text-lg">تدقيق النص وتجهيز الوسائط</h2>
  <p className="text-sm text-muted-foreground">أدخل نصك أو اختر ملفك للحصول على نتيجة قابلة للمراجعة والتحميل.</p>
  <label className="block">النص<textarea disabled={busy} maxLength={20000} rows={6} value={text} onChange={e=>{setText(e.target.value);proofread.reset();}} className="mt-2 block w-full rounded border p-3"/></label>
  <label>لغة التدقيق <select disabled={busy} value={language} onChange={e=>{setLanguage(e.target.value as typeof language);proofread.reset();}} className="rounded border p-2"><option value="ar">العربية</option><option value="en-US">الإنجليزية</option></select></label>
  <button type="button" disabled={!canPrepare||busy||!text.trim()} onClick={()=>void check()} className="mr-3 rounded bg-blue-700 px-4 py-2 text-white disabled:opacity-50">{proofread.isPending?"جارٍ التدقيق…":"دقّق النص"}</button>
  {proofread.data&&<div role="status" className="space-y-2 rounded border p-3">
   <p>اكتمل التدقيق: {proofread.data.matches.length} ملاحظة{proofread.data.truncated?" (تُعرض أول 200 ملاحظة)":""}</p>
   {proofread.data.matches.map((m,i)=><div key={i} className="border-t pt-2"><p>{m.message}</p><p className="text-sm">الموضع: {m.offset+1} · {text.slice(m.offset,m.offset+m.length)}</p>{m.replacements.length>0&&<p className="text-sm">المقترحات: {m.replacements.slice(0,5).map(r=>r.value).join("، ")}</p>}</div>)}
  </div>}
  <div className="space-y-3 border-t pt-4">
   <label>نوع الملف <select disabled={busy} value={kind} onChange={e=>{setKind(e.target.value as typeof kind);setFile(null);media.reset();}} className="rounded border p-2"><option value="image">صورة</option><option value="video">فيديو</option></select></label>
   <p className="text-sm">الحد 5 ميجابايت. الصور JPEG/PNG/WebP إلى WebP بأبعاد قصوى 1080×1080؛ الفيديو MP4 إلى مقطع MP4 مدته القصوى 30 ثانية.</p>
   <input key={kind} type="file" disabled={busy} accept={kind==="image"?"image/jpeg,image/png,image/webp":"video/mp4"} onChange={e=>{setFile(e.target.files?.[0]??null);media.reset();}}/>
   <button type="button" disabled={!canPrepare||busy||!file} onClick={()=>void prepare()} className="rounded bg-blue-700 px-4 py-2 text-white disabled:opacity-50">{media.isPending?"جارٍ التجهيز…":"جهّز الملف"}</button>
   {media.data&&<a className="mr-3 inline-block rounded border px-4 py-2" download={media.data.mime==="image/webp"?"hrb-image.webp":"hrb-video.mp4"} href={"data:"+media.data.mime+";base64,"+media.data.data}>تحميل الملف المجهز</a>}
  </div>
  {!canPrepare&&<p role="status">يتطلب استخدام الأدوات صلاحية تجهيز المحتوى.</p>}
  {notice&&<p role="alert">{notice}</p>}
 </section>;
}

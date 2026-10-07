import { randomUUID, createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { recordAuditEvent } from "../auth/auditRecorder";

export const proofreadInput = z.object({
  text: z.string().min(1).max(20000).refine(t => t.trim().length > 0),
  language: z.enum(["ar", "en-US"]),
}).strict();
export const mediaInput = z.object({
  kind: z.enum(["image", "video"]),
  data: z.string().min(8).max(7_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
  width: z.number().int().min(64).max(1920).default(1080),
  height: z.number().int().min(64).max(1920).default(1080),
}).strict();
const proofreadResponse = z.object({
  language: z.object({code: z.string()}),
  matches: z.array(z.object({
    message: z.string().max(2000), offset: z.number().int().min(0),
    length: z.number().int().min(0),
    replacements: z.array(z.object({value:z.string().max(500)})).max(100),
  })).max(2000),
});
const mediaResponse = z.object({
  data:z.string().max(20_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
  mime:z.enum(["image/webp","video/mp4"]),
  width:z.number().int().positive().optional(), height:z.number().int().positive().optional(),
});
const active = new Map<string, number>();
let total = 0;
async function localRequest(tenantId:string, path:"proofread"|"image"|"video", payload:unknown) {
  if (!tenantId.trim()) throw new TRPCError({code:"FORBIDDEN",message:"تعذر التحقق من المؤسسة"});
  if (total >= 4 || (active.get(tenantId) ?? 0) >= 2)
    throw new TRPCError({code:"TOO_MANY_REQUESTS",message:"الخدمة مشغولة؛ أعد المحاولة بعد قليل"});
  total++; active.set(tenantId,(active.get(tenantId) ?? 0)+1);
  try {
    // Fixed server-owned loopback endpoints; callers cannot choose hosts, paths or credentials.
    const isText = path === "proofread";
    const response = await fetch(isText ? "http://127.0.0.1:18010/v2/check" : "http://127.0.0.1:18120/v1/"+path, {
      method:"POST",redirect:"error",signal:AbortSignal.timeout(40_000),
      headers:{"Content-Type":isText ? "application/x-www-form-urlencoded" : "application/json"},
      body:isText ? new URLSearchParams(payload as Record<string,string>) : JSON.stringify(payload),
    });
    if (!response.ok) throw new Error("LOCAL_SERVICE_FAILED");
    const raw = await response.text();
    if (raw.length > 22_000_000) throw new Error("LOCAL_RESPONSE_TOO_LARGE");
    return JSON.parse(raw);
  } catch {
    throw new TRPCError({code:"BAD_GATEWAY",message:"تعذر إكمال المعالجة المحلية؛ حاول مجدداً أو تواصل مع الدعم"});
  } finally {
    total--; const count=(active.get(tenantId) ?? 1)-1;
    if(count)active.set(tenantId,count);else active.delete(tenantId);
  }
}
async function receipt(ctx:{tenantId:string;user:{id:number}}, operation:string, content:string) {
  const correlationId=randomUUID();
  await recordAuditEvent({
    tenantId:ctx.tenantId,userId:ctx.user.id,action:"local_content_"+operation,
    entityType:"content_preparation",entityId:correlationId,correlationId,
    metadata:{operation,inputSha256:createHash("sha256").update(content).digest("hex"),inputCharacters:content.length},
    auditStatus:"success",
  });
  return correlationId;
}
export async function proofreadLocal(ctx:{tenantId:string;user:{id:number}}, value:z.infer<typeof proofreadInput>) {
  const input=proofreadInput.parse(value);
  const parsed=proofreadResponse.safeParse(await localRequest(ctx.tenantId,"proofread",input));
  if(!parsed.success)throw new TRPCError({code:"BAD_GATEWAY",message:"نتيجة التدقيق غير صالحة"});
  const result=parsed.data;
  if(result.language.code !== input.language || result.matches.some(m=>m.offset+m.length>input.text.length))
    throw new TRPCError({code:"BAD_GATEWAY",message:"نتيجة التدقيق غير صالحة"});
  return {language:input.language,matches:result.matches.slice(0,200),truncated:result.matches.length>200,
    correlationId:await receipt(ctx,"proofread",input.text)};
}
export async function prepareMediaLocal(ctx:{tenantId:string;user:{id:number}}, value:z.infer<typeof mediaInput>) {
  const input=mediaInput.parse(value);
  const decoded=Buffer.from(input.data,"base64");
  if(decoded.length>5*1024*1024 || decoded.toString("base64")!==input.data)
    throw new TRPCError({code:"BAD_REQUEST",message:"الملف غير صالح أو أكبر من 5 ميجابايت"});
  const parsed=mediaResponse.safeParse(await localRequest(ctx.tenantId,input.kind,input));
  if(!parsed.success)throw new TRPCError({code:"BAD_GATEWAY",message:"نتيجة المعالجة غير صالحة"});
  const result=parsed.data;
  if(result.mime !== (input.kind==="image" ? "image/webp":"video/mp4"))
    throw new TRPCError({code:"BAD_GATEWAY",message:"صيغة النتيجة غير صالحة"});
  return {...result,correlationId:await receipt(ctx,input.kind,input.data)};
}

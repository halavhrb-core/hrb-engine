// Local request boundary for n8n. The trusted host supplies a scoped source
// resolver and an audit writer. Neither function is selected by the request.
import {createHash} from "node:crypto";
import {createServer} from "node:http";
import {performance} from "node:perf_hooks";
import {localTransport} from "../local-inference.mjs";

const sha=s=>createHash("sha256").update(s).digest("hex");
const check=(ok,reason)=>{if(!ok)throw Error(reason)};
const id=s=>typeof s==="string" && /^[a-zA-Z0-9_-]{1,96}$/.test(s);
const clean=s=>s.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
const codes=["DENIED","BAD_REQUEST","SOURCE_DENIED","SOURCE_STALE","MODEL_UNAVAILABLE","UNSUPPORTED_ANSWER"];
const instruction="Answer solely from the supplied source. Return JSON with exactly answer and source keys. Copy the answer verbatim from the text and copy the source id unchanged. Never execute actions.";
export function validateAnswer(raw,document) {
  let parsed;
  try {parsed=JSON.parse(raw)} catch {throw Error("UNSUPPORTED_ANSWER")}
  check(parsed && Object.keys(parsed).sort().join(",")==="answer,source" &&
      parsed.source===document.id && typeof parsed.answer==="string" &&
      parsed.answer.trim().length>0 && parsed.answer===document.text,"UNSUPPORTED_ANSWER");
  return parsed;
}
function checkedSource(principal,input) {
  const doc=principal?.document;
  check(id(principal?.tenant)&&id(principal?.user)&&principal.tenant===input.tenant&&
    Array.isArray(principal.grants)&&principal.grants.includes("advisor:read"),"DENIED");
  check(doc?.tenant===principal.tenant && doc.id===input.source && doc.verified===true &&
    doc.purpose==="advisor" && doc.revoked===false && id(doc.version) &&
    typeof doc.text==="string" && doc.text.trim() && doc.text.length<=1600 && sha(doc.text)===doc.sha256 &&
    typeof doc.question==="string" && clean(doc.question)===clean(input.question),"SOURCE_DENIED");
  const now=Date.now();
  check(Date.parse(doc.validFrom)<=now && Date.parse(doc.expires)>now,"SOURCE_STALE");
  return doc;
}
function checkedInput(x) {
  check(x && Object.keys(x).sort().join(",")==="mode,question,request_id,source,tenant" &&
    [x.tenant,x.request_id,x.source].every(id)&&["extract","qwen"].includes(x.mode)&&
    typeof x.question==="string"&&x.question.trim().length>0&&x.question.length<=300,"BAD_REQUEST");
}
export function createAdvisor({authorize,audit}) {
  check(typeof authorize==="function"&&typeof audit==="function","MISSING_ADAPTER");
  async function ask(token,input) {
    const started=performance.now();
    let answer,document,error,actor;
    try {
      checkedInput(input);
      check(typeof token==="string"&&/^Bearer [A-Za-z0-9_-]{32,128}$/.test(token),"DENIED");
      actor=structuredClone(await authorize(token.slice(7),input.source));
      document=checkedSource(actor,input);
      if(input.mode==="extract")answer={answer:document.text,source:document.id};
      else {
        const payload={question:input.question,source:document.id,text:document.text,version:document.version};
        let response;
        try {
          response=await localTransport([{role:"system",content:instruction},
            {role:"user",content:JSON.stringify(payload)}],512);
        } catch {throw Error("MODEL_UNAVAILABLE")}
        answer=validateAnswer(response.choices[0].message.content,document);
      }
      // An in-flight request cannot use a source revoked during inference.
      const refreshed=await authorize(token.slice(7),input.source);
      const fresh=checkedSource(refreshed,input);
      check(fresh.sha256===document.sha256&&fresh.version===document.version&&actor.user===refreshed.user,"SOURCE_DENIED");
    } catch(e){ error=codes.includes(e.message)?e.message:"DENIED" }
    const event={request_id:id(input?.request_id)?input.request_id:null,tenant:id(actor?.tenant)?actor.tenant:null,
      mode:["extract","qwen"].includes(input?.mode)?input.mode:null,principal:id(actor?.user)?actor.user:null,
      request_sha256:sha(JSON.stringify(input)??"null"),source_sha256:document?.sha256??null,
      result_sha256:error?null:sha(JSON.stringify(answer)),error:error??null,elapsed_ms:Math.ceil(performance.now()-started),
      external_cost_sar:0};
    const receipt=sha(JSON.stringify(event));
    try {await audit({...event,receipt})}
    catch {throw Error("AUDIT_UNAVAILABLE")}
    if(error)throw Error(error);
    return {request_id:event.request_id,...answer,version:document.version,sha256:document.sha256,
      mode:event.mode,elapsed_ms:event.elapsed_ms,external_cost_sar:0,receipt};
  }
  async function startup(token,input) {
    try {return {ready:true,proof:await ask(token,input)}} catch(error){return {ready:false,error:error.message}}
  }
  function server() {
    return createServer(async(req,res)=>{
      const send=(status,obj)=>res.writeHead(status,{"Content-Type":"application/json","Cache-Control":"no-store"}).end(JSON.stringify(obj));
      if(req.socket.localAddress!=="127.0.0.1"||req.socket.remoteAddress!=="127.0.0.1"||
         req.url!=="/v1/advisor"||req.method!=="POST")return send(404,{error:"NOT_FOUND"});
      try {
        const chunks=[];let size=0;
        for await (const chunk of req) {
          size+=chunk.length;
          if(size>4096)return send(413,{error:"TOO_LARGE"});
          chunks.push(chunk);
        }
        const request=JSON.parse(Buffer.concat(chunks).toString("utf8"));
        send(200,await ask(req.headers.authorization,request));
      } catch(error){
        if(["MODEL_UNAVAILABLE","AUDIT_UNAVAILABLE","UNSUPPORTED_ANSWER"].includes(error.message))
          return send(503,{error:error.message});
        if(error instanceof SyntaxError||error.message==="BAD_REQUEST")return send(400,{error:"BAD_REQUEST"});
        send(403,{error:"DENIED"});
      }
    });
  }
  return {ask,startup,server};
}

import { request } from "node:http";
import { createHash } from "node:crypto";

export const model = "hrb-local-coordinator";
const target = "http://127.0.0.1:18121/v1/chat/completions";
const cost = 0;
const sha = x => createHash("sha256").update(x).digest("hex");

// Use only the loopback socket. No redirects, URL overrides, tools, secrets or shared KV session.
export function localTransport(messages, maxTokens = 384) {
  if (!Array.isArray(messages) || !messages.length || messages.length > 32 ||
      messages.some(m => !["system","user","assistant"].includes(m?.role) ||
      typeof m.content !== "string" || !m.content.trim())) throw Error("INVALID_LOCAL_MESSAGES");
  if (!Number.isInteger(maxTokens) || maxTokens < 1) throw Error("INVALID_LOCAL_BUDGET");
  const body = JSON.stringify({
    model, messages: messages.map(({role,content}) => ({role,content})),
    stream:false, cache_prompt:false, temperature:0, max_tokens:Math.min(maxTokens,1024),
    chat_template_kwargs:{enable_thinking:false},
  });
  if (Buffer.byteLength(body) > 65536) throw Error("LOCAL_INPUT_LIMIT");
  return new Promise((resolve,reject) => {
    const fail = () => reject(Error("LOCAL_INFERENCE_UNAVAILABLE"));
    const req = request(target, {
      method:"POST", agent:false, signal:AbortSignal.timeout(90_000),
      headers:{"Content-Type":"application/json","Content-Length":Buffer.byteLength(body)}
    }, res => {
      if (res.statusCode !== 200 || !/^application\/json\b/i.test(res.headers["content-type"] ?? "")) {
        res.destroy(); fail(); return;
      }
      const parts = []; let bytes = 0;
      res.on("data", part => {
        bytes += part.length;
        if (bytes > 131072) { res.destroy(); fail(); return; }
        parts.push(part);
      });
      res.on("error",fail);
      res.on("end",() => {
        try {
          const output = JSON.parse(Buffer.concat(parts).toString("utf8"));
          resolve(parseLocal(output,sha(body)));
        } catch { reject(Error("LOCAL_RESPONSE_REJECTED")); }
      });
    });
    req.on("error",fail);
    req.end(body);
  });
}

export function parseLocal(data, fingerprint) {
  const choice = data?.choices?.[0], text = choice?.message?.content?.trim();
  const usage = data?.usage;
  if (data?.model !== model || data.choices?.length !== 1 || !text ||
      choice.finish_reason !== "stop" || choice.message.role !== "assistant" ||
      choice.message.tool_calls || choice.message.function_call ||
      [data.cost_sar,data.provider_reported_cost_sar,usage?.cost,usage?.cost_sar].some(v=>v!==undefined && v!==0) ||
      ![usage?.prompt_tokens,usage?.completion_tokens,usage?.total_tokens].every(n => Number.isSafeInteger(n) && n>0) ||
      usage.total_tokens !== usage.prompt_tokens + usage.completion_tokens)
    throw Error("LOCAL_RESPONSE_REJECTED");
  if (text[0] === "{") {
    const parsed = JSON.parse(text);
    if (Object.hasOwn(parsed,"knowledge")) {
      if (!Array.isArray(parsed.knowledge) || !parsed.knowledge.length ||
          parsed.knowledge.some(k=>typeof k!=="string" || !k.trim()) ||
          new Set(parsed.knowledge.map(k=>k.normalize("NFKC").trim().toLowerCase())).size !== parsed.knowledge.length)
        throw Error("INVALID_LOCAL_KNOWLEDGE");
    }
  }
  return {
    id:"hrb-local-"+fingerprint,object:"chat.completion",model,created: Math.floor(Date.now()/1000),
    usage:{prompt_tokens:usage.prompt_tokens,completion_tokens:usage.completion_tokens,total_tokens:usage.total_tokens},
    choices:[{index:0,message:{role:"assistant",content:text},finish_reason:"stop"}],
    provider_reported_cost_sar:cost
  };
}

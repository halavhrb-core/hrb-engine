import { localTransport, model } from "./local-inference.mjs";
import { randomBytes,createHash } from "node:crypto";

const reference = randomBytes(4).toString("hex");
const start = Date.now();
const result = await localTransport([
  {role:"system",content:"Copy exactly the single unquoted reference supplied in the source. Output the reference only."},
  {role:"user",content:"Source HRB-PROBE. Reference: "+reference}
],64);
if(result.choices[0].message.content!==reference) throw Error("MODEL_REFERENCE_MISMATCH");
console.log(JSON.stringify({
  model,source:"HRB-PROBE",reference_sha256:createHash("sha256").update(reference).digest("hex"),
  request_id:result.id,usage:result.usage,wall_ms:Date.now()-start,
  external_cost_sar:result.provider_reported_cost_sar
}));

import assert from "node:assert/strict";

// Operator input contains version numbers only. Nothing is enabled by default.
// One reviewed commit, an explicit selection, fixed secret IDs, no raw values,
// no secret access from the build, no broad replacement of other bindings.
const groups = {
  gemini: { names:["GEMINI_API_KEY"], env:{} },
  mail: { names:["RESEND_API_KEY"], env:{HRB_MADAR_MAIL_MODE:"enabled", RESEND_FROM:"no-reply@madar.hrb.it.com"}, method:"emailOtp" },
  sms: { names:["TAQNYAT_API_KEY","TAQNYAT_SENDER"], env:{HRB_PHONE_LOGIN_ENABLED:"true"}, method:"phoneOtp" },
  whatsapp: { names:["WHATSAPP_API_TOKEN","WHATSAPP_PHONE_ID","WHATSAPP_OTP_TEMPLATE","WHATSAPP_GRAPH_VERSION"],
    env:{HRB_MADAR_WHATSAPP_LOGIN:"enabled", WHATSAPP_MODE:"production", WHATSAPP_TEMPLATE_LANGUAGE:"ar"}, method:"whatsappOtp" },
};

export function deliveryPlan(raw, sha) {
  const plan = { pins:[], env:{}, methods:[] };
  if (raw === undefined) return plan;
  let input;
  try { input = JSON.parse(raw); } catch { throw Error("Invalid Madar provider version manifest"); }
  assert(input && typeof input === "object" && typeof sha === "string" && /^[a-f0-9]{40}$/.test(sha) &&
    input.commit === sha && Object.keys(input).length === 2, "Provider approval must match the candidate");
  const selected = input.versions;
  assert(selected && typeof selected === "object" && !Array.isArray(selected) &&
    Object.keys(selected).length > 0, "Select approved provider groups");
  for (const [id, pins] of Object.entries(selected)) {
    assert(Object.hasOwn(groups,id), "Unsupported provider");
    const { names, env, method } = groups[id];
    assert(Array.isArray(pins) && pins.length === names.length &&
      pins.every(pin => Number.isSafeInteger(pin) && pin > 0), "Use a pinned version for each setting");
    names.forEach((name,i) => plan.pins.push({name,version:String(pins[i])}));
    Object.assign(plan.env,env);
    if (method) plan.methods.push(method);
  }
  return plan;
}

export async function verifyDeliveryMethods(url, methods, send = fetch) {
  if (!methods.length) return;
  assert(url === "https://hrb.it.com" || /^https:\/\/[a-z0-9-]+---hrb-engine-[a-z0-9.-]+\.run\.app$/.test(url));
  const r = await send(url+"/api/auth/methods",{method:"GET", redirect:"error",
    credentials:"omit", cache:"no-store", signal:AbortSignal.timeout(8000)});
  assert.equal(r.status,200,"Cannot check the selected sign-in methods");
  const report = await r.json();
  for (const method of methods) assert(report?.[method]?.configured === true,
    "Selected Madar sign-in method unavailable: "+method);
}

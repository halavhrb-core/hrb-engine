import test from "node:test";
import assert from "node:assert/strict";
import {deliveryPlan,verifyDeliveryMethods} from "./madar-delivery.mjs";

const commit = "9".repeat(40);
const plan = versions => deliveryPlan(JSON.stringify({commit,versions}),commit);

test("existing deployments are unchanged by default and Gemini remains independent from sign-in",async()=>{
  assert.deepEqual(deliveryPlan(undefined,commit),{pins:[],env:{},methods:[]});
  assert.deepEqual(plan({gemini:[5]}),{pins:[{name:"GEMINI_API_KEY",version:"5"}],env:{},methods:[]});
  await verifyDeliveryMethods("https://hrb.it.com",[],()=>assert.fail("no network expected"));
});
test("a stale approval, unknown service or incomplete credential selection blocks the candidate",()=>{
  for (const versions of [{},{smtp:[1]},{sms:[1]},{mail:["latest"]},{mail:["3,X=Y"]},{whatsapp:[1,2,3,0]},
    {constructor:[2]},{gemini:[-2]},{sms:[1,1.1]},{mail:[Number.MAX_SAFE_INTEGER+1]}]) assert.throws(()=>plan(versions));
  assert.throws(()=>deliveryPlan("bad input",commit));
  assert.throws(()=>deliveryPlan(JSON.stringify({commit,versions:{mail:[1]}}),"f".repeat(40)));
});
test("three selected channels map only to fixed server names and numeric version pins",()=>{
  const delivery=plan({mail:[1],sms:[2,3],whatsapp:[4,5,6,7]});
  assert.deepEqual(delivery.methods,["emailOtp","phoneOtp","whatsappOtp"]);
  assert.equal(delivery.env.RESEND_FROM,"no-reply@madar.hrb.it.com");
  assert.deepEqual(delivery.pins.map(p=>p.name),["RESEND_API_KEY","TAQNYAT_API_KEY","TAQNYAT_SENDER",
    "WHATSAPP_API_TOKEN","WHATSAPP_PHONE_ID","WHATSAPP_OTP_TEMPLATE","WHATSAPP_GRAPH_VERSION"]);
  assert.equal(delivery.env.HRB_MADAR_WHATSAPP_LOGIN,"enabled");
  assert.equal(delivery.env.HRB_PHONE_LOGIN_ENABLED,"true");
  assert.equal(delivery.env.HRB_MADAR_MAIL_MODE,"enabled");
});
test("a missing channel stops promotion without sending a code",async()=>{
  const url="https://candidate---hrb-engine-unit.run.app";
  const request=async (address,opts)=>{
    assert.equal(address,url+"/api/auth/methods");
    assert.equal(opts.method,"GET"); assert.equal(opts.redirect,"error"); assert.equal(opts.body,undefined);
    return Response.json({emailOtp:{configured:true},phoneOtp:{configured:false}});
  };
  await verifyDeliveryMethods(url,["emailOtp"],request);
  await assert.rejects(verifyDeliveryMethods(url,["phoneOtp"],request));
  await assert.rejects(verifyDeliveryMethods(url,["whatsappOtp"],request));
  await assert.rejects(verifyDeliveryMethods("https://example.invalid",["emailOtp"],request));
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { geminiVisionRequest, readGeminiVisionResponse } from "../../server/_core/visionGemini.ts";
const img = {label:"sample",mimeType:"image/png",base64:"aGVsbG8="};
describe("Gemini vision contract",()=>{
  it("uses an official fixed endpoint and header authentication",()=>{
    const r=geminiVisionRequest("gemini-3.1-flash-lite","fake-only","read",[img]);
    assert.equal(r.endpoint,"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent");
    assert.equal(r.headers["x-goog-api-key"],"fake-only");
    assert.ok(!r.endpoint.includes("fake-only")); assert.ok(!r.body.includes("fake-only"));
  });
  it("preserves ordered image bytes and labels",()=>{
    const r=geminiVisionRequest("gemini-3.1-flash-lite","fake-only","read",[img,{...img,label:"second"}]);
    const parts=JSON.parse(r.body).contents[0].parts;
    assert.equal(parts[0].text,"read"); assert.ok(parts[1].text.includes("sample")); assert.equal(parts[2].inline_data.data,img.base64);
    assert.ok(parts[3].text.includes("second")); assert.equal(parts[4].inline_data.mime_type,"image/png");
  });
  it("refuses invalid model URLs and empty credentials",()=>{
    assert.throws(()=>geminiVisionRequest("gemini-x/../../bad","fake","read",[img]));
    assert.throws(()=>geminiVisionRequest("gemini-3.1-flash-lite"," ","read",[img]));
  });
  it("refuses missing or excessive images",()=>{
    assert.throws(()=>geminiVisionRequest("gemini-3.1-flash-lite","fake","read",[]));
    assert.throws(()=>geminiVisionRequest("gemini-3.1-flash-lite","fake","read",Array(19).fill(img)));
  });
  it("extracts public response and usage, excluding internal thought parts",()=>{
    const r=readGeminiVisionResponse({candidates:[{finishReason:"STOP",content:{parts:[{text:"hidden",thought:true},{text:"visible"}]}}],usageMetadata:{promptTokenCount:12,candidatesTokenCount:2,thoughtsTokenCount:3,totalTokenCount:17}});
    assert.deepEqual(r,{text:"visible",inputTokens:12,outputTokens:5,totalTokens:17});
  });
  it("fails closed for missing and blocked responses",()=>{
    assert.throws(()=>readGeminiVisionResponse({candidates:[]}));
    assert.throws(()=>readGeminiVisionResponse({candidates:[{finishReason:"SAFETY",content:{parts:[{text:"blocked"}]}}]}));
    assert.throws(()=>readGeminiVisionResponse({candidates:[{content:{parts:[{text:"hidden",thought:true}]}}]}));
  });
});

import {readFileSync} from "node:fs";
it("selects only tenant-scoped provider credentials and retains external-processing gate",()=>{
 const provider=readFileSync(new URL("../../server/_core/visionProvider.ts",import.meta.url),"utf8");
 const router=readFileSync(new URL("../../server/routers/smartCapture.ts",import.meta.url),"utf8");
 assert.match(provider,/WHERE tenant_id = \$\{tenantId\}/);
 assert.match(provider,/HRB_AI_EXTERNAL_PROCESSING_ENABLED !== "true"/);
 assert.match(provider,/externalProcessingApproved !== true/);
 assert.equal((router.match(/provider_type IN \('openai', 'gemini'\)/g)||[]).length,2);
 assert.match(router,/assertUserConsent/);
});

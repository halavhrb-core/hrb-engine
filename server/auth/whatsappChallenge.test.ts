import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { deliverWhatsAppCode, matchesWhatsApp, newWhatsAppChallenge, whatsappConfigured } from "./whatsappChallenge";

const send = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", send);
  for (const [k, v] of Object.entries({
    HRB_APP_SCOPE:"business", VITE_HRB_APP_SCOPE:"business", K_SERVICE:"hrb-engine",
    HRB_MADAR_WHATSAPP_LOGIN:"enabled", WHATSAPP_MODE:"production",
    WHATSAPP_PHONE_ID:"1234567890", WHATSAPP_OTP_TEMPLATE:"login_ar", WHATSAPP_GRAPH_VERSION:"v25.0",
    WHATSAPP_API_TOKEN:randomUUID(), HRB_ENCRYPTION_KEY:"63".repeat(32),
  })) vi.stubEnv(k,v);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); send.mockReset(); });
it.each([
  ["HRB_MADAR_WHATSAPP_LOGIN",""], ["WHATSAPP_MODE","test"], ["WHATSAPP_API_TOKEN",""],
  ["K_SERVICE","office"], ["HRB_APP_SCOPE","office"], ["WHATSAPP_OTP_TEMPLATE",""],
])("keeps authentication off for missing or out of scope %s", async (key, value) => {
  vi.stubEnv(key, value);
  expect(whatsappConfigured()).toBe(false);
  expect(await deliverWhatsAppCode("+966500000000","123456")).toBe(false);
  expect(send).not.toHaveBeenCalled();
});
it("uses the approved authentication template, keeps leading zeroes and rejects uncertain acceptance", async () => {
  send.mockResolvedValueOnce(Response.json({ messages:[{id:"wamid.test"}] }))
    .mockResolvedValueOnce(Response.json({ messages:[] }))
    .mockResolvedValueOnce(new Response("",{status:403})).mockRejectedValueOnce(Error("timeout"));
  expect(await deliverWhatsAppCode("+966500000000","001234")).toBe(true);
  const [url, request] = send.mock.calls[0];
  expect(url).toBe("https://graph.facebook.com/v25.0/1234567890/messages");
  expect(request.redirect).toBe("error");
  const body = JSON.parse(request.body);
  expect(body.to).toBe("966500000000");
  expect(body.template.components.map((part: any) => part.parameters[0].text)).toEqual(["001234","001234"]);
  for (let i=0;i<3;i++) expect(await deliverWhatsAppCode("+966500000000","001234")).toBe(false);
});
it("binds the proof to the request and accepts only a six-digit code", () => {
  const id=randomUUID(), item=newWhatsAppChallenge(id);
  expect(matchesWhatsApp(id,item.code,item.mac)).toBe(true);
  expect(matchesWhatsApp(randomUUID(),item.code,item.mac)).toBe(false);
  expect(matchesWhatsApp(id,item.code.slice(1),item.mac)).toBe(false);
  expect(matchesWhatsApp(id,item.code,null)).toBe(false);
});

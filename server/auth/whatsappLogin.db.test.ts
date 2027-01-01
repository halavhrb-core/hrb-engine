import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { finishPhone, phoneReady, startPhone } from "./phoneLogin";

// No live provider. Only explicitly selected local test databases are eligible.
const url = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL) : null;
const local = url && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
  && /^\/hrb_(?:test|e2e|acceptance|test_verify_\d{14}_\d+)$/.test(url.pathname) && !url.search;
describe.skipIf(!local)("Madar WhatsApp challenge in PostgreSQL", () => {
  const pool = new pg.Pool({connectionString:process.env.DATABASE_URL});
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
  afterAll(async () => pool.end());
  it("links a verified tenant member and signs in only once, never through SMS", async () => {
    const tenant="wa-"+randomUUID(), person=randomUUID();
    let proof = "";
    const provider = vi.fn(async (endpoint: string, request: RequestInit) => {
      if (!endpoint.startsWith("https://graph.facebook.com/")) throw Error("unexpected network");
      proof=JSON.parse(String(request.body)).template.components[0].parameters[0].text;
      return Response.json({messages:[{id:"wamid.fixture"}]});
    });
    vi.stubGlobal("fetch",provider);
    for (const [k,v] of Object.entries({
      HRB_APP_SCOPE:"business",VITE_HRB_APP_SCOPE:"business",K_SERVICE:"hrb-engine",
      HRB_MADAR_WHATSAPP_LOGIN:"enabled",WHATSAPP_MODE:"production",
      WHATSAPP_API_TOKEN:randomUUID(),WHATSAPP_PHONE_ID:"1234567890",WHATSAPP_GRAPH_VERSION:"v25.0",
      WHATSAPP_OTP_TEMPLATE:"login_ar",HRB_ENCRYPTION_KEY:randomBytes(32).toString("hex"),
      PLATFORM_OWNER_USER_IDS:"",PLATFORM_SUPPORT_USER_IDS:"",
      HRB_PHONE_LOGIN_ENABLED:"true",TAQNYAT_API_KEY:randomUUID(),TAQNYAT_SENDER:"TEST",
    })) vi.stubEnv(k,v);
    await pool.query("insert into tenants(id,name,is_active,plan) values ($1::text,$1::text,true,'trial')",[tenant]);
    const id=(await pool.query("insert into users(openid,role,status,tenant_id) values ($1,'user','active',$2) returning id",[person,tenant])).rows[0].id;
    await pool.query("insert into tenant_memberships(user_open_id,tenant_id,tenant_role,status) values ($1,$2,'member','active')",[person,tenant]);
    expect(await phoneReady("whatsapp")).toBe(true);
    const mobile="+966500000000", ip="192.0.2.79";
    const link=await startPhone(mobile,ip,id,"whatsapp");
    expect(provider).toHaveBeenCalledTimes(1);
    expect(await finishPhone(mobile,link,proof,ip,id,"whatsapp")).toBe(id);
    await pool.query("update phone_login_challenges set created_at=now()-interval '2 minutes' where user_id=$1",[id]);
    const challenge=await startPhone(mobile,ip,undefined,"whatsapp");
    expect(provider).toHaveBeenCalledTimes(2);
    const login=(channel:"whatsapp"|"sms")=>finishPhone(mobile,challenge,proof,ip,undefined,channel);
    expect(await login("sms")).toBeNull();
    expect(await login("whatsapp")).toBe(id);
    expect(await login("whatsapp")).toBeNull();
    expect(provider).toHaveBeenCalledTimes(2);
  },40000);
});

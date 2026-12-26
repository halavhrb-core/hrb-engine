import { zoneOf } from "./agentZones.ts";

const cpanel = "https://business150.web-hosting.com/mcp";
const allowedVersions = new Set(["2025-11-25", "2025-06-18", "2025-03-26"]);
type Target = "cpanel" | "onemcp";
const capabilities = {
  "showcase-hosting": ["office-library", "marketing-websites", "offer-pages", "initial-intake"],
  "showcase-publishing": ["social-media", "advertising", "publish-offers"],
} as const;

// Separate showcase process only. No generic tool execution, question, body,
// user-supplied URL or connection to a tenant data store is accepted.
function connection(agent: string, role: string, provider: Target) {
  if (process.env.HRB_RUNTIME_ZONE !== "showcase" || zoneOf(agent) !== "showcase" ||
      !Object.hasOwn(capabilities, agent) || !(capabilities[agent as keyof typeof capabilities] as readonly string[]).includes(role)) {
    throw Error("SHOWCASE_ROLE_DENIED");
  }
  if (Object.keys(process.env).some(k => /^(DATABASE_URL|REDIS_URL|PG[A-Z_]+|POSTGRES_.*|HRB_(?:QUOTES|SOVEREIGN|DB)_.*|GOOGLE_APPLICATION_CREDENTIALS)$/i.test(k) && process.env[k])) {
    throw Error("SHOWCASE_PRIVATE_ENV_DENIED");
  }
  if (provider === "cpanel") {
    const token = process.env.HRB_CPANEL_MCP_TOKEN;
    return { url: cpanel, auth: token ? "Bearer " + token : undefined };
  }
  if (provider !== "onemcp") throw Error("PROVIDER_DENIED");
  // Only operator-pinned public WordPress installation, never set from a request.
  const site = process.env.HRB_ONEMCP_SITE;
  if (!site || !/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,30}$/.test(site)
      || site.endsWith(".internal") || site.endsWith(".local") || /^https:\/\/(?:.*\.)?hrb\.it\.com$/.test(site)) {
    throw Error("WORDPRESS_SITE_NOT_CONFIGURED");
  }
  const login = process.env.HRB_ONEMCP_USER;
  const password = process.env.HRB_ONEMCP_APP_PASSWORD;
  if (!login || !password || login.includes(":")) throw Error("WORDPRESS_AUTH_REQUIRED");
  return { url: site + "/wp-json/onemcp/v1/mcp", auth: "Basic " + Buffer.from(login + ":" + password).toString("base64") };
}

async function readRpc(response: Response, id: number) {
  const mime = response.headers.get("content-type")?.split(";")[0].trim();
  if (!response.body || (mime !== "application/json" && mime !== "text/event-stream")) throw Error();
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "", total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += value ?? "";
      total += value?.length ?? 0;
      if (total > 512 * 1024) throw Error();
      if (mime === "text/event-stream") {
        const frames = buffer.split(/\r?\n\r?\n/);
        buffer = frames.pop()!;
        for (const block of frames) {
          const raw = block.split(/\r?\n/).filter(s => s.startsWith("data:")).map(s => s.slice(5)).join("\n");
          if (raw && JSON.parse(raw).id === id) return JSON.parse(raw);
        }
      }
      if (done) return JSON.parse(buffer);
    }
  } finally { await reader.cancel().catch(() => {}); }
}

export async function inspectShowcaseMcp(agent: string, role: string, provider: Target) {
  const conn = connection(agent, role, provider);
  const headers: Record<string, string> = {
    Accept: "application/json, text/event-stream", "Content-Type": "application/json",
  };
  if (conn.auth) headers.Authorization = conn.auth;
  const checks: Array<{method:string; http:number}> = [];
  const base = {agent,role,provider,checkedAt:new Date().toISOString(),checks};
  let challenge: string | null = null;
  async function rpc(method: string, params: object, id?: number) {
    const response = await fetch(conn.url, {
      method:"POST", headers, redirect:"error", credentials:"omit", signal:AbortSignal.timeout(12000),
      body:JSON.stringify({jsonrpc:"2.0",id,method,params}),
    });
    checks.push({method,http:response.status});
    if (!response.ok || id === undefined) {
      if (response.status === 401 && /^Bearer\b/i.test(response.headers.get("www-authenticate") ?? "")) challenge = "Bearer";
      await response.body?.cancel();
      if (!response.ok || response.status !== 202) throw Error();
      return;
    }
    const msg = await readRpc(response,id);
    if (msg.jsonrpc !== "2.0" || msg.id !== id || msg.error || !msg.result) throw Error();
    const session = response.headers.get("mcp-session-id");
    if (session && id === 1) headers["Mcp-Session-Id"] = session;
    return msg.result;
  }
  try {
    const reply = await rpc("initialize",{protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:"hrb-"+role,version:"1.0.0"}},1);
    if (!allowedVersions.has(reply.protocolVersion) || !reply.capabilities?.tools) throw Error();
    headers["MCP-Protocol-Version"] = reply.protocolVersion;
    await rpc("notifications/initialized",{});
    const result = await rpc("tools/list",{},2);
    if (!Array.isArray(result.tools) || result.tools.some((t: any) => typeof t?.name !== "string" || t.inputSchema?.type !== "object")) throw Error();
    return {...base,status:"MCP_LIST_VERIFIED",protocol:reply.protocolVersion,toolsOnPage:result.tools.length,
      authenticatedRequest:Boolean(conn.auth), toolCalls:0};
  } catch {
    const code = checks.at(-1)?.http;
    return {...base,status:code === 401 || code === 403 ? "AUTH_REQUIRED" : "MCP_NOT_VERIFIED",challenge,toolCalls:0};
  }
}

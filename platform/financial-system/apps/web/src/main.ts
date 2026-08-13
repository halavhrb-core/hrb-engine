import { createServer, type Server } from "node:http";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { jsonHeaders, loadRuntimeConfig, type RuntimeConfig } from "@hrb/runtime";

export const shell = Object.freeze({
  locale: "ar-SA",
  direction: "rtl",
  state: "runtime-status"
});

const page = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="dark light">
  <title>HRB — النظام المالي المعزول</title>
  <style>
    :root{font-family:system-ui,sans-serif;color:#102a2e;background:#f4f7f6}body{margin:0;display:grid;min-height:100vh;place-items:center}.card{width:min(760px,calc(100% - 32px));background:#fff;border:1px solid #d8e2df;border-radius:18px;padding:28px;box-shadow:0 18px 50px #0d403018}h1{margin-top:0;color:#0e5d4b}.badge{display:inline-block;border-radius:999px;padding:7px 12px;background:#e9f4f0;color:#0e5d4b;font-weight:700}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin-top:22px}.item{border:1px solid #d8e2df;border-radius:12px;padding:16px}.label{color:#56706b;font-size:.9rem}.value{font-weight:800;margin-top:8px}.bad{color:#9d2d20}.good{color:#0e6d48}code{direction:ltr;display:inline-block}small{color:#64746f}</style>
</head>
<body><main class="card">
  <span class="badge">بيئة تحقق معزولة</span>
  <h1>النظام المالي HRB</h1>
  <p>واجهة تشغيلية لفحص الجاهزية فقط. التكاملات الخارجية وZATCA والنشر المالي الإنتاجي معطلة افتراضيًا.</p>
  <section class="grid">
    <div class="item"><div class="label">API</div><div id="api" class="value">جارٍ الفحص…</div></div>
    <div class="item"><div class="label">PostgreSQL</div><div id="database" class="value">جارٍ الفحص…</div></div>
    <div class="item"><div class="label">التكاملات الخارجية</div><div class="value good">معطلة</div></div>
  </section>
  <p><small>لا تُعرض بيانات عميل ولا تُنشأ قيود من هذه الشاشة.</small></p>
</main><script>
const set=(id,text,ok)=>{const el=document.getElementById(id);el.textContent=text;el.className='value '+(ok?'good':'bad')};
fetch('/api/ready',{cache:'no-store'}).then(async r=>({ok:r.ok,body:await r.json()})).then(({ok,body})=>{set('api',ok?'جاهز':'غير جاهز',ok);set('database',body.checks?.database==='ready'?'متصل':'غير متصل',body.checks?.database==='ready')}).catch(()=>{set('api','غير متاح',false);set('database','غير معروف',false)});
</script></body></html>`;

export interface FinancialWeb {
  readonly server: Server;
  readonly config: RuntimeConfig;
  close(): Promise<void>;
}

export function createFinancialWeb(options: {
  readonly environment?: NodeJS.ProcessEnv;
  readonly fetchImplementation?: typeof fetch;
} = {}): FinancialWeb {
  const config = loadRuntimeConfig(options.environment, {
    portVariable: "WEB_HTTP_PORT",
    defaultPort: 8080
  });
  const apiBaseUrl = options.environment?.FINANCIAL_API_BASE_URL || [
    "http:",
    "//",
    options.environment?.FINANCIAL_API_HOST ?? "127.0.0.1",
    ":",
    options.environment?.FINANCIAL_API_PORT ?? "3000"
  ].join("");
  const parsedApiUrl = new URL(apiBaseUrl);
  if (!["http:", "https:"].includes(parsedApiUrl.protocol)) throw new Error("INVALID_API_BASE_URL");
  const fetchImplementation = options.fetchImplementation ?? fetch;

  const server = createServer(async (request, response) => {
    const path = new URL(request.url ?? "/", "http:" + "//localhost").pathname;
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, jsonHeaders());
      response.end(JSON.stringify({ error: "METHOD_NOT_ALLOWED" }));
      return;
    }

    if (path === "/health") {
      response.writeHead(200, jsonHeaders());
      response.end(JSON.stringify({ service: "hrb-financial-web", status: "ok" }));
      return;
    }

    const proxyPaths = new Set(["/api/health", "/api/ready", "/api/v1/capabilities"]);
    if (proxyPaths.has(path)) {
      const targetPath = path.replace(/^\/api/, "");
      try {
        const upstream = await fetchImplementation(new URL(targetPath, parsedApiUrl), {
          headers: { accept: "application/json" },
          signal: AbortSignal.timeout(2_500)
        });
        const body = await upstream.text();
        response.writeHead(upstream.status, jsonHeaders());
        response.end(body);
      } catch {
        response.writeHead(503, jsonHeaders());
        response.end(JSON.stringify({ error: "FINANCIAL_API_UNAVAILABLE" }));
      }
      return;
    }

    if (path === "/") {
      response.writeHead(200, {
        "cache-control": "no-store",
        "content-type": "text/html; charset=utf-8",
        "content-security-policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
        "x-content-type-options": "nosniff",
        "x-frame-options": "DENY"
      });
      response.end(page);
      return;
    }

    response.writeHead(404, jsonHeaders());
    response.end(JSON.stringify({ error: "NOT_FOUND" }));
  });

  return {
    server,
    config,
    async close() {
      if (!server.listening) return;
      await new Promise<void>((resolveClose, reject) => {
        server.close((error) => error ? reject(error) : resolveClose());
      });
    }
  };
}

async function start(): Promise<void> {
  const web = createFinancialWeb();
  web.server.listen(web.config.port, web.config.host, () => {
    process.stdout.write(`${JSON.stringify({
      event: "financial_web_started",
      environment: web.config.appEnvironment,
      host: web.config.host,
      port: web.config.port
    })}\n`);
  });
  const shutdown = async () => {
    await web.close();
    process.exitCode = 0;
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

const executedPath = process.argv[1] === undefined ? undefined : resolve(process.argv[1]);
if (executedPath !== undefined && fileURLToPath(import.meta.url) === executedPath) {
  await start();
}

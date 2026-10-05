import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const mode = process.argv[2] ?? "static";
const scriptDir = fileURLToPath(new URL(".", import.meta.url));
const shellRoot = resolve(scriptDir, "..");

function read(relative) {
  return readFileSync(resolve(shellRoot, relative), "utf8");
}

const pkg = JSON.parse(read("package.json"));
const required = {
  "@capacitor/core": "8.5.2",
  "@capacitor/ios": "8.5.2",
  "@capacitor/app": "8.1.2",
  "@capacitor/camera": "8.2.5",
  "@capacitor/network": "8.0.1",
  "@capacitor/push-notifications": "8.1.3",
};
for (const [name, version] of Object.entries(required)) {
  if (pkg.dependencies?.[name] !== version) {
    throw new Error(`IOS_DEPENDENCY_NOT_PINNED:${name}`);
  }
}
if (pkg.devDependencies?.["@capacitor/cli"] !== "8.5.2") {
  throw new Error("IOS_CAPACITOR_CLI_NOT_PINNED");
}
if (pkg.devDependencies?.typescript !== "5.9.3") {
  throw new Error("IOS_TYPESCRIPT_NOT_PINNED");
}

const config = read("capacitor.config.ts");
if (!config.includes('appId: "com.halavhrb.hrb"')) throw new Error("IOS_BUNDLE_ID_MISSING");
if (!config.includes('appName: "HRB"')) throw new Error("IOS_APP_NAME_MISSING");
if (!/CapacitorHttp\s*:\s*\{[\s\S]*?enabled\s*:\s*true/m.test(config)) {
  throw new Error("IOS_NATIVE_HTTP_NOT_ENABLED");
}
if (!/CapacitorCookies\s*:\s*\{[\s\S]*?enabled\s*:\s*true/m.test(config)) {
  throw new Error("IOS_NATIVE_COOKIES_NOT_ENABLED");
}
if (/server\s*:\s*\{[\s\S]*?url\s*:/m.test(config)) {
  throw new Error("IOS_REMOTE_WEBVIEW_URL_FORBIDDEN");
}

const clientMain = read("../../client/src/main.tsx");
if (!clientMain.includes("installNativeApiTransport();")) {
  throw new Error("IOS_NATIVE_API_TRANSPORT_NOT_INSTALLED");
}
const nativeRuntime = read("../../client/src/lib/nativeRuntime.ts");
if (!nativeRuntime.includes('const HRB_NATIVE_API_ORIGIN = "https://hrb.it.com";')) {
  throw new Error("IOS_NATIVE_API_ORIGIN_MISSING");
}
const app = read("../../client/src/App.tsx");
if (!app.includes('"hrb:native:push-action"')) throw new Error("IOS_PUSH_ACTION_ROUTE_MISSING");
const settings = read("../../client/src/pages/Settings.tsx");
if (!settings.includes("nativeMobile.registerPushDevice")) throw new Error("IOS_PUSH_DEVICE_CLIENT_REGISTRATION_MISSING");
const rootRouters = read("../../server/routers.ts");
if (!rootRouters.includes("nativeMobile: nativeMobileRouter")) throw new Error("IOS_PUSH_DEVICE_ROUTER_NOT_REGISTERED");
const nativeMobile = read("../../server/routers/nativeMobile.ts");
if (!nativeMobile.includes("tenantProcedure") || nativeMobile.includes("publicProcedure")) {
  throw new Error("IOS_PUSH_DEVICE_ROUTER_NOT_TENANT_SCOPED");
}
const mobileMigration = read("../../drizzle/0066_native_mobile_devices.sql");
if (!mobileMigration.includes("UNIQUE (app_id, push_token)")) throw new Error("IOS_PUSH_DEVICE_MIGRATION_MISSING");

const bridge = read("src/native-bridge.ts");
if (/client[_-]?secret|private[_-]?key|api[_-]?key\s*[:=]\s*["'][^"']{8,}/i.test(bridge)) {
  throw new Error("IOS_SECRET_LIKE_CONTENT");
}

if (mode === "prepared") {
  const indexPath = resolve(shellRoot, "www/index.html");
  if (!existsSync(indexPath)) throw new Error("IOS_WWW_MISSING");
  const index = readFileSync(indexPath, "utf8");
  if (!index.includes("hrb-native-bridge.js")) throw new Error("IOS_NATIVE_BRIDGE_NOT_INJECTED");
  if (!existsSync(resolve(shellRoot, "www/hrb-native-bridge.js"))) {
    throw new Error("IOS_NATIVE_BRIDGE_BUNDLE_MISSING");
  }
  const plist = resolve(shellRoot, "ios/App/App/Info.plist");
  if (!existsSync(plist)) throw new Error("IOS_INFO_PLIST_MISSING");
  const plistContent = readFileSync(plist, "utf8");
  if (!plistContent.includes("WKAppBoundDomains") || !plistContent.includes("hrb.it.com")) {
    throw new Error("IOS_APP_BOUND_DOMAIN_MISSING");
  }
}

console.log(`HRB_IOS_VERIFY_${mode.toUpperCase()}=PASS`);

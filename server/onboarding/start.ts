import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";

declare const HRB_ONBOARDING_SOURCE_SHA: string;
const sourceSha = typeof HRB_ONBOARDING_SOURCE_SHA === "string" ? HRB_ONBOARDING_SOURCE_SHA : "UNBUILT";
const databaseUrl = process.env.ONBOARDING_DATABASE_URL;
if (!databaseUrl || process.env.HRB_ONBOARDING_ENV !== "isolated_preview") {
  throw new Error("DEDICATED_ONBOARDING_PREVIEW_CONFIGURATION_REQUIRED");
}
const parsed = new URL(databaseUrl);
if (!/^postgres(?:ql)?:$/.test(parsed.protocol) || !/onboarding|phase1|test|acceptance/.test(parsed.pathname)) {
  throw new Error("DEDICATED_ONBOARDING_DATABASE_REQUIRED");
}
// Set the dedicated URL before dynamically importing canonical DB/env modules.
process.env.DATABASE_URL = databaseUrl;
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error("SESSION_SECRET_REQUIRED");
const publicUrl = new URL(process.env.ONBOARDING_PUBLIC_ORIGIN || "http://127.0.0.1:3401");
if (publicUrl.username || publicUrl.password || publicUrl.pathname !== "/" || publicUrl.search || publicUrl.hash ||
    !(publicUrl.protocol === "https:" || (publicUrl.protocol === "http:" && ["127.0.0.1", "localhost"].includes(publicUrl.hostname)))) {
  throw new Error("INVALID_ONBOARDING_PUBLIC_ORIGIN");
}
process.env.PUBLIC_APP_URL = publicUrl.origin;
const { createOnboardingApp } = await import("./app");
const app = createOnboardingApp(sourceSha, publicUrl.origin);
const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");
app.use(express.static(publicDir, { index: false }));
app.get(["/", "/login", "/subscriber", "/activation", "/dashboard"], (_req, res) => res.sendFile(path.join(publicDir, "onboarding.html")));
app.use((_req, res) => res.status(404).send("المسار خارج نطاق التسجيل والإعداد الأولي"));
const port = Number(process.env.PORT || 3401);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("INVALID_PORT");
app.listen(port, "127.0.0.1", () => console.log(`HRB onboarding preview listening on loopback:${port}`));

import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { ONBOARDING_PAGE_PATHS, readOnboardingConfig } from "./config";

declare const HRB_ONBOARDING_SOURCE_SHA: string;
const sourceSha = typeof HRB_ONBOARDING_SOURCE_SHA === "string" ? HRB_ONBOARDING_SOURCE_SHA : "UNBUILT";
const { databaseUrl, publicOrigin, port, sessionSecret } = readOnboardingConfig(process.env);
// Set isolated database, origin and signing inputs before importing canonical
// modules that capture them. The public platform secret is never reused here.
process.env.DATABASE_URL = databaseUrl;
process.env.PUBLIC_APP_URL = publicOrigin;
process.env.JWT_SECRET = sessionSecret;
const { createOnboardingApp } = await import("./app");
const app = createOnboardingApp(sourceSha, publicOrigin);
const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");
app.use(express.static(publicDir, { index: false }));
app.get(ONBOARDING_PAGE_PATHS, (_req, res) => res.sendFile(path.join(publicDir, "onboarding.html")));
app.use((_req, res) => res.status(404).send("المسار خارج نطاق التسجيل والإعداد الأولي"));
app.listen(port, "127.0.0.1", () => console.log(`HRB onboarding preview listening on loopback:${port}`));


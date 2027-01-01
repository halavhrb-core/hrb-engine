import { randomUUID } from "node:crypto";
import type { Express, Request, Response } from "express";
import { COOKIE_NAME } from "@shared/const";
import { recordAuditEvent } from "./auditRecorder";
import { businessOwner } from "./businessOwner";
import { ownerConnectionStore, ownerConnectionStoreReady } from "./ownerConnectionStore";
import { ownerGoogle } from "./ownerGoogle";
import { ownerMicrosoft } from "./ownerMicrosoft";
import { ConnectionFailure, type ProviderName } from "./ownerProvider";
import { begin, finish, selection, statePrefix, status, disconnect, listItems } from "./ownerConnectionFlow";

import { ownerSnap } from "./ownerSnap";
import { beginSnap, finishSnap, snapStatus } from "./ownerSnapFlow";

type Connector = ProviderName | "snapchat";
const origin = "https://hrb.it.com";
const endpoint = "/api/auth/owner/connections/";
const cookie = (id: Connector) => "__Host-hrb-owner-" + id;
const options = { path: "/", secure: true, httpOnly: true, sameSite: "lax" } as const;
const entry = "/admin/agent-console?connect=google";
const isVersion = (value: unknown) =>
  typeof value === "string" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value);

function ownerSession(req: Request): string | null {
  const session = req.cookies?.[COOKIE_NAME];
  if (
    process.env.HRB_APP_SCOPE !== "business" ||
    req.get("host")?.toLowerCase() !== "hrb.it.com" ||
    !(req.secure || req.get("x-forwarded-proto") === "https") ||
    req.get("authorization") ||
    typeof session !== "string" ||
    !session
  )
    return null;
  return session;
}

type AuditAction = "connect" | "list" | "disconnect";
async function audit(owner: number, id: Connector, action: AuditAction, outcome: string, ok = true) {
  try {
    await recordAuditEvent({
      tenantId: "platform",
      userId: owner,
      action: "elias_" + id + "_" + action,
      entityType: "owner_" + id + "_link",
      correlationId: randomUUID(),
      auditStatus: ok ? "success" : "failure",
      metadata: { outcome },
    });
  } catch {
    // Keep an audit transport failure separate from the committed grant outcome.
    console.warn("Owner link audit unavailable");
  }
}

function prepare(res: Response) {
  res.set("Cache-Control", "private, no-store");
  res.set("Referrer-Policy", "no-referrer");
}
function checkInput(req: Request) {
  if (
    req.get("origin") !== origin ||
    !req.is("application/json") ||
    req.get("x-hrb-owner") !== "1" ||
    (req.get("sec-fetch-site") && req.get("sec-fetch-site") !== "same-origin")
  )
    return false;
  return (
    req.body && typeof req.body === "object" && !Array.isArray(req.body) && !Object.keys(req.query).length
  );
}

async function resolve(actor: number, id: ProviderName) {
  if (!ownerConnectionStoreReady()) throw new ConnectionFailure("unavailable");
  const provider = id === "google" ? ownerGoogle() : await ownerMicrosoft();
  if (!provider) throw new ConnectionFailure("unavailable");
  return { provider, store: ownerConnectionStore(actor, provider.clientId, id) };
}
function resolveSnap(actor: number) {
  const provider = ownerSnap();
  if (!ownerConnectionStoreReady() || !provider) throw new ConnectionFailure("unavailable");
  return { provider, store: ownerConnectionStore(actor, provider.clientId, "snapchat") };
}
function errorCode(e: unknown) {
  return e instanceof ConnectionFailure ? e.code : "temporary";
}

// The two registered callback URIs also serve sign-in. Only owner-initiated transactions
// have our namespace. Ordinary login and sign-up must fall through without cookie changes.
export function registerOwnerConnections(app: Express) {
  for (const id of ["google", "microsoft", "snapchat"] as const) {
    const callback =
      id === "snapchat"
        ? "/api/auth/owner/snapchat/callback"
        : id === "google"
          ? "/api/auth/callback/google"
          : "/api/auth/microsoft/callback";
    app.get(callback, async (req, res, next) => {
      const state = req.query.state;
      const ownerState = (s: unknown) => typeof s === "string" && s.startsWith(statePrefix);
      if (!ownerState(state) && !(Array.isArray(state) && state.some(ownerState))) {
        if (id === "snapchat") return void res.sendStatus(400);
        return next();
      }
      prepare(res);
      const back = (result: string) =>
        res.redirect(
          303,
          (id === "snapchat" ? "/admin/agent-console?connect=snapchat" : entry) +
            "&provider=" +
            id +
            "&result=" +
            result,
        );
      if (typeof state !== "string") return void back("changed");
      const session = ownerSession(req);
      if (!session) return void back("login");
      let owner: number | undefined;
      try {
        const actor = await businessOwner(req);
        if (!actor) return void back("login");
        owner = actor.id;
        const proof = req.cookies?.[cookie(id)];
        if (typeof proof !== "string" || proof.split(".").length !== 2)
          throw new ConnectionFailure("changed");
        const [expected, verifier] = proof.split(".");
        if (state !== expected) throw new ConnectionFailure("changed");
        res.clearCookie(cookie(id), options);
        const result =
          id === "snapchat"
            ? await finishSnap(
                resolveSnap(actor.id),
                state,
                verifier,
                req.query.code,
                req.query.error,
                session,
              )
            : await finish(
                await resolve(actor.id, id),
                state,
                verifier,
                req.query.code,
                req.query.error,
                session,
              );
        await audit(actor.id, id, "connect", result);
        back(result);
      } catch (e) {
        const error = errorCode(e);
        if (owner) await audit(owner, id, "connect", error, false);
        back(error);
      }
    });
    app.post(endpoint + id, async (req, res) => {
      prepare(res);
      const session = ownerSession(req);
      if (!session || !checkInput(req)) return void res.status(403).json({ error: "origin" });
      let owner: number | undefined;
      let action: AuditAction | undefined;
      try {
        const actor = await businessOwner(req);
        if (!actor) return void res.status(403).json({ error: "owner" });
        owner = actor.id;
        const body = req.body;
        if (body.action === "list" || body.action === "disconnect" || body.action === "connect")
          action = body.action;
        const keys = Object.keys(body).sort().join(",");
        const start = ({ url, verifier }: { url: string; verifier: string }) => {
          const state = new URL(url).searchParams.get("state");
          res.cookie(cookie(id), state + "." + verifier, { ...options, maxAge: 600000 });
          res.json({ url });
        };
        if (id === "snapchat" && body.action !== "disconnect") {
          if (keys !== "action") throw new ConnectionFailure("invalid");
          if (body.action === "status") return void res.json(await snapStatus(resolveSnap(actor.id)));
          if (body.action === "connect") return start(await beginSnap(resolveSnap(actor.id), session));
          throw new ConnectionFailure("invalid");
        }
        if (body.action === "disconnect" && keys === "action,version" && isVersion(body.version)) {
          const link = id === "snapchat" ? resolveSnap(actor.id) : await resolve(actor.id, id);
          const result = await disconnect(link, body.version);
          res.clearCookie(cookie(id), options);
          await audit(actor.id, id, "disconnect", "local");
          return void res.json(result);
        }
        if (id === "snapchat") throw new ConnectionFailure("invalid");
        const link = await resolve(actor.id, id);
        if (body.action === "status" && keys === "action") return void res.json(await status(link));
        if (body.action === "connect" && keys === "action,services")
          return start(await begin(link, selection(body.services), session));
        if (
          body.action === "list" &&
          keys === "action,query,service,version" &&
          isVersion(body.version) &&
          typeof body.query === "string" &&
          body.query.length <= 160
        ) {
          const [service] = selection([body.service]);
          const items = await listItems(link, service, body.query, body.version);
          await audit(actor.id, id, "list", service);
          return void res.json({ items });
        }
        throw new ConnectionFailure("invalid");
      } catch (e) {
        const error = errorCode(e);
        if (owner && action) await audit(owner, id, action, error, false);
        res.status(error === "invalid" ? 400 : error === "changed" ? 409 : 503).json({ error });
      }
    });
  }
}

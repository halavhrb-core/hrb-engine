import { lookup } from "node:dns/promises";
import tls from "node:tls";
import { TLS_TIMEOUT_MS } from "../../../../shared/subscriptions-vault";
import { fingerprint } from "../fingerprint";

export interface PeerCertificate {
  subject?: { CN?: string };
  subjectaltname?: string;
  valid_to?: string;
}

export interface DomainInspection {
  hostname: string;
  addresses: string[];
  hostnameMatch: boolean;
  expiresAt: string | null;
  status: "OK" | "HOSTNAME_MISMATCH" | "CERT_EXPIRED" | "TIMEOUT_FALLBACK" | "BLOCKED";
  latencyMs: number;
  cutoffMs: number;
  errorFingerprint: string | null;
  reason: string | null;
  connected: boolean;
}

export interface TlsInspectionDeps {
  lookup: (hostname: string) => Promise<Array<{ address: string }>>;
  connect: (args: { host: string; servername: string; timeoutMs: number }) => Promise<{ certificate: PeerCertificate }>;
  timeoutMs?: number;
}

function dnsNames(certificate: PeerCertificate): string[] {
  const names: string[] = [];
  if (!certificate.subjectaltname) return names;
  for (const part of certificate.subjectaltname.split(",")) {
    const trimmed = part.trim();
    if (trimmed.toLowerCase().startsWith("dns:")) names.push(trimmed.slice(4));
  }
  return names;
}

function nameMatches(host: string, name: string): boolean {
  const candidate = name.trim().toLowerCase().replace(/\.$/, "");
  if (candidate.startsWith("*.")) {
    const suffix = candidate.slice(1);
    const hostLabels = host.split(".");
    const wildLabels = candidate.split(".");
    return host.endsWith(suffix) && hostLabels.length === wildLabels.length && !host.slice(0, -suffix.length).includes(".");
  }
  return host === candidate;
}

export function certificateHostnameMatches(hostname: string, certificate: PeerCertificate): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.$/, "");
  const sans = dnsNames(certificate);
  // DNS SANs are authoritative. The common name is consulted only when the certificate has none.
  const names = sans.length > 0 ? sans : certificate.subject?.CN ? [certificate.subject.CN] : [];
  return names.some(name => nameMatches(host, name));
}

function capTimeout(requested: number | undefined): number {
  if (requested == null || !Number.isFinite(requested)) return TLS_TIMEOUT_MS;
  return Math.min(Math.max(1, Math.floor(requested)), TLS_TIMEOUT_MS);
}

async function defaultLookup(hostname: string): Promise<Array<{ address: string }>> {
  const records = await lookup(hostname, { all: true, verbatim: true });
  return records.map(record => ({ address: record.address }));
}

function defaultConnect(args: { host: string; servername: string; timeoutMs: number }): Promise<{ certificate: PeerCertificate }> {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({
      host: args.host,
      port: 443,
      servername: args.servername,
      rejectUnauthorized: false,
      timeout: args.timeoutMs,
    });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error("TLS_TIMEOUT"));
    }, args.timeoutMs);
    const finish = (error?: Error) => {
      clearTimeout(timer);
      socket.removeAllListeners();
      socket.destroy();
      if (error) reject(error);
    };
    socket.once("secureConnect", () => {
      const certificate = socket.getPeerCertificate() as PeerCertificate;
      clearTimeout(timer);
      socket.end();
      resolve({ certificate });
    });
    socket.once("timeout", () => finish(new Error("TLS_TIMEOUT")));
    socket.once("error", error => finish(error));
  });
}

export async function inspectDomain(hostname: string, deps: Partial<TlsInspectionDeps> = {}): Promise<DomainInspection> {
  const timeoutMs = capTimeout(deps.timeoutMs);
  const started = Date.now();
  const resolveLookup = deps.lookup ?? defaultLookup;
  const connect = deps.connect ?? defaultConnect;
  try {
    const addresses = await resolveLookup(hostname);
    const peer = await connect({ host: hostname, servername: hostname, timeoutMs });
    const hostnameMatch = certificateHostnameMatches(hostname, peer.certificate);
    const expiresAt = peer.certificate.valid_to ? new Date(peer.certificate.valid_to).toISOString() : null;
    const expired = expiresAt ? Date.parse(expiresAt) <= Date.now() : false;
    const status = !hostnameMatch ? "HOSTNAME_MISMATCH" : expired ? "CERT_EXPIRED" : "OK";
    const reason = status === "OK" ? null : status.toLowerCase();
    return {
      hostname,
      addresses: addresses.map(row => row.address),
      hostnameMatch,
      expiresAt,
      status,
      latencyMs: Date.now() - started,
      cutoffMs: timeoutMs,
      errorFingerprint: reason ? fingerprint(reason) : null,
      reason,
      connected: true,
    };
  } catch (error) {
    const timedOut = error instanceof Error && error.message === "TLS_TIMEOUT";
    const reason = timedOut ? `tls_timeout_${timeoutMs}ms` : "tls_lookup_failed";
    return {
      hostname,
      addresses: [],
      hostnameMatch: false,
      expiresAt: null,
      status: timedOut ? "TIMEOUT_FALLBACK" : "BLOCKED",
      latencyMs: Date.now() - started,
      cutoffMs: timeoutMs,
      errorFingerprint: fingerprint(reason),
      reason,
      connected: false,
    };
  }
}

export const LIVE_PROBE_HOSTS = ["HalaVHRB.com", "HRB.it.com"] as const;

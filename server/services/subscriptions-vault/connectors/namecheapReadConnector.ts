import { fingerprint, sha256 } from "../fingerprint";

const REQUIRED_ENV = ["NAMECHEAP_API_USER", "NAMECHEAP_API_KEY", "NAMECHEAP_USERNAME", "NAMECHEAP_CLIENT_IP"] as const;
const READ_COMMANDS = ["namecheap.users.getBalances", "namecheap.domains.getList"] as const;
const ENDPOINT = "https://api.namecheap.com/xml.response";

export interface NamecheapReadResult {
  connectorName: "namecheap";
  status: "OK" | "BLOCKED" | "BLOCKED_MISSING_ENV" | "TIMEOUT_FALLBACK";
  connected: boolean;
  httpStatus: number | null;
  latencyMs: number;
  reason: string | null;
  errorFingerprint: string | null;
  rawHash: string;
  commands: readonly string[];
  balance: number | null;
}

type FetchLike = (url: string, init: { method: "GET"; signal?: AbortSignal }) => Promise<{ status: number; text: () => Promise<string> }>;

function missingKeys(env: NodeJS.ProcessEnv): string[] {
  return REQUIRED_ENV.filter(key => !env[key]?.trim());
}

export async function readNamecheap(options: {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: FetchLike;
  signal?: AbortSignal;
} = {}): Promise<NamecheapReadResult> {
  const env = options.env ?? process.env;
  const started = Date.now();
  const missing = missingKeys(env);
  if (missing.length > 0) {
    const reason = `BLOCKED_MISSING_ENV:${missing.join(",")}`;
    return {
      connectorName: "namecheap",
      status: "BLOCKED_MISSING_ENV",
      connected: false,
      httpStatus: null,
      latencyMs: Date.now() - started,
      reason,
      errorFingerprint: fingerprint(reason),
      rawHash: sha256(reason),
      commands: READ_COMMANDS,
      balance: null,
    };
  }

  const fetchImpl = options.fetchImpl ?? ((url, init) => fetch(url, init));
  const bodies: string[] = [];
  let lastStatus = 0;
  try {
    for (const command of READ_COMMANDS) {
      const url = new URL(ENDPOINT);
      url.searchParams.set("ApiUser", env.NAMECHEAP_API_USER!.trim());
      url.searchParams.set("ApiKey", env.NAMECHEAP_API_KEY!.trim());
      url.searchParams.set("UserName", env.NAMECHEAP_USERNAME!.trim());
      url.searchParams.set("ClientIp", env.NAMECHEAP_CLIENT_IP!.trim());
      url.searchParams.set("Command", command);
      const response = await fetchImpl(url.toString(), { method: "GET", signal: options.signal });
      lastStatus = response.status;
      const body = await response.text();
      bodies.push(body);
      if (response.status === 401 || response.status === 402 || response.status === 403 || !body.includes('Status="OK"')) {
        const reason = `namecheap_${command}_http_${response.status}`;
        return {
          connectorName: "namecheap",
          status: "BLOCKED",
          connected: false,
          httpStatus: response.status,
          latencyMs: Date.now() - started,
          reason,
          errorFingerprint: fingerprint(reason),
          rawHash: sha256(bodies.join("\n")),
          commands: READ_COMMANDS,
          balance: null,
        };
      }
    }
    const available = bodies[0]?.match(/AvailableBalance="([0-9.]+)"/);
    const balance = available ? Number(available[1]) : null;
    return {
      connectorName: "namecheap",
      status: "OK",
      connected: true,
      httpStatus: lastStatus,
      latencyMs: Date.now() - started,
      reason: null,
      errorFingerprint: null,
      rawHash: sha256(bodies.join("\n")),
      commands: READ_COMMANDS,
      balance: Number.isFinite(balance) ? balance : null,
    };
  } catch (error) {
    const aborted = options.signal?.aborted || (error instanceof Error && error.name === "AbortError");
    const reason = aborted ? "namecheap_timeout" : "namecheap_network";
    return {
      connectorName: "namecheap",
      status: aborted ? "TIMEOUT_FALLBACK" : "BLOCKED",
      connected: false,
      httpStatus: lastStatus || null,
      latencyMs: Date.now() - started,
      reason,
      errorFingerprint: fingerprint(reason),
      rawHash: sha256(reason),
      commands: READ_COMMANDS,
      balance: null,
    };
  }
}

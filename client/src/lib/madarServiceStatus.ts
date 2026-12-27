// Only public, fixed, same-origin probes after the authorized PLATFORM_CHECK reply.
export async function readMadarServiceStatus(get: typeof fetch = fetch): Promise<string> {
  async function probe(path: "/ready" | "/api/version") {
    try {
      const res = await get(path, {
        method: "GET", credentials: "omit", cache: "no-store", redirect: "error",
        referrerPolicy: "no-referrer", signal: AbortSignal.timeout(5000),
      });
      if (!res.ok && !(path === "/ready" && res.status === 503)) return null;
      if (!res.headers.get("content-type")?.toLowerCase().includes("application/json")) return null;
      const data = await res.json();
      if (!data || typeof data !== "object" || Array.isArray(data)) return null;
      if (!res.ok && data.ready !== false) return null;
      return data;
    } catch {
      return null;
    }
  }
  const [health, version] = await Promise.all([probe("/ready"), probe("/api/version")]);
  const states = Array.isArray(health?.dependencies) ? health.dependencies : [];
  const state = (name: string) => {
    const entries = states.filter((dep: {name?: unknown} | null) => dep?.name === name);
    return entries.length === 1 ? entries[0].state : undefined;
  };
  const db = state("database");
  const database = db === "ok" ? "تستجيب" : ["failed", "error", "degraded"].includes(db)
    ? "أظهر الفحص مشكلة في الاتصال" : "تعذّر التحقق";
  const commit = version?.service === "hrb-engine" && typeof version?.commit === "string"
    && /^[a-f0-9]{40}$/.test(version.commit) ? version.commit : null;
  const consistent = !!commit && health?.release?.commit === commit && state("release_identity") === "ok";
  const result = health?.ready === false ? "لم تجتز الخدمة فحص الجاهزية"
    : health?.ready === true && db === "ok" && consistent ? "اجتازت الخدمة فحص الجاهزية"
    : "تعذّر التحقق من جاهزية الخدمة";
  return [result + ".", "قاعدة البيانات — " + database, "إصدار الخدمة — " + (commit?.slice(0, 12) ?? "غير متحقق")].join("\n");
}

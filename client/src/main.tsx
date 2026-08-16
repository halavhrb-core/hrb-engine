import { trpc } from "@/lib/trpc";
import { COOKIE_NAME } from "@shared/const";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink } from "@trpc/client";
import { createRoot } from "react-dom/client";
import superjson from "superjson";
import App from "./App";
import "./index.css";
import "./mobile-safe-area.css";

const queryClient = new QueryClient();

/**
 * Analytics is strictly optional. In sovereign/offline environments the two Vite
 * settings are absent, so no third-party request is made and no unresolved URL
 * enters the DOM. When both values are supplied, this preserves the existing
 * Umami integration without putting an endpoint or identifier in HTML markup.
 */
function loadOptionalAnalytics() {
  const endpoint = import.meta.env.VITE_ANALYTICS_ENDPOINT?.trim();
  const websiteId = import.meta.env.VITE_ANALYTICS_WEBSITE_ID?.trim();
  if (!endpoint || !websiteId) return;

  const analytics = document.createElement("script");
  analytics.defer = true;
  analytics.src = `${endpoint.replace(/\/$/, "")}/umami`;
  analytics.dataset.websiteId = websiteId;
  document.head.appendChild(analytics);
}

loadOptionalAnalytics();

/**
 * Navigation is owned by route guards.
 *
 * The main line used to call startLogin() from the global query/mutation error
 * handler, so any failed background or pre-login query (for example the
 * Microsoft readiness probe on the login page itself) kicked off an OAuth
 * redirect and replaced the page the owner was looking at. Errors are reported
 * here; only AuthGuard decides where the user goes.
 */
const reportClientError = (scope: "query" | "mutation", error: unknown) => {
  if (import.meta.env.DEV) {
    console.error(`[HRB API ${scope}]`, error);
  }
};

queryClient.getQueryCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    reportClientError("query", event.query.state.error);
  }
});

queryClient.getMutationCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    reportClientError("mutation", event.mutation.state.error);
  }
});

const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: "/api/trpc",
      transformer: superjson,
      headers() {
        try {
          // HRB OTP/OAuth sessions are stored as explicit access tokens.
          // Sending this token fixes the previous split where REST auth worked
          // but tRPC data calls silently fell back to an unrelated preview cookie.
          const accessToken = localStorage.getItem("hrb_token");
          if (accessToken && accessToken !== "session_active") {
            return { Authorization: `Bearer ${accessToken}` };
          }

          // Preview compatibility: when Safari/WebView blocks iframe cookies,
          // the runtime mirrors the session cookie into sessionStorage.
          const raw = sessionStorage.getItem("manus-cookie");
          if (raw) {
            const prefix = `${COOKIE_NAME}=`;
            const pair = raw.split(";").find(s => s.trim().startsWith(prefix));
            const token = pair?.trim().slice(prefix.length);
            if (token) return { Authorization: `Bearer ${token}` };
          }
        } catch {
          // Browser storage can be unavailable in locked-down contexts.
        }

        return {};
      },
      fetch(input, init) {
        return globalThis.fetch(input, {
          ...(init ?? {}),
          credentials: "include",
        });
      },
    }),
  ],
});

createRoot(document.getElementById("root")!).render(
  <trpc.Provider client={trpcClient} queryClient={queryClient}>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </trpc.Provider>
);

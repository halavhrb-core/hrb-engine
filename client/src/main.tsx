import { trpc } from "@/lib/trpc";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink } from "@trpc/client";
import { createRoot } from "react-dom/client";
import superjson from "superjson";
import App from "./App";
import { installNativeApiTransport, isNativeShell } from "./lib/nativeRuntime";
import "./index.css";
import "./mobile-safe-area.css";
import "./madar.css";

if (import.meta.env.VITE_HRB_APP_SCOPE === "business") {
  document.documentElement.dataset.madar = "business";
}

installNativeApiTransport();

const queryClient = new QueryClient();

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

const reportClientError = (scope: "query" | "mutation", error: unknown) => {
  if (import.meta.env.DEV) console.error(`[HRB API ${scope}]`, error);
};
queryClient.getQueryCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") reportClientError("query", event.query.state.error);
});
queryClient.getMutationCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") reportClientError("mutation", event.mutation.state.error);
});

const trpcClient = trpc.createClient({
  links: [httpBatchLink({
    url: "/api/trpc",
    transformer: superjson,
    headers: () => ({}),
    fetch(input, init) {
      return globalThis.fetch(input, { ...(init ?? {}), credentials: "include" });
    },
  })],
});

createRoot(document.getElementById("root")!).render(
  <trpc.Provider client={trpcClient} queryClient={queryClient}>
    <QueryClientProvider client={queryClient}><App /></QueryClientProvider>
  </trpc.Provider>,
);

// Offline support caches only the application shell/static assets. The worker is
// explicitly forbidden from caching /api responses, authentication, or business data.
if (import.meta.env.PROD && !isNativeShell() && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Offline mode is optional; registration failure must not break the app.
    });
  });
}

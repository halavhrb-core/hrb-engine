import { jsxLocPlugin } from "@builder.io/vite-plugin-jsx-loc";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig, loadEnv, type ProxyOptions } from "vite";

const plugins = [react(), tailwindcss(), jsxLocPlugin()];

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const backendTarget = env.VITE_PROXY_TARGET || "http://127.0.0.1:8081";
  const configuredHosts = (env.VITE_ALLOWED_HOSTS || "")
    .split(",")
    .map(host => host.trim())
    .filter(Boolean);
  const allowedHosts = Array.from(new Set([
    "localhost",
    "127.0.0.1",
    "209.74.88.63",
    ...configuredHosts,
  ]));
  const backendProxy: ProxyOptions = {
    target: backendTarget,
    changeOrigin: true,
    secure: false,
  };
  const proxy = {
    "/api": backendProxy,
    "/health": backendProxy,
    "/ready": backendProxy,
  };

  return {
    plugins,
    resolve: {
      alias: {
        "@": path.resolve(import.meta.dirname, "client", "src"),
        "@shared": path.resolve(import.meta.dirname, "shared"),
        "@assets": path.resolve(import.meta.dirname, "attached_assets"),
      },
    },
    envDir: path.resolve(import.meta.dirname),
    root: path.resolve(import.meta.dirname, "client"),
    publicDir: path.resolve(import.meta.dirname, "client", "public"),
    build: {
      outDir: path.resolve(import.meta.dirname, "dist/public"),
      emptyOutDir: true,
    },
    server: {
      host: "0.0.0.0",
      port: 3000,
      strictPort: true,
      allowedHosts,
      proxy,
      fs: {
        strict: true,
        deny: ["**/.*"],
      },
    },
    preview: {
      host: "0.0.0.0",
      port: 3000,
      strictPort: true,
      allowedHosts,
      proxy,
    },
  };
});

import { jsxLocPlugin } from "@builder.io/vite-plugin-jsx-loc";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";


// The production server also imports this config. Check at Vite startup, not at module load.
const businessOnly: Plugin = {
  name: "hrb-business-only",
  enforce: "pre",
  configResolved(config) {
    if (process.env.VITE_HRB_APP_SCOPE !== "business" || config.env.VITE_HRB_APP_SCOPE !== "business") {
      throw new Error("Expected VITE_HRB_APP_SCOPE=business");
    }
    const root = path.resolve(import.meta.dirname, "apps/business");
    const input = config.build.rollupOptions.input;
    if (path.resolve(config.root) !== root ||
        path.resolve(config.publicDir) !== path.resolve(import.meta.dirname, "client/public") ||
        config.build.lib || config.build.ssr ||
        (input !== undefined && input !== path.join(root, "index.html"))) {
      throw new Error("Unexpected Business entry or public assets");
    }
  },
  load(id) {
    const file = path.relative(import.meta.dirname, id.split("?")[0]).split(path.sep).join("/");
    if (/^(?:apps\/(?!business\/)|platforms\/|client\/src\/(?:.*\/)?(?:Farms|GovernmentServicesPanel|OfficeReadinessPanel|ResidentInvestmentReadiness)\.)/i.test(file)) {
      this.error("Business cannot import another product UI: " + file);
    }
    return null;
  },
};
const plugins = [businessOnly, react(), tailwindcss(), jsxLocPlugin()];

export default defineConfig({
  plugins,
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  envDir: path.resolve(import.meta.dirname),
  root: path.resolve(import.meta.dirname, "apps", "business"),
  publicDir: path.resolve(import.meta.dirname, "client", "public"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
  },
  server: {
    // التطوير محلي فقط؛ لا تعرض Vite أو واجهات الاختبار على شبكة المنشأة.
    host: "127.0.0.1",
    allowedHosts: ["localhost", "127.0.0.1"],
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
  },
});

import { defineConfig } from "vitest/config";
import path from "node:path";
const root=path.resolve(import.meta.dirname,"../..");
export default defineConfig({
  root,
  resolve:{alias:{"@":path.join(root,"client/src"),"@shared":path.join(root,"shared")}},
  test:{environment:"node",maxWorkers:1,include:[
    "client/src/lib/individualSignup.test.ts",
    "client/src/pages/marketingRoutes.test.ts",
    "client/src/navigation/enterpriseNavigation.test.ts",
    "server/_core/activeMembership.test.ts",
    "server/_core/microsoftIdentityBinding.test.ts",
    "server/_core/microsoftPlatformOwnerEmail.test.ts",
    "server/_core/microsoftOAuthPolicy.test.ts",
    "server/routers/msOAuthReadiness.test.ts",
    "server/routers/modules.navigation.test.ts",
    "server/routers/platformObserver.test.ts",
    "server/integrations/socialCredentialProbe.test.ts",
    "server/services/platformObserver.test.ts",
    "server/_core/trialAcceptance.test.ts",
    "server/auth/subscriberSession.test.ts",
    "server/auth/googleIdentity.test.ts",
    "server/auth/googleLink.test.ts",
    "server/auth/otp-login-readiness.test.ts",
    "server/auth/madarMail.test.ts",
    "server/signup-entry-flow.test.ts",
    "server/loginPageEntry.test.ts",
    "server/smart-capture-platform-surface.contract.test.ts",
  ]},
});

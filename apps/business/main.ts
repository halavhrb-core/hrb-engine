import { assertBusinessContext } from "./scope.mjs";

// Check before importing the client. Its existing session and permission checks still apply.
assertBusinessContext(import.meta.env.VITE_HRB_APP_SCOPE, import.meta.env.DEV, window);
void import("@/main");

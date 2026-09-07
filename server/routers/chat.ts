import { aiBusinessServicesRouter } from "./aiBusinessServices";

/**
 * Deprecated transport alias kept only so older generated clients do not crash
 * while HRB migrates from conversational AI to governed business-service actions.
 *
 * There is intentionally no send/history/provider-status chat API here. The
 * mounted `chat` namespace now exposes the exact same service-action contract as
 * aiBusinessServicesRouter: catalog, run, and approval-gated external actions.
 * The customer experience must never render this namespace as a conversation.
 */
export const chatRouter = aiBusinessServicesRouter;

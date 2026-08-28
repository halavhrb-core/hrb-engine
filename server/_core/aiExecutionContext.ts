import { AsyncLocalStorage } from "node:async_hooks";

export interface AiExecutionContext {
  tenantId: string;
  userId: string;
  procedurePath: string;
  externalProcessingApproved: true;
}

const aiExecutionContext = new AsyncLocalStorage<AiExecutionContext>();

export function runWithAiExecutionContext<T>(
  context: AiExecutionContext,
  operation: () => T,
): T {
  return aiExecutionContext.run(context, operation);
}

export function getAiExecutionContext(): AiExecutionContext | undefined {
  return aiExecutionContext.getStore();
}

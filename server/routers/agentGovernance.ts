import { platformOwnerProcedure, router } from "../_core/trpc";
import { agentDispatchInput, enqueueAgentTask } from "../_core/agentDispatch";
import { repairAgentDispatch } from "../_core/agentRepair";

// No receiver, URL, arbitrary text or credential fields are accepted.
export const agentGovernanceRouter = router({
  enqueue: platformOwnerProcedure.input(agentDispatchInput).mutation(async ({ input }) => {
    const receipt = await enqueueAgentTask(input);
    return { ...receipt, connectorCheck: await repairAgentDispatch(input) };
  }),
  verifyDispatch: platformOwnerProcedure.input(agentDispatchInput).mutation(({ input }) => repairAgentDispatch(input)),
});

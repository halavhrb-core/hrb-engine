import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { planDelegation } from "./policy.mjs";

// Supply the reviewed public verification key through the deployment process.
// Never use a key from trigger data, nor a private key, credential or webhook.
export function draftWorkflow(pinnedPublicKey = null) {
  const jsCode = [
    planDelegation.toString(),
    "const pin = " + JSON.stringify(pinnedPublicKey) + ";",
    "const items = $input.all();",
    "const input = items.length === 1 ? items[0].json : null;",
    "return [{ json: planDelegation(input, pin, pin ? require('crypto') : null) }];",
  ].join("\n");
  return {
    name: "Madar | Elias delegation planner | DRAFT v1",
    active: false,
    settings: {
      executionOrder: "v1", timezone: "Asia/Riyadh", callerPolicy: "workflowsFromSameOwner",
      saveDataSuccessExecution: "none", saveDataErrorExecution: "none",
      saveExecutionProgress: false, saveManualExecutions: false,
    },
    nodes: [
      {
        id: "c23bf6ba-01ce-4a2d-b52d-c7d11b5ccebd", name: "Internal owner request",
        type: "n8n-nodes-base.executeWorkflowTrigger", typeVersion: 1,
        position: [0, 0], parameters: {},
      },
      {
        id: "5272bff3-6462-42d7-acb8-2f12cc6de4bf", name: "Plan only",
        type: "n8n-nodes-base.code", typeVersion: 2, position: [260, 0],
        parameters: { mode: "runOnceForAllItems", jsCode },
      },
    ],
    connections: {
      "Internal owner request": { main: [[{ node: "Plan only", type: "main", index: 0 }]] },
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(new URL("./madar-elias.draft.json", import.meta.url),
    JSON.stringify(draftWorkflow(), null, 2) + "\n");
}

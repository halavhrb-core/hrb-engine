export function finalReceipt(value: unknown, expectedId: string, expectedAgent?: string, expectedChildren?: number): boolean;
export function dailySummary(body: unknown, allowedAgents: string[]): {
  status: "SUCCEEDED"; day: string; build: string; count: 29; operations: 841;
  receipts: Array<{request_id: string; agent_id: string; execution_id: string}>;
};
export function validSummary(value: unknown, day: string): value is ReturnType<typeof dailySummary>;

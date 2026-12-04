type SandboxResult = {
  accepted: boolean;
  httpStatus: number;
  uuid: string;
  warnings: string[];
  errors: string[];
};
export function sandboxAvailable(tenantId: string | number | null | undefined): boolean;
export function runSandboxSample(mode: "reporting" | "clearance", tenantId: string | number): Promise<SandboxResult>;

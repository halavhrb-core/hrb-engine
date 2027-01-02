import { createContext } from "react";

type EliasOption = { id: string; name: string; detail: string };
export type EliasMission = EliasOption & { agentId?: string };
export type EliasConnection = { provider?: string; name: string; status: string };

export type EliasTools = {
  agents: EliasOption[];
  missions: EliasMission[];
  canConfigureAI: boolean;
  openRequests?: () => void;
  ask: (id: string, question: string) => Promise<{ summary: string; details?: string }>;
  audit: (id: string) => Promise<string>;
  capabilities: () => Promise<EliasConnection[]>;
};

export const EliasToolsContext = createContext<EliasTools | null>(null);

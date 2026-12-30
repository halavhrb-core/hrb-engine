import { createContext } from "react";

type EliasOption = { id: string; name: string; detail: string };

export type EliasTools = {
  agents: EliasOption[];
  missions: EliasOption[];
  canConfigureAI: boolean;
  ask: (id: string, question: string) => Promise<{ summary: string; details?: string }>;
  audit: (id: string) => Promise<string>;
  capabilities: () => Promise<{ name: string; status: string }[]>;
};

export const EliasToolsContext = createContext<EliasTools | null>(null);

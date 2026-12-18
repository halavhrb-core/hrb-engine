import { inspectShowcaseMcp } from "../server/_core/showcaseMcp.ts";
const [provider="cpanel", agent="showcase-hosting", role="office-library"] = process.argv.slice(2);
const receipt = await inspectShowcaseMcp(agent, role, provider);
console.log(JSON.stringify(receipt));
if (receipt.status !== "MCP_LIST_VERIFIED") process.exitCode=1;

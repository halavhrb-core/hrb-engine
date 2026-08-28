// Purchasing is served by the same tenant-scoped workflow used at the cashier
// entry point, so the request/receipt/match rules cannot drift across pages.
export { default } from "../retail/RetailOperationsPage";

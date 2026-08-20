import AccountingSector from "@/pages/sectors/AccountingSector";

/**
 * The canonical entry point for accounting. The operational workspace already
 * existed under the sector route, so this preserves it and removes the empty
 * duplicate dashboard rather than introducing a third accounting surface.
 */
export default function AccountingDashboard() {
  return <AccountingSector />;
}

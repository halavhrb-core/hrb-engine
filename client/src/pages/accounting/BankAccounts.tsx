import { useEffect, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { mountDesk } from "@/finance/reviewDesk.mjs";
import "@/finance/reviewDesk.css";

export default function BankAccounts() {
  const host = useRef<HTMLDivElement>(null);
  const api = trpc.useUtils().client;
  useEffect(() => {
    if (!host.current) return;
    // Only the date range crosses the network. Use an uncached, scoped API.
    return mountDesk(host.current, range => api.accountingBaseline.bankCandidates.query(range));
  }, [api]);
  return <section dir="rtl" aria-label="المحقق المالي" ref={host} />;
}

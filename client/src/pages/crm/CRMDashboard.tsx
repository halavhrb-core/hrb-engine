import Customers from "../logistics/Customers";
import { trpc } from "@/lib/trpc";
import GovernmentServicesPanel from "./GovernmentServicesPanel";

export default function CRMDashboard() {
  const modules = trpc.modules.current.useQuery(undefined, { staleTime: 60000, retry: 1 });
  const allowed = !modules.isError && modules.isSuccess &&
    modules.data?.access.isPlatformOwner !== true &&
    modules.data?.enabledModules.includes("office_services") &&
    modules.data?.access.permissions.includes("crm");
  return <>{allowed && <GovernmentServicesPanel />}<Customers /></>;
}

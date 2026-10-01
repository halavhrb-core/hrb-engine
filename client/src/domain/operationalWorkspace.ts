import { buildEnterpriseNavigation, type NavigationContext } from "../navigation/enterpriseNavigation";

export type WorkspaceTask = { taskId: string; title: string; status: string; actionTarget: string; priority: string };
const primaryIds = ["smart-capture", "warehouses", "inventory", "manufacturing", "retail", "tasks"];
export function workspaceDestinations(context: NavigationContext) {
  return buildEnterpriseNavigation(context).flatMap(group => group.items.map(item => ({ ...item, icon: group.icon })))
    .filter(item => !["workspace", "automation-center", "dashboard"].includes(item.id));
}
export function primaryDestinations(context: NavigationContext) {
  const items = workspaceDestinations(context);
  return primaryIds.flatMap(id => items.filter(item => item.id === id));
}
export function visibleTasks(tasks: WorkspaceTask[], paths: readonly string[]) {
  // API-provided URLs cannot open owner, external or unregistered routes.
  return tasks.filter(task => task && typeof task.taskId === "string" && typeof task.title === "string"
    && ["PENDING", "IN_PROGRESS"].includes(task.status) && paths.includes(task.actionTarget));
}

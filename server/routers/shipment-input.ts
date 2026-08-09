import { z } from "zod";

export const shipmentListInputSchema = z.object({
  status: z.enum([
    "draft",
    "pending_approval",
    "approved",
    "assigned",
    "in_transit",
    "delivered",
    "pod_confirmed",
    "invoiced",
    "closed",
    "cancelled",
  ]).optional(),
  limit: z.number().int().min(1).max(100).default(50),
}).optional();

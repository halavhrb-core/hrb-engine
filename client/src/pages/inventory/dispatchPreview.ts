export type DispatchPart = {
  id: number;
  name: string;
  sku: string;
  quantity: number | string;
  cost_price: string | number | null;
};

// Only the server can commit stock and create a draft. The page shows a
// preview from inventory cost, never the selling price.
export function dispatchPreview(part: DispatchPart | undefined, quantity: number) {
  if (!part || !Number.isSafeInteger(part.id) || part.id < 1 ||
      !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1_000_000) return null;
  const available = Number(part.quantity);
  if (!Number.isFinite(available) || available < quantity) return null;
  const match = /^(\d+)(?:\.(\d{1,2})0*)?$/.exec(String(part.cost_price));
  if (!match) return null;
  const unitHalalas = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  const totalHalalas = unitHalalas * quantity;
  if (!Number.isSafeInteger(totalHalalas)) return null;
  return { unitHalalas, totalHalalas };
}

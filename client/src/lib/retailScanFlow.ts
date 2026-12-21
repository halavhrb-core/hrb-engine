/**
 * FIFO intake for real cashier scan events. Each physical scan is a separate
 * attempt, even when the same product code is read repeatedly.
 */
export type POSScanSource = "MOBILE_CAMERA" | "KEYBOARD_WEDGE_SCANNER" | "MANUAL";

export type QueuedPOSScan = Readonly<{
  id: number;
  code: string;
  source: POSScanSource;
}>;

export const MAX_PENDING_POS_SCANS = 100;

export type CartLine = {
  sector: "inventory" | "grocery" | "spare_parts";
  id: number;
  sku_ref: string;
  barcode: string | null;
  name: string;
  quantityAvailable: number;
  sellPrice: number;
  vatRate: number;
  quantity: number;
};

export type POSCartState = {
  cart: CartLine[];
  sourceKind: POSScanSource;
  notice: string;
};

/** Resolve the item, quantity and cashier feedback together, even for batched scans. */
export function addPOSUnit(
  state: POSCartState,
  item: Omit<CartLine, "quantity">,
  source?: POSScanSource,
): POSCartState {
  const index = state.cart.findIndex(line => line.sector === item.sector && line.id === item.id);
  const current = state.cart[index];
  // The + button uses the most recent stock reading and cannot recreate a removed line.
  if (!source && !current) return state;
  const stock = source ? item.quantityAvailable : current.quantityAvailable;
  const available = Number.isFinite(stock) && stock > 0 ? stock : 0;
  const quantity = (current?.quantity ?? 0) + 1;
  if (quantity > available) {
    // A lower stock reading must not silently reduce the cashier's existing selection.
    const cart = current && current.quantityAvailable !== available
      ? state.cart.map((line, i) => i === index ? { ...line, quantityAvailable: available } : line)
      : state.cart;
    const notice = available < 1
      ? `الصنف ${item.name} غير متاح في المخزون.`
      : `لم تُضف وحدة أخرى من ${item.name}. بلغت الحد المتاح في المخزون (${available}).`;
    return { ...state, cart, notice };
  }
  const cart = state.cart.slice();
  cart[current ? index : cart.length] = { ...(current ?? item), quantityAvailable: available, quantity };
  return { cart, sourceKind: source ?? state.sourceKind, notice: `أضيف: ${item.name}` };
}

/** Only continuous camera frames are subject to debounce. */
export function suppressRepeatedCameraFrame(
  code: string,
  source: POSScanSource,
  previous: Readonly<{ code: string; at: number }> | null,
  now: number,
): boolean {
  if (source !== "MOBILE_CAMERA" || previous?.code !== code) return false;
  const elapsed = now - previous.at;
  return elapsed >= 0 && elapsed < 1500;
}

/** Never overwrite another unread scan, including an identical barcode. */
export function enqueuePOSScan(queue: readonly QueuedPOSScan[], attempt: QueuedPOSScan): QueuedPOSScan[] {
  if (queue.length >= MAX_PENDING_POS_SCANS) return queue.slice();
  return [...queue, attempt];
}

/** Only the result belonging to the queue head can dequeue that attempt. */
export function completePOSScan(queue: readonly QueuedPOSScan[], id: number): QueuedPOSScan[] {
  return queue[0]?.id === id ? queue.slice(1) : queue.slice();
}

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

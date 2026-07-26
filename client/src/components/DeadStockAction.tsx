export default function DeadStockAction({ item, onAction, itemId, itemName }: { item?: any; onAction?: (action: string) => void; itemId?: string; itemName?: string }) {
  return (
    <div className="flex gap-2">
      <button onClick={() => onAction?.('liquidate')} className="px-3 py-1 text-xs bg-orange-100 text-orange-700 rounded-lg">تصفية</button>
      <button onClick={() => onAction?.('transfer')} className="px-3 py-1 text-xs bg-blue-100 text-blue-700 rounded-lg">نقل</button>
      <button onClick={() => onAction?.('dispose')} className="px-3 py-1 text-xs bg-red-100 text-red-700 rounded-lg">إتلاف</button>
    </div>
  );
}

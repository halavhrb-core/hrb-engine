import { useState } from 'react';

export default function WorkspaceSwitcher() {
  const [open, setOpen] = useState(false);
  return (
    <button
      onClick={() => setOpen(!open)}
      className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-accent transition-colors text-sm"
    >
      <span className="font-semibold">فرع السلي — الرياض</span>
      <span className="text-xs text-muted-foreground">مساحة العمل النشطة</span>
    </button>
  );
}


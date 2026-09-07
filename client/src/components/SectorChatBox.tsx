import { Sparkles } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";

/**
 * Legacy compatibility component.
 *
 * HRB no longer exposes a conversational AI surface to tenant users. Historical
 * sector pages that still render SectorChatBox receive this service-action card
 * instead, so no text prompt, message history, or chat transport can reappear.
 */
export default function SectorChatBox({ sector }: { sector: string; sessionId: string }) {
  return (
    <section className="rounded-2xl border border-violet-500/20 bg-violet-500/5 p-5" dir="rtl">
      <div className="flex items-start gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-500/10">
          <Sparkles className="h-5 w-5 text-violet-600" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="font-black text-foreground">خدمات HRB الذكية لـ {sector}</h3>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            تم إيقاف واجهة الدردشة. اختر خدمة عمل محددة ثم استخدم الرأي أو الاقتراح أو التجهيز أو التنفيذ المحكوم بالصلاحيات.
          </p>
          <Link href="/sectors/ai">
            <Button className="mt-4" size="sm">فتح خدمات النمو الذكية</Button>
          </Link>
        </div>
      </div>
    </section>
  );
}

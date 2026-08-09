import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2, Send, ShieldCheck, Trash2 } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";

type Message = { role: "user" | "assistant"; content: string };

export default function SectorChatBox({ sector, sessionId }: { sector: string; sessionId: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const consent = trpc.system.consentStatus.useQuery(undefined, { retry: false });
  const externalApproved = consent.data?.purposes.ai_external_processing === true;

  const sendMutation = trpc.chat.send.useMutation({
    onSuccess(data) {
      setMessages(previous => [...previous, { role: "assistant", content: data.reply }]);
    },
    onError(error) {
      setMessages(previous => [...previous, { role: "assistant", content: error.message }]);
    },
  });

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages]);

  const send = () => {
    const message = input.trim();
    if (!message || !externalApproved || sendMutation.isPending) return;
    setInput("");
    setMessages(previous => [...previous, { role: "user", content: message }]);
    sendMutation.mutate({ message, sessionId, sector, allowExternalProcessing: true });
  };

  return (
    <div className="flex h-full flex-col rounded-lg border border-[oklch(0.2_0.03_255)] bg-[oklch(0.1_0.02_255)]" dir="rtl">
      <div className="flex items-center justify-between border-b border-[oklch(0.2_0.03_255)] px-4 py-2">
        <span className="text-sm font-semibold text-[oklch(0.7_0.12_85)]">مساعد {sector}</span>
        <Button variant="ghost" size="sm" onClick={() => setMessages([])} aria-label="مسح المحادثة من الشاشة">
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex items-start gap-2 border-b border-amber-900/40 bg-amber-950/20 px-3 py-2 text-xs text-amber-200">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <p>يمنع إدخال أسماء أشخاص أو أرقام هوية أو جوال أو مواقع دقيقة أو بيانات شحن حقيقية. يفحص الخادم الأنماط الحساسة قبل الإرسال.</p>
      </div>

      <div ref={scrollRef} className="min-h-[200px] max-h-[400px] flex-1 space-y-3 overflow-y-auto p-4">
        {messages.length === 0 && <p className="text-center text-sm text-gray-500">اكتب سؤالاً عاماً خالياً من البيانات الشخصية.</p>}
        {messages.map((message, index) => (
          <div key={`${message.role}-${index}`} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[80%] rounded-lg px-3 py-2 text-sm ${message.role === "user" ? "bg-[oklch(0.35_0.15_255)] text-white" : "bg-[oklch(0.15_0.02_255)] text-gray-200"}`}>
              {message.content}
            </div>
          </div>
        ))}
        {sendMutation.isPending && (
          <div className="flex justify-start">
            <div className="rounded-lg bg-[oklch(0.15_0.02_255)] px-3 py-2">
              <Loader2 className="h-4 w-4 animate-spin text-[oklch(0.7_0.12_85)]" />
            </div>
          </div>
        )}
      </div>

      <div className="space-y-3 border-t border-[oklch(0.2_0.03_255)] p-3">
        {!externalApproved && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-200">
            <span>موافقة المعالجة الخارجية غير مسجلة لهذا المستخدم.</span>
            <Link href="/privacy"><Button size="sm" variant="outline"><ShieldCheck className="ml-1 h-4 w-4" />مركز الخصوصية</Button></Link>
          </div>
        )}
        <div className="flex gap-2">
          <Textarea
            value={input}
            onChange={event => setInput(event.target.value)}
            placeholder="اكتب رسالة عامة دون بيانات شخصية..."
            className="h-10 min-h-[40px] resize-none border-[oklch(0.2_0.03_255)] bg-[oklch(0.08_0.02_255)] text-white"
            onKeyDown={event => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                send();
              }
            }}
          />
          <Button onClick={send} disabled={!externalApproved || !input.trim() || sendMutation.isPending} size="sm" className="bg-[oklch(0.35_0.15_255)]">
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * SectorChatBox — مساعد القطاع الموحد
 * يستخدم trpc.chat.send (PostgreSQL session persistence)
 */
import { useState, useRef, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Send, Loader2, Trash2 } from "lucide-react";

type Message = { role: "user" | "assistant"; content: string };

export default function SectorChatBox({ sector, sessionId }: { sector: string; sessionId: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  const sendMut = trpc.chat.send.useMutation({
    onSuccess(data) {
      setMessages(prev => [...prev, { role: "assistant", content: typeof data.reply === "string" ? data.reply : String(data.reply) }]);
    },
    onError(err) {
      setMessages(prev => [...prev, { role: "assistant", content: `خطأ: ${err.message}` }]);
    },
  });

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages]);

  const handleSend = () => {
    const msg = input.trim();
    if (!msg || sendMut.isPending) return;
    setInput("");
    setMessages(prev => [...prev, { role: "user", content: msg }]);
    sendMut.mutate({ message: msg, sessionId, sector });
  };

  return (
    <div className="flex flex-col h-full bg-[oklch(0.1_0.02_255)] rounded-lg border border-[oklch(0.2_0.03_255)]">
      <div className="flex items-center justify-between px-4 py-2 border-b border-[oklch(0.2_0.03_255)]">
        <span className="text-sm font-semibold text-[oklch(0.7_0.12_85)]">مساعد {sector}</span>
        <Button variant="ghost" size="sm" onClick={() => setMessages([])}>
          <Trash2 className="w-4 h-4" />
        </Button>
      </div>
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 min-h-[200px] max-h-[400px]" dir="rtl">
        {messages.length === 0 && <p className="text-gray-500 text-sm text-center">اكتب سؤالك...</p>}
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[80%] rounded-lg px-3 py-2 text-sm ${
              m.role === "user" ? "bg-[oklch(0.35_0.15_255)] text-white" : "bg-[oklch(0.15_0.02_255)] text-gray-200"
            }`}>
              {m.content}
            </div>
          </div>
        ))}
        {sendMut.isPending && (
          <div className="flex justify-start">
            <div className="bg-[oklch(0.15_0.02_255)] rounded-lg px-3 py-2">
              <Loader2 className="w-4 h-4 animate-spin text-[oklch(0.7_0.12_85)]" />
            </div>
          </div>
        )}
      </div>
      <div className="flex gap-2 p-3 border-t border-[oklch(0.2_0.03_255)]">
        <Textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="اكتب رسالتك..."
          className="bg-[oklch(0.08_0.02_255)] border-[oklch(0.2_0.03_255)] text-white resize-none h-10 min-h-[40px]"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
        />
        <Button onClick={handleSend} disabled={sendMut.isPending} size="sm" className="bg-[oklch(0.35_0.15_255)]">
          <Send className="w-4 h-4" />
        </Button>
      </div>
    </div>
  );
}

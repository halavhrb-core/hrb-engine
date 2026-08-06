/**
 * SectorChatBox — مساعد ذكي موحد لجميع القطاعات
 * - يستخدم trpc.chat.send (OpenAI → DeepSeek → Manus Forge)
 * - لا يرسل الطلب مباشرة من المتصفح إلى أي مزود
 * - يحفظ السياق حسب sector + session_id
 */
import { useState, useRef, useEffect } from 'react';
import { trpc } from '@/lib/trpc';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { Send, Bot, User, Loader2, Trash2 } from 'lucide-react';

type Sector = 'logistics' | 'accounting' | 'hr' | 'legal' | 'reports' | 'sales' | 'general';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  ok?: boolean;
  correlation_id?: string;
}

interface SectorChatBoxProps {
  sector: Sector;
  placeholder?: string;
  className?: string;
}

const SECTOR_LABELS: Record<Sector, string> = {
  logistics: 'مساعد اللوجستيات',
  accounting: 'مساعد المحاسبة',
  hr: 'مساعد الموارد البشرية',
  legal: 'المستشار القانوني',
  reports: 'محلل التقارير',
  sales: 'مساعد المبيعات',
  general: 'مساعد HRB',
};

export function SectorChatBox({ sector, placeholder, className = '' }: SectorChatBoxProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [sessionId] = useState(() => `session_${Date.now()}`);
  const scrollRef = useRef<HTMLDivElement>(null);

  const sendMut = trpc.chat.send.useMutation({
    onSuccess(data) {
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: data.message,
        ok: data.ok,
        correlation_id: !data.ok ? data.correlation_id : undefined,
      }]);
    },
    onError() {
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: 'خدمة الذكاء الاصطناعي غير متاحة حالياً.',
        ok: false,
      }]);
    },
  });

  const clearMut = trpc.chat.clearSession.useMutation({
    onSuccess() {
      setMessages([]);
    },
  });

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSend = () => {
    const msg = input.trim();
    if (!msg || sendMut.isPending) return;
    setMessages(prev => [...prev, { role: 'user', content: msg }]);
    setInput('');
    sendMut.mutate({ sector, message: msg, session_id: sessionId });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className={`flex flex-col border border-[oklch(0.22_0.04_255)] rounded-xl overflow-hidden bg-[oklch(0.11_0.025_255)] ${className}`}>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-[oklch(0.22_0.04_255)] bg-[oklch(0.13_0.03_255)]">
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-[oklch(0.70_0.18_264)]" />
          <span className="text-sm font-medium text-white">{SECTOR_LABELS[sector]}</span>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => clearMut.mutate({ sector, session_id: sessionId })}
          className="text-[oklch(0.55_0.01_240)] hover:text-white h-7 px-2"
        >
          <Trash2 className="w-3 h-3" />
        </Button>
      </div>

      {/* Messages */}
      <ScrollArea className="flex-1 min-h-[200px] max-h-[400px] p-3" ref={scrollRef as React.RefObject<HTMLDivElement>}>
        {messages.length === 0 && (
          <div className="text-center text-[oklch(0.45_0.01_240)] text-sm py-8">
            ابدأ المحادثة مع {SECTOR_LABELS[sector]}
          </div>
        )}
        <div className="space-y-3">
          {messages.map((msg, i) => (
            <div key={i} className={`flex gap-2 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
              <div className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 ${
                msg.role === 'user' ? 'bg-[oklch(0.42_0.22_264)]' : 'bg-[oklch(0.25_0.05_255)]'
              }`}>
                {msg.role === 'user' ? <User className="w-3 h-3 text-white" /> : <Bot className="w-3 h-3 text-[oklch(0.70_0.18_264)]" />}
              </div>
              <div className={`max-w-[80%] rounded-lg px-3 py-2 text-sm ${
                msg.role === 'user'
                  ? 'bg-[oklch(0.42_0.22_264)] text-white'
                  : msg.ok === false
                    ? 'bg-red-950 text-red-300 border border-red-800'
                    : 'bg-[oklch(0.16_0.03_255)] text-[oklch(0.88_0.01_240)]'
              }`} dir="auto">
                {msg.content}
                {msg.correlation_id && (
                  <div className="text-xs text-red-500 mt-1">رمز الخطأ: {msg.correlation_id}</div>
                )}
              </div>
            </div>
          ))}
          {sendMut.isPending && (
            <div className="flex gap-2">
              <div className="w-6 h-6 rounded-full bg-[oklch(0.25_0.05_255)] flex items-center justify-center">
                <Bot className="w-3 h-3 text-[oklch(0.70_0.18_264)]" />
              </div>
              <div className="bg-[oklch(0.16_0.03_255)] rounded-lg px-3 py-2">
                <Loader2 className="w-4 h-4 animate-spin text-[oklch(0.70_0.18_264)]" />
              </div>
            </div>
          )}
        </div>
      </ScrollArea>

      {/* Input */}
      <div className="flex gap-2 p-3 border-t border-[oklch(0.22_0.04_255)]">
        <Textarea
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder ?? `اسأل ${SECTOR_LABELS[sector]}...`}
          className="flex-1 min-h-[40px] max-h-[120px] resize-none bg-[oklch(0.13_0.03_255)] border-[oklch(0.22_0.04_255)] text-white text-sm"
          dir="rtl"
          disabled={sendMut.isPending}
        />
        <Button
          onClick={handleSend}
          disabled={!input.trim() || sendMut.isPending}
          className="bg-[oklch(0.42_0.22_264)] hover:bg-[oklch(0.48_0.22_264)] text-white h-auto px-3"
        >
          {sendMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </Button>
      </div>
    </div>
  );
}

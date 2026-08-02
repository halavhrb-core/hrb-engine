import { useState } from "react";
import { useLocation } from "wouter";
import SectorLayout from "@/components/SectorLayout";
import { Brain, MessageSquare, BarChart3, FileText, Truck, ShoppingCart, Users, Scale, Settings, Zap } from "lucide-react";
import { trpc } from "@/lib/trpc";
import AISettingsPage from "@/pages/AISettingsPage";

const NAV_ITEMS = [
  { path: "/sectors/ai", label: "مركز AI", icon: Brain },
  { path: "/sectors/ai/assistant", label: "المساعد العام", icon: MessageSquare },
  { path: "/sectors/ai/logistics", label: "مساعد اللوجستيات", icon: Truck },
  { path: "/sectors/ai/accounting", label: "مساعد المحاسبة", icon: BarChart3 },
  { path: "/sectors/ai/legal", label: "المساعد القانوني", icon: Scale },
  { path: "/sectors/ai/hr", label: "مساعد الموارد البشرية", icon: Users },
  { path: "/sectors/ai/sales", label: "مساعد المبيعات", icon: ShoppingCart },
  { path: "/sectors/ai/reports", label: "مساعد التقارير", icon: FileText },
  { path: "/sectors/ai/settings", label: "إعدادات AI", icon: Settings },
];

const ASSISTANTS = [
  { id: "logistics", label: "مساعد اللوجستيات", icon: Truck, color: "from-blue-500 to-blue-700", taskType: "analysis" as const, context: "أنت مساعد لوجستي متخصص في إدارة الشحنات والأسطول والسائقين. تعمل مع شركة برق غيث اللوجستية في الرياض." },
  { id: "accounting", label: "مساعد المحاسبة", icon: BarChart3, color: "from-amber-500 to-amber-700", taskType: "analysis" as const, context: "أنت مساعد محاسبي متخصص في القيود المحاسبية والتقارير المالية وأنظمة ZATCA السعودية." },
  { id: "legal", label: "المساعد القانوني", icon: Scale, color: "from-purple-500 to-purple-700", taskType: "contracts" as const, context: "أنت مساعد قانوني متخصص في أنظمة المملكة العربية السعودية، نظام العمل، العقود التجارية، وأنظمة النقل." },
  { id: "hr", label: "مساعد الموارد البشرية", icon: Users, color: "from-green-500 to-green-700", taskType: "docs" as const, context: "أنت مساعد موارد بشرية متخصص في نظام العمل السعودي، الرواتب، التوظيف، والأداء الوظيفي." },
  { id: "sales", label: "مساعد المبيعات", icon: ShoppingCart, color: "from-rose-500 to-rose-700", taskType: "general" as const, context: "أنت مساعد مبيعات متخصص في تحليل البيانات، العروض التجارية، وإدارة العملاء." },
  { id: "reports", label: "مساعد التقارير", icon: FileText, color: "from-teal-500 to-teal-700", taskType: "analysis" as const, context: "أنت مساعد تحليل بيانات متخصص في قراءة التقارير وتفسير KPIs وتقديم توصيات مبنية على البيانات." },
];

function AIChat({ assistantId }: { assistantId: string }) {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<{ role: "user" | "ai"; text: string }[]>([]);
  const assistant = ASSISTANTS.find(a => a.id === assistantId) || ASSISTANTS[0];
  const execute = trpc.aiOrchestrator.execute.useMutation({
    onSuccess: (data) => {
      setMessages(prev => [...prev, { role: "ai", text: data.response }]);
    },
    onError: (err) => {
      setMessages(prev => [...prev, { role: "ai", text: `خطأ: ${err.message}` }]);
    }
  });

  const sendMessage = () => {
    if (!input.trim()) return;
    const userMsg = input.trim();
    setMessages(prev => [...prev, { role: "user", text: userMsg }]);
    setInput("");
    execute.mutate({ taskType: assistant.taskType, prompt: userMsg, context: assistant.context });
  };

  const Icon = assistant.icon;
  return (
    <div className="flex flex-col h-full max-h-[calc(100vh-200px)]">
      <div className="flex items-center gap-3 mb-4">
        <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${assistant.color} flex items-center justify-center`}>
          <Icon className="w-5 h-5 text-white" />
        </div>
        <div>
          <h2 className="font-bold text-foreground">{assistant.label}</h2>
          <p className="text-xs text-muted-foreground">مدعوم بـ AI متعدد النماذج</p>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto space-y-3 mb-4 p-4 rounded-xl border border-border bg-secondary/20 min-h-[200px]">
        {messages.length === 0 && (
          <div className="text-center text-muted-foreground text-sm py-8">
            <Icon className="w-8 h-8 mx-auto mb-2 opacity-40" />
            <p>ابدأ المحادثة مع {assistant.label}</p>
          </div>
        )}
        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[80%] px-4 py-2.5 rounded-2xl text-sm ${
              msg.role === "user"
                ? "bg-primary text-primary-foreground"
                : "bg-card border border-border text-foreground"
            }`}>
              {msg.text}
            </div>
          </div>
        ))}
        {execute.isPending && (
          <div className="flex justify-start">
            <div className="px-4 py-2.5 rounded-2xl bg-card border border-border text-sm text-muted-foreground flex items-center gap-2">
              <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              <span>جاري المعالجة...</span>
            </div>
          </div>
        )}
      </div>
      <div className="flex gap-2">
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === "Enter" && !e.shiftKey && sendMessage()}
          placeholder={`اسأل ${assistant.label}...`}
          className="flex-1 px-4 py-2.5 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
        <button
          onClick={sendMessage}
          disabled={execute.isPending || !input.trim()}
          className="px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 disabled:opacity-50 transition-colors"
        >
          إرسال
        </button>
      </div>
    </div>
  );
}

function AIOverview() {
  const [, navigate] = useLocation();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">مركز الذكاء الاصطناعي</h1>
        <p className="text-muted-foreground text-sm mt-1">مساعدون متخصصون لكل قطاع — Model Routing تلقائي</p>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        {ASSISTANTS.map((a) => {
          const Icon = a.icon;
          return (
            <div
              key={a.id}
              onClick={() => navigate(`/sectors/ai/${a.id}`)}
              className="group cursor-pointer p-5 rounded-2xl border border-border bg-card hover:shadow-md hover:-translate-y-0.5 transition-all"
            >
              <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${a.color} flex items-center justify-center mb-3`}>
                <Icon className="w-5 h-5 text-white" />
              </div>
              <h3 className="font-bold text-foreground text-sm mb-1">{a.label}</h3>
              <p className="text-xs text-muted-foreground">اضغط للمحادثة</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function AISector() {
  const [location] = useLocation();
  const renderContent = () => {
    if (location === "/sectors/ai/settings") return <AISettingsPage />;
    const assistantId = location.replace("/sectors/ai/", "");
    if (ASSISTANTS.find(a => a.id === assistantId)) {
      return <AIChat assistantId={assistantId} />;
    }
    return <AIOverview />;
  };
  return (
    <SectorLayout sectorName="مركز الذكاء الاصطناعي" sectorColor="from-violet-600 to-violet-800" navItems={NAV_ITEMS} sectorIcon={Brain}>
      {renderContent()}
    </SectorLayout>
  );
}

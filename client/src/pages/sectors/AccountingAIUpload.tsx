import { useState, useRef } from 'react';
import { Upload, Mic, FileText, Image, FileSpreadsheet, Brain, CheckCircle, AlertCircle, Square } from 'lucide-react';
import { trpc } from '@/lib/trpc';

interface ParsedEntry {
  description: string;
  amount: number;
  type: 'revenue' | 'expense' | 'asset' | 'liability';
  category: string;
  confidence: number;
}

interface Props {
  onEntriesReady: (entries: ParsedEntry[]) => void;
}

export function AccountingAIUpload({ onEntriesReady }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<ParsedEntry[] | null>(null);
  const [error, setError] = useState('');
  const [inputText, setInputText] = useState('');
  const [allowExternalProcessing, setAllowExternalProcessing] = useState(false);
  const [mediaRecorder, setMediaRecorder] = useState<MediaRecorder | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const analyzeText = trpc.accounting.analyzeTextForEntries.useMutation({
    onSuccess: (data) => {
      setResult(data);
      setIsAnalyzing(false);
    },
    onError: (e) => {
      setError(e.message);
      setIsAnalyzing(false);
    }
  });

  const analyzeFile = trpc.accounting.analyzeFileForEntries.useMutation({
    onSuccess: (data) => {
      setResult(data);
      setIsAnalyzing(false);
    },
    onError: (e) => {
      setError(e.message);
      setIsAnalyzing(false);
    }
  });

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsAnalyzing(true);
    setError('');
    setResult(null);
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const base64 = (ev.target?.result as string).split(',')[1];
      analyzeFile.mutate({
        fileName: file.name,
        fileType: file.type,
        base64Content: base64,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleTextAnalyze = () => {
    if (!inputText.trim()) return;
    setIsAnalyzing(true);
    setError('');
    setResult(null);
    if (!allowExternalProcessing) {
      setError('يلزم الموافقة الصريحة قبل إرسال النص المنقح إلى مزود الذكاء الاصطناعي الخارجي');
      setIsAnalyzing(false);
      return;
    }
    analyzeText.mutate({ text: inputText, allowExternalProcessing: true });
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      audioChunksRef.current = [];
      mr.ondataavailable = (e) => audioChunksRef.current.push(e.data);
      mr.onstop = async () => {
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onload = (ev) => {
          const base64 = (ev.target?.result as string).split(',')[1];
          setIsAnalyzing(true);
          analyzeFile.mutate({ fileName: 'voice.webm', fileType: 'audio/webm', base64Content: base64 });
        };
        reader.readAsDataURL(blob);
        stream.getTracks().forEach(t => t.stop());
      };
      mr.start();
      setMediaRecorder(mr);
      setIsRecording(true);
    } catch {
      setError('تعذّر الوصول إلى الميكروفون');
    }
  };

  const stopRecording = () => {
    mediaRecorder?.stop();
    setIsRecording(false);
    setMediaRecorder(null);
  };

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="flex items-center gap-2 bg-purple-600 text-white rounded-lg px-3 py-2 text-sm font-medium active:scale-95 transition-transform hover:bg-purple-700"
      >
        <Brain className="w-4 h-4" />
        تحليل ذكي آمن
      </button>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-end" dir="rtl">
      <div className="bg-white w-full rounded-t-2xl p-5 max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-bold text-gray-900 text-lg">التحليل الذكي للمستندات</h2>
            <p className="text-xs text-gray-500">تحليل النص المنقح متاح بموافقة صريحة؛ الصور والملفات والصوت تبقى مغلقة حتى اكتمال فحص المحتوى الآمن</p>
          </div>
          <button onClick={() => setIsOpen(false)} className="text-gray-400 hover:text-gray-600 text-2xl leading-none">×</button>
        </div>

        {/* خيارات الإدخال */}
        <div className="grid grid-cols-3 gap-3 mb-4">
          {/* رفع ملف */}
          <button
            type="button"
            disabled
            title="قيد التفعيل الآمن"
            className="border-2 border-dashed border-gray-200 rounded-xl p-4 text-center opacity-50 cursor-not-allowed"
          >
            <Upload className="w-8 h-8 text-blue-500 mx-auto mb-2" />
            <p className="text-xs font-medium text-gray-700">ملف</p>
            <p className="text-xs text-gray-400">قيد التفعيل الآمن</p>
          </button>
          <input ref={fileInputRef} type="file" accept=".pdf,.xlsx,.xls,.png,.jpg,.jpeg,.webp" className="hidden" onChange={handleFileUpload} />

          {/* تسجيل صوتي */}
          <button
            type="button"
            disabled
            title="استخدم مسار الصوت الآمن عند اكتمال ربطه بالمحاسبة"
            className="border-2 border-dashed border-gray-200 rounded-xl p-4 text-center opacity-50 cursor-not-allowed"
          >
            {isRecording ? <Square className="w-8 h-8 text-red-500 mx-auto mb-2" /> : <Mic className="w-8 h-8 text-green-500 mx-auto mb-2" />}
            <p className="text-xs font-medium text-gray-700">صوت</p>
            <p className="text-xs text-gray-400">قيد الربط الآمن</p>
          </button>

          {/* نص مباشر */}
          <div className="border-2 border-dashed border-purple-300 rounded-xl p-4 text-center">
            <FileText className="w-8 h-8 text-purple-500 mx-auto mb-2" />
            <p className="text-xs font-medium text-gray-700">نص</p>
            <p className="text-xs text-gray-400">اكتب الوصف</p>
          </div>
        </div>

        {/* حقل النص */}
        <div className="mb-4">
          <textarea
            value={inputText}
            onChange={e => setInputText(e.target.value)}
            placeholder="مثال: تم استلام 5000 ريال من العميل أحمد، وصرف 2000 ريال على ورشة الصيانة..."
            className="w-full border rounded-xl px-3 py-2 text-sm h-24 resize-none"
          />
          <label className="mt-2 flex items-start gap-2 text-xs text-gray-600">
            <input
              type="checkbox"
              checked={allowExternalProcessing}
              onChange={e => setAllowExternalProcessing(e.target.checked)}
              className="mt-0.5"
            />
            <span>أوافق صراحة على إرسال هذا النص المنقح فقط إلى مزود AI الخارجي المفعّل لهذه المؤسسة. البيانات الشخصية المكتشفة تُرفض قبل الإرسال.</span>
          </label>
          <button
            onClick={handleTextAnalyze}
            disabled={!inputText.trim() || !allowExternalProcessing || isAnalyzing}
            className="mt-2 w-full bg-purple-600 disabled:bg-gray-300 text-white rounded-xl py-2.5 font-bold text-sm"
          >
            {isAnalyzing ? '⏳ جاري التحليل...' : '🧠 تحليل بالذكاء الاصطناعي'}
          </button>
        </div>

        {/* خطأ */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-3 mb-4 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" />
            <p className="text-sm text-red-700">{error}</p>
          </div>
        )}

        {/* النتائج */}
        {result && result.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-green-500" />
              <h3 className="font-bold text-gray-800">القيود المقترحة ({result.length})</h3>
            </div>
            {result.map((entry, idx) => (
              <div key={idx} className="bg-gray-50 rounded-xl border p-3">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <p className="font-medium text-gray-900 text-sm">{entry.description}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                        entry.type === 'revenue' ? 'bg-green-100 text-green-700' :
                        entry.type === 'expense' ? 'bg-red-100 text-red-700' :
                        entry.type === 'asset' ? 'bg-blue-100 text-blue-700' :
                        'bg-orange-100 text-orange-700'
                      }`}>
                        {entry.type === 'revenue' ? 'إيراد' : entry.type === 'expense' ? 'مصروف' : entry.type === 'asset' ? 'أصل' : 'التزام'}
                      </span>
                      <span className="text-xs text-gray-500">{entry.category}</span>
                      <span className="text-xs text-gray-400">ثقة: {Math.round(entry.confidence * 100)}%</span>
                    </div>
                  </div>
                  <p className="text-base font-bold text-blue-700 mr-3">{entry.amount.toLocaleString('ar-SA')} ر.س</p>
                </div>
              </div>
            ))}
            <button
              onClick={() => { onEntriesReady(result); setIsOpen(false); }}
              className="w-full bg-blue-600 text-white rounded-xl py-3 font-bold"
            >
              تحويل إلى قيود محاسبية ✓
            </button>
          </div>
        )}

        {result && result.length === 0 && (
          <div className="text-center py-6 text-gray-400">
            <Brain className="w-10 h-10 mx-auto mb-2 opacity-30" />
            <p className="text-sm">لم يتم العثور على بيانات مالية في المستند</p>
          </div>
        )}
      </div>
    </div>
  );
}

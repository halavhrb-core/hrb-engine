/**
 * HRB · قطاع المطابقة — بطاقة الأصل بالإجراءات السبعة
 */
import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  Truck, MapPin, Star, Clock, DollarSign, Phone, Navigation,
  Calendar, ChevronDown, ChevronUp, AlertCircle, CheckCircle2,
  Search, Loader2,
} from "lucide-react";

type MatchResult = {
  assetId: string;
  plateNo: string;
  ownerTenantId: string;
  bodyCode: string;
  distanceToPickupKm: number;
  etaToPickupHours: number;
  tripDistanceKm: number;
  price: { net: string; vat: string; total: string; bodyCode: string; distanceKm: number; minChargeApplied: boolean; notes: string[] };
  reputation: { composite: number; confidence: string; sampleCount: number };
  advanceBookingOnly: boolean;
  totalScore: number;
  actions: Array<{ code: string; labelAr: string; primary: boolean; enabled: boolean; payload?: Record<string, unknown> }>;
};

export default function MatchingSector() {
  const [form, setForm] = useState({
    originLat: 24.5, originLng: 46.8,
    destLat: 24.9, destLng: 47.2,
    weightTon: 2, immediateDispatch: true,
    maxSearchRadiusKm: 150,
  });
  const [results, setResults] = useState<MatchResult[] | null>(null);
  const [exclusions, setExclusions] = useState<Array<{ assetId: string; plateNo: string; stage: string; reasonAr: string }>>([]);
  const [marketSignal, setMarketSignal] = useState<{ supplyCount: number; demandCount: number; zoneCode: string } | null>(null);
  const [selectedCard, setSelectedCard] = useState<MatchResult | null>(null);
  const [activeAction, setActiveAction] = useState<string | null>(null);
  const [showExclusions, setShowExclusions] = useState(false);

  const searchMutation = trpc.matching.search.useMutation({
    onSuccess: (data) => {
      setResults(data.matches as MatchResult[]);
      setExclusions(data.exclusions);
      setMarketSignal(data.marketSignal);
      toast.success(`وُجد ${data.matches.length} أصل مطابق من أصل ${data.searchedCount} مفحوص`);
    },
    onError: (e) => toast.error(e.message),
  });

  const { data: tariffs } = trpc.matching.getTariffs.useQuery();

  const handleSearch = () => {
    searchMutation.mutate({
      ...form,
      requiredCapabilities: ["FREIGHT"],
      reeferHours: 0,
      expectedWaitingHours: 0,
      overnightNights: 0,
      openDemandCount: 3,
    });
  };

  const handleAction = (result: MatchResult, actionCode: string) => {
    if (!result.actions.find((a) => a.code === actionCode)?.enabled) {
      toast.error("هذا الإجراء غير متاح الآن");
      return;
    }
    setSelectedCard(result);
    setActiveAction(actionCode);
  };

  const confidenceBadge = (c: string) =>
    c === "high" ? "bg-green-100 text-green-800" :
    c === "medium" ? "bg-yellow-100 text-yellow-800" :
    "bg-gray-100 text-gray-700";

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto" dir="rtl">
      {/* ── رأس الصفحة ── */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">محرك المطابقة</h1>
          <p className="text-sm text-gray-500 mt-1">
            4 طبقات ترشيح · تسعير ذكي · إجراءات الضغطة الواحدة
          </p>
        </div>
        {marketSignal && (
          <div className="flex gap-3 text-sm">
            <span className="bg-blue-50 text-blue-700 px-3 py-1 rounded-full">
              عرض: {marketSignal.supplyCount}
            </span>
            <span className="bg-orange-50 text-orange-700 px-3 py-1 rounded-full">
              طلب: {marketSignal.demandCount}
            </span>
            <span className="bg-gray-50 text-gray-700 px-3 py-1 rounded-full">
              المنطقة: {marketSignal.zoneCode}
            </span>
          </div>
        )}
      </div>

      {/* ── نموذج البحث ── */}
      <Card>
        <CardHeader><CardTitle className="text-base">معايير البحث</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <Label>خط عرض الأصل</Label>
              <Input type="number" step="0.001" value={form.originLat}
                onChange={(e) => setForm({ ...form, originLat: Number(e.target.value) })} />
            </div>
            <div>
              <Label>خط طول الأصل</Label>
              <Input type="number" step="0.001" value={form.originLng}
                onChange={(e) => setForm({ ...form, originLng: Number(e.target.value) })} />
            </div>
            <div>
              <Label>الحمولة (طن)</Label>
              <Input type="number" step="0.5" value={form.weightTon}
                onChange={(e) => setForm({ ...form, weightTon: Number(e.target.value) })} />
            </div>
            <div>
              <Label>نطاق البحث (كم)</Label>
              <Input type="number" value={form.maxSearchRadiusKm}
                onChange={(e) => setForm({ ...form, maxSearchRadiusKm: Number(e.target.value) })} />
            </div>
          </div>
          <Button className="mt-4" onClick={handleSearch} disabled={searchMutation.isPending}>
            {searchMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin ml-2" /> : <Search className="w-4 h-4 ml-2" />}
            بحث عن أصول مطابقة
          </Button>
        </CardContent>
      </Card>

      {/* ── نتائج المطابقة ── */}
      {results && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-lg">{results.length} نتيجة مطابقة</h2>
            {exclusions.length > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setShowExclusions(!showExclusions)}>
                {showExclusions ? <ChevronUp className="w-4 h-4 ml-1" /> : <ChevronDown className="w-4 h-4 ml-1" />}
                {exclusions.length} مستبعَد
              </Button>
            )}
          </div>

          {results.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="py-12 text-center text-gray-400">
                <Truck className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p>لا توجد أصول مطابقة — جرّب توسيع نطاق البحث</p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {results.map((r, i) => (
                <AssetCard key={r.assetId} result={r} rank={i + 1} onAction={handleAction} />
              ))}
            </div>
          )}

          {/* المستبعَدون */}
          {showExclusions && exclusions.length > 0 && (
            <Card className="border-red-100 bg-red-50/30">
              <CardHeader><CardTitle className="text-sm text-red-700">الأصول المستبعَدة</CardTitle></CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {exclusions.map((ex) => (
                    <div key={ex.assetId} className="flex items-center gap-3 text-sm">
                      <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                      <span className="font-mono text-gray-600">{ex.plateNo}</span>
                      <Badge variant="outline" className="text-xs">{ex.stage}</Badge>
                      <span className="text-gray-500">{ex.reasonAr}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* ── التعرفات ── */}
      {tariffs && (
        <Card>
          <CardHeader><CardTitle className="text-base">جدول التعرفة</CardTitle></CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-gray-500">
                    <th className="text-right py-2 pr-2">الفئة</th>
                    <th className="text-right py-2">الرسم الأساسي</th>
                    <th className="text-right py-2">السعر/كم</th>
                    <th className="text-right py-2">الحد الأدنى</th>
                  </tr>
                </thead>
                <tbody>
                  {tariffs.map((t) => (
                    <tr key={t.bodyCode} className="border-b hover:bg-gray-50">
                      <td className="py-2 pr-2 font-medium">{t.labelAr}</td>
                      <td className="py-2">{t.baseFee} ر.س</td>
                      <td className="py-2">{t.rate} ر.س</td>
                      <td className="py-2">{t.minCharge} ر.س</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── Dialog الإجراء ── */}
      {selectedCard && activeAction && (
        <ActionDialog
          result={selectedCard}
          actionCode={activeAction}
          onClose={() => { setSelectedCard(null); setActiveAction(null); }}
        />
      )}
    </div>
  );
}

// ── بطاقة الأصل ───────────────────────────────────────────
function AssetCard({
  result, rank, onAction,
}: {
  result: MatchResult;
  rank: number;
  onAction: (r: MatchResult, code: string) => void;
}) {
  const rankColors = ["bg-yellow-400", "bg-gray-300", "bg-orange-400"];
  const rankColor = rankColors[rank - 1] ?? "bg-blue-100";

  return (
    <Card className="relative overflow-hidden hover:shadow-md transition-shadow">
      {/* شارة الترتيب */}
      <div className={`absolute top-3 left-3 w-7 h-7 ${rankColor} rounded-full flex items-center justify-center text-xs font-bold`}>
        {rank}
      </div>

      <CardContent className="pt-5 pb-4 space-y-3">
        {/* رأس البطاقة */}
        <div className="flex items-start justify-between">
          <div>
            <p className="font-bold text-lg">{result.plateNo}</p>
            <p className="text-xs text-gray-500">{result.bodyCode}</p>
          </div>
          {result.advanceBookingOnly && (
            <Badge className="bg-yellow-100 text-yellow-800 text-xs">حجز مسبق فقط</Badge>
          )}
        </div>

        <Separator />

        {/* المعلومات الرئيسية */}
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div className="flex items-center gap-1.5 text-gray-600">
            <MapPin className="w-3.5 h-3.5 text-blue-500" />
            <span>{result.distanceToPickupKm} كم</span>
          </div>
          <div className="flex items-center gap-1.5 text-gray-600">
            <Clock className="w-3.5 h-3.5 text-green-500" />
            <span>{result.etaToPickupHours.toFixed(1)} ساعة</span>
          </div>
          <div className="flex items-center gap-1.5 text-gray-600">
            <Star className="w-3.5 h-3.5 text-yellow-500" />
            <span>{result.reputation.composite}</span>
            <span className={`text-xs px-1.5 py-0.5 rounded-full ${
              result.reputation.confidence === "high" ? "bg-green-100 text-green-700" :
              result.reputation.confidence === "medium" ? "bg-yellow-100 text-yellow-700" :
              "bg-gray-100 text-gray-600"
            }`}>
              {result.reputation.confidence === "high" ? "موثوق" :
               result.reputation.confidence === "medium" ? "متوسط" : "مبدئي"}
            </span>
          </div>
          <div className="flex items-center gap-1.5 font-semibold text-gray-800">
            <DollarSign className="w-3.5 h-3.5 text-purple-500" />
            <span>{Number(result.price.total).toLocaleString("ar-SA")} ر.س</span>
          </div>
        </div>

        {/* درجة المطابقة */}
        <div className="flex items-center gap-2">
          <div className="flex-1 bg-gray-100 rounded-full h-1.5">
            <div
              className="bg-blue-500 h-1.5 rounded-full transition-all"
              style={{ width: `${result.totalScore * 100}%` }}
            />
          </div>
          <span className="text-xs text-gray-500">{(result.totalScore * 100).toFixed(0)}%</span>
        </div>

        <Separator />

        {/* الإجراءات السبعة */}
        <div className="space-y-2">
          {/* الإجراء الأساسي */}
          {result.actions.filter((a) => a.primary).map((action) => (
            <Button
              key={action.code}
              className="w-full"
              disabled={!action.enabled}
              onClick={() => onAction(result, action.code)}
            >
              {action.enabled ? <CheckCircle2 className="w-4 h-4 ml-2" /> : <Clock className="w-4 h-4 ml-2" />}
              {action.labelAr}
            </Button>
          ))}

          {/* الإجراءات الثانوية */}
          <div className="grid grid-cols-3 gap-1.5">
            {result.actions.filter((a) => !a.primary).map((action) => (
              <Button
                key={action.code}
                variant="outline"
                size="sm"
                className="text-xs h-8"
                disabled={!action.enabled}
                onClick={() => onAction(result, action.code)}
              >
                {action.code === "BOOK_LATER" && <Calendar className="w-3 h-3 ml-1" />}
                {action.code === "SHOW_PRICE" && <DollarSign className="w-3 h-3 ml-1" />}
                {action.code === "SHOW_RATING" && <Star className="w-3 h-3 ml-1" />}
                {action.code === "SHOW_ETA" && <Clock className="w-3 h-3 ml-1" />}
                {action.code === "CONTACT" && <Phone className="w-3 h-3 ml-1" />}
                {action.code === "TRACK_LIVE" && <Navigation className="w-3 h-3 ml-1" />}
                {action.labelAr}
              </Button>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ── Dialog الإجراء ────────────────────────────────────────
function ActionDialog({
  result, actionCode, onClose,
}: {
  result: MatchResult;
  actionCode: string;
  onClose: () => void;
}) {
  const action = result.actions.find((a) => a.code === actionCode);
  if (!action) return null;

  const renderContent = () => {
    switch (actionCode) {
      case "BOOK_NOW":
      case "BOOK_LATER":
        return (
          <div className="space-y-3 text-sm">
            <p className="text-gray-600">تأكيد حجز المركبة <strong>{result.plateNo}</strong></p>
            <div className="bg-blue-50 p-3 rounded-lg space-y-1">
              <div className="flex justify-between"><span>المسافة</span><span>{result.tripDistanceKm} كم</span></div>
              <div className="flex justify-between"><span>الإجمالي</span><strong>{Number(result.price.total).toLocaleString("ar-SA")} ر.س</strong></div>
            </div>
            <Button className="w-full" onClick={() => { toast.success("تم إرسال طلب الحجز"); onClose(); }}>
              تأكيد الحجز
            </Button>
          </div>
        );
      case "SHOW_PRICE":
        const lines = (action?.payload?.["lines"] as Array<{ label: string; amount: string }> | undefined) ?? [];
        return (
          <div className="space-y-2 text-sm">
            {lines.map((l, i) => (
              <div key={i} className="flex justify-between border-b pb-1">
                <span className="text-gray-600">{l.label}</span>
                <span>{Number(l.amount).toLocaleString("ar-SA")} ر.س</span>
              </div>
            ))}
            <div className="flex justify-between pt-1">
              <span>الضريبة 15%</span>
              <span>{Number(action.payload?.vat).toLocaleString("ar-SA")} ر.س</span>
            </div>
            <div className="flex justify-between font-bold text-base border-t pt-2">
              <span>الإجمالي</span>
              <span>{Number(action.payload?.total).toLocaleString("ar-SA")} ر.س</span>
            </div>
          </div>
        );
      case "SHOW_RATING":
        return (
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-2">
              <span className="text-3xl font-bold">{String(action?.payload?.composite ?? "")}</span>
              <div>
                <p className="font-medium">{String((action?.payload?.["badge"] as string) ?? "")}</p>
                <p className="text-gray-500 text-xs">{result.reputation.sampleCount} تقييم</p>
              </div>
            </div>
            {Object.entries((action.payload?.dimensions as Record<string, string>) ?? {}).map(([k, v]) => (
              <div key={k} className="flex justify-between">
                <span className="text-gray-600">{k}</span>
                <div className="flex items-center gap-2">
                  <div className="w-24 bg-gray-100 rounded-full h-1.5">
                    <div className="bg-yellow-400 h-1.5 rounded-full" style={{ width: `${(Number(v) / 5) * 100}%` }} />
                  </div>
                  <span>{v}</span>
                </div>
              </div>
            ))}
          </div>
        );
      case "SHOW_ETA":
        return (
          <div className="space-y-2 text-sm">
            <div className="flex justify-between"><span>المسافة للاستلام</span><span>{String((action?.payload?.["distanceKm"] as number) ?? 0)} كم</span></div>
            <div className="flex justify-between"><span>وقت الوصول</span><span>{Number(action.payload?.toPickupHours).toFixed(1)} ساعة</span></div>
          </div>
        );
      default:
        return <p className="text-gray-500 text-sm">قريباً — {action.labelAr}</p>;
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent dir="rtl">
        <DialogHeader>
          <DialogTitle>{action.labelAr} — {result.plateNo}</DialogTitle>
        </DialogHeader>
        {renderContent()}
      </DialogContent>
    </Dialog>
  );
}


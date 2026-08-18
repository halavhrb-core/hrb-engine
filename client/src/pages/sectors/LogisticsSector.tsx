import { useNavigate } from "react-router-dom";
import SectorLayout from "@/components/SectorLayout";
import { ArrowLeft, CircleDollarSign, FileText, MapPin, Navigation, Package, ShieldAlert, Truck, User, Users } from "lucide-react";
const NAV_ITEMS=[
  {path:"/logistics/trips",label:"الرحلات",icon:MapPin,desc:"إدارة الرحلات ومسارات التشغيل"},
  {path:"/logistics/shipments",label:"الشحنات",icon:Package,desc:"الشحنات وحالاتها وبياناتها"},
  {path:"/logistics/fleet",label:"الأسطول",icon:Truck,desc:"المركبات وحالة الأسطول"},
  {path:"/logistics/tracking",label:"التتبع المباشر",icon:Navigation,desc:"متابعة الحركة والتتبع"},
  {path:"/logistics/drivers",label:"السائقون",icon:User,desc:"السائقون والملفات التشغيلية"},
  {path:"/logistics/transport-requests",label:"طلبات النقل",icon:FileText,desc:"طلبات النقل قبل تحويلها للتشغيل"},
  {path:"/logistics/customers",label:"العملاء",icon:Users,desc:"عملاء القطاع وبيانات الخدمة"},
  {path:"/logistics/incidents",label:"الحوادث",icon:ShieldAlert,desc:"الحوادث والمتابعة التشغيلية"},
  {path:"/logistics/expenses",label:"المصروفات",icon:CircleDollarSign,desc:"مصروفات التشغيل والرحلات"},
] as const;
export default function LogisticsSector(){const navigate=useNavigate();return <SectorLayout sectorName="اللوجستيات والنقل" sectorColor="from-blue-600 to-blue-800" navItems={NAV_ITEMS} sectorIcon={Truck}><div className="p-4 sm:p-6 lg:p-8" dir="rtl"><div className="mx-auto max-w-6xl"><header className="mb-6"><p className="text-sm font-semibold text-blue-700">قطاع تشغيلي</p><h2 className="mt-1 text-2xl font-extrabold text-gray-950">اللوجستيات والنقل</h2><p className="mt-2 text-sm text-gray-500">إدارة الأساطيل والشحنات والرحلات من واجهة واحدة مرتبطة بمسارات HRB الفعلية.</p></header><div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{NAV_ITEMS.map((item)=>{const Icon=item.icon;return <button type="button" key={item.path} onClick={()=>navigate(item.path)} className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-white p-4 text-center shadow-sm hover:border-blue-300 hover:shadow-md"><span className="grid size-11 place-items-center rounded-xl bg-blue-600 text-white"><Icon className="size-5" /></span><span className="text-sm font-bold text-gray-900">{item.label}</span><span className="hidden text-xs text-gray-500 sm:block">{item.desc}</span></button>})}</div><button type="button" onClick={()=>navigate("/modules")} className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-blue-700"><ArrowLeft className="size-4" />كل الوحدات</button></div></div></SectorLayout>}

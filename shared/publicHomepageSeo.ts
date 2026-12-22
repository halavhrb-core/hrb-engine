/** Public, verifiable HRB homepage copy shared by the initial HTML and the React landing page. */
export const HRB_PUBLIC_HOME = {
  url: "https://hrb.it.com/",
  title: "مَدار الأعمال | HRB Business",
  description:
    "نظّم مخزون منشأتك ومبيعاتها ومشترياتها وفروعها مع HRB Business. واجهة عربية تتيح لكل موظف الوصول إلى الخدمات المتاحة له.",
  heading: "أعمال منشأتك في مكان واحد",
  introduction:
    "تابع المخزون والمبيعات والمشتريات في كل فرع، ووزّع المسؤوليات على فريقك من واجهة عربية واحدة.",
} as const;

export const HRB_PUBLIC_SERVICES = [
  {
    title: "إدارة المخزون",
    description: "راجع كميات الأصناف وحركة المخزون.",
    workspacePath: "/inventory/items",
  },
  {
    title: "إدارة المبيعات",
    description: "تابع عمليات البيع ونقاط التجزئة.",
    workspacePath: "/retail",
  },
  {
    title: "إدارة المشتريات",
    description: "تتبّع طلبات الشراء حتى استلام البضاعة.",
    workspacePath: "/warehouse/purchase-orders",
  },
  {
    title: "إدارة الفروع",
    description: "نظّم بيانات الفروع وصلاحيات الفريق.",
    workspacePath: "/locations/branches",
  },
] as const;

export const HRB_PUBLIC_FAQS = [
  {
    question: "عندي بقالة صغيرة، هل HRB مناسبة لي؟",
    answer: "نعم، يمكنك البدء بالأصناف والمبيعات حسب الخدمات المتاحة لحسابك.",
  },
  {
    question: "هل أقدر أتابع مخزون كل فرع لحاله؟",
    answer: "يعتمد عرض مخزون فرع محدد على إعدادات الفروع وصلاحيات حسابك.",
  },
  {
    question: "هل أقدر أدخل البضاعة بالباركود؟",
    answer: "اختبر القارئ على صنف واحد أولًا للتأكد من توافقه مع جهازك وإعدادات منشأتك.",
  },
  {
    question: "كيف ترتبط المشتريات بالمخزون؟",
    answer: "عند الاستلام، طابق الكمية مع طلب الشراء ثم راجع حركة المخزون للتأكد من تسجيلها.",
  },
  {
    question: "هل أقدر أفتح HRB من الجوال؟",
    answer: "نعم، افتح الموقع من متصفح الجوال وسجّل الدخول بحساب منشأتك.",
  },
] as const;

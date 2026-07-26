# HRB ENGINE — التصميم المعتمد

## النهج المختار: Royal Blue Command Center

### Design Movement
تصميم Dark UI مستوحى من لوحات القيادة العسكرية/الصناعية مع لمسات glassmorphism حديثة.

### Core Principles
1. **Dark Royal Blue** كلون أساسي مهيمن (#0a1628 → #0d2137)
2. **Glassmorphism** — حدود شفافة مع backdrop-blur
3. **Mobile-first RTL** — تصميم عربي أولاً مع دعم 8 لغات
4. **Layered Navigation** — تنقل متدرج (بوابات → أقسام → صفحات)

### Color Philosophy
- الخلفية: تدرج من #0a1628 إلى #0d2137 (Deep Navy)
- الأساسي: #0052FF (Royal Blue) — للأزرار والعناوين والتأكيدات
- الثانوي: #4da6ff (Light Blue) — للنصوص المميزة والروابط
- النجاح: #34C759 — للحالات الإيجابية
- التحذير: #FFB800 — للتنبيهات
- الخطر: #FF3B30 — للأخطاء
- النص: أبيض (#FFFFFF) على الخلفيات الداكنة
- الحدود: white/10 إلى white/20

### Layout Paradigm
- Sidebar ثابت على اليمين (RTL) مع مجموعات قابلة للطي
- Bottom tabs للموبايل (5 تبويبات رئيسية)
- محتوى رئيسي في المنتصف مع بطاقات glassmorphism

### Signature Elements
1. بطاقات بخلفية white/5 مع حدود white/10 وblur
2. أيقونات ملونة بتدرج أزرق
3. شريط تأمين "1,000,000 ر.س — نشط" في الأعلى

### Interaction Philosophy
- كل بطاقة قابلة للنقر وتنقل لصفحة حقيقية
- Zero static cards — لا توجد عناصر ديكورية بدون وظيفة
- أخطاء حقيقية عند فشل API

### Animation
- انتقالات سلسة 200ms ease-out
- hover: border-color يتغير + scale(1.02)
- active: scale(0.97) للأزرار

### Typography System
- العناوين: IBM Plex Sans Arabic (Bold/Black)
- النص: IBM Plex Sans Arabic (Regular)
- الأرقام: Tabular figures للجداول المالية

### Brand Essence
منصة إدارة أعمال سعودية متكاملة للمنشآت الصغيرة والمتوسطة — ذكية، ممتثلة، وسريعة.
صفات: **سيادي** • **ذكي** • **موثوق**

### Brand Voice
- العناوين: مباشرة وقوية ("أدر عملياتك من مكان واحد")
- CTAs: واضحة وعملية ("احسب تسعيرك الآن" / "فعّل الوحدة")

### Signature Brand Color
**Royal Blue #0052FF** — اللون الذي يميز HRB ENGINE عن أي منصة أخرى.

export type OperatingClass="CORE"|"SPECIALIST"|"TRIAL"|"RECOVERY"|"PUBLIC_FREE";
export interface SubscriptionCapability{id:string;service:string;operatingClass:OperatingClass;platformRole:string;measurableOutcome:string;controlUrl:string}
export const SUBSCRIPTION_POLICY={id:"HRB_MAXIMIZE_SUBSCRIPTIONS_V1",mode:"MAXIMIZE_NOT_CANCEL",rules:["لا إلغاء أو خفض أو دفع أو تجديد تلقائي من مركز التحكم.","كل خدمة لها وظيفة مستقلة ونتيجة قابلة للقياس.","Event-driven فقط؛ يمنع polling كل دقيقة أو خمس دقائق.","Human approval للحذف والدفع وإنشاء الحسابات والإرسال الخارجي.","لا أسرار في المتصفح أو Git ولا نجاح بلا receipt حي."],thresholds:[{percent:70,action:"تنبيه مبكر"},{percent:85,action:"حصر الحمل في الأعمال ذات العائد"},{percent:95,action:"موافقة المالك على أي استهلاك إضافي"}]} as const;
export const SUBSCRIPTIONS:readonly SubscriptionCapability[]=[
["n8n","n8n Cloud","CORE","حافلة الأحداث والمنسق بين المنصة والخدمات والوكلاء","تشغيل واحد لكل حدث أعمال ضمن حدود الاستهلاك","https://app.n8n.cloud"],
["chatgpt-business","ChatGPT Business","CORE","سطح عمل المالك والموظفين وتحليل قرارات التشغيل","ملخص قرار موثق لكل مراجعة تشغيلية","https://chatgpt.com/admin"],
["openai-api","OpenAI API","CORE","محرك التنفيذ الافتراضي لمهام الذكاء الاصطناعي الآلية","مخرجات قابلة للتتبع ضمن سقف لكل مهمة","https://platform.openai.com/usage"],
["google-workspace","Google Workspace","CORE","هوية البريد والمستندات والتقويم ومصدر الأحداث","سجل مؤسسي واحد لكل عميل أو موظف","https://admin.google.com"],
["microsoft-365","Microsoft 365","SPECIALIST","الهوية المؤسسية والحماية وإدارة الأجهزة","هوية محمية وجهاز مُدار وتقرير حماية","https://admin.microsoft.com"],
["github-org","GitHub Organization","CORE","المصدر القانوني للكود والاختبارات وفحوص الأمن","كل تغيير يمر باختبار وتتحول النتائج إلى مهام","https://github.com/settings/billing"],
["copilot-personal","GitHub Copilot Pro+","SPECIALIST","مساعد تطوير شخصي للنماذج والمهام الاستكشافية","خفض زمن مهمة تطوير مقاسة أسبوعيًا","https://github.com/settings/copilot"],
["vps","Namecheap VPS Magnetar","CORE","تشغيل HRB وقاعدة البيانات والخدمات الخلفية","نسخة منشورة مطابقة للمصدر مع readiness receipt","https://ap.www.namecheap.com"],
["stellar","Namecheap Stellar Business","SPECIALIST","استضافة الصفحات والحملات والنسخ الساكنة","أصل مستقل متاح دون استهلاك موارد الخادم الرئيسي","https://ap.www.namecheap.com"],
["relate-essential","Relate Suite Essential","SPECIALIST","التواصل التشغيلي مع العملاء وجهات الاتصال","متابعة قابلة للقياس لكل فرصة دون تكرار","https://ap.www.namecheap.com"],
["relate-advanced","Relate Suite Advanced","SPECIALIST","تقسيم الحملات وتحليلات التحويل المتقدمة","تجربة تحسين موثقة ومقارنة تحويل","https://ap.www.namecheap.com"],
["sitelock","SiteLock Protect Plus","TRIAL","الفحص الخارجي للموقع والسمعة والبرمجيات الخبيثة","تقرير فحص وتنبيه قابل للتتبع","https://ap.www.namecheap.com"],
["dropbox","Dropbox Plus","SPECIALIST","نسخة احتياطية خارجية مستقلة عن مزودي العمل","اختبار استعادة دوري ناجح لملف","https://www.dropbox.com/account/plan"],
["anthropic","Anthropic Claude","SPECIALIST","مراجع حرج نهائي للمهام عالية المخاطر","رأي ثانٍ موثق للمهام المصنفة حرجة","https://console.anthropic.com"],
["replit","Replit Core","SPECIALIST","بيئة معزولة للنماذج والعروض التجريبية","نموذج قابل للتقييم قبل النقل للمصدر القانوني","https://replit.com/account"],
["deepl","DeepL Pro","RECOVERY","ترجمة عالية الدقة بعد جاهزية الوصول","اختبار جودة معتمد قبل الإدخال الإنتاجي","https://www.deepl.com/account"],
["manus","Manus AI","RECOVERY","بحث طويل المدى بعد جاهزية الوصول","مذكرة بحث ذات مصادر لمهمة متخصصة","https://manus.im"],
["cursor","Cursor","RECOVERY","تجربة تطوير معزولة بعد جاهزية الوصول","مقارنة زمن وجودة قبل الاعتماد","https://www.cursor.com/settings"],
["notion","Notion","TRIAL","قاعدة معرفة تجريبية قابلة للتصدير","مساحة توثيق عميل قابلة للنقل","https://www.notion.so/my-settings/plans"],
["lovable","Lovable","PUBLIC_FREE","نماذج واجهات سريعة قبل التطوير الإنتاجي","نموذج قابل لاختبار المستخدم دون نشر مباشر","https://lovable.dev"],
["asana","Asana","TRIAL","تسليم مهام العميل ومتابعة الاعتمادات","قياس زمن الدورة ونسبة الإنجاز","https://app.asana.com/admin"],
["tailscale","Tailscale","TRIAL","وصول خاص للخادم ولوحات الإدارة","اختبار وصول خاص مع سياسة جهاز","https://login.tailscale.com/admin"]
].map(([id,service,operatingClass,platformRole,measurableOutcome,controlUrl])=>({id,service,operatingClass,platformRole,measurableOutcome,controlUrl})) as SubscriptionCapability[];
export const AUTOMATION_LANES=[
{id:"customer-event",name:"حدث العميل أو المشترك",trigger:"Webhook موثّق",path:["بوابة HRB","عزل المستأجر","وكيل المجال","موافقة عند الحساسية","سجل التدقيق"]},
{id:"source-release",name:"المصدر إلى الخادم",trigger:"Push معتمد",path:["اختبارات المصدر","منسق النشر","الخادم","readiness","receipt"]},
{id:"billing-email",name:"البريد والاشتراكات",trigger:"مراجعة أسبوعية",path:["البريد","استخراج التغيير","السجل الخاص","تنبيه التجديد","قرار المالك"]},
{id:"ai-review",name:"وكلاء الذكاء الاصطناعي",trigger:"طلب داخلي",path:["تنفيذ","مراجعة اقتصادية","مراجعة حرجة","نتيجة موثقة"]},
{id:"sensitive-action",name:"الإجراء الحساس",trigger:"تصنيف مخاطر",path:["إيقاف","موافقة المالك","تنفيذ محدود","receipt"]}
] as const;

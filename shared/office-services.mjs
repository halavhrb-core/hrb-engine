// HRB office_services: source-bound, read-only government service preparation.
// Public portal handoff only. Never assert government authorization, fee waiver or submission.
const A="https://www.absher.sa/";
const C="https://www.absher.sa/wps/wcm/connect/individuals/contents/individuals%2BAR/eServices%2BUser%2BGuide/eServices/Civil-Affairs-Services/";
const H="https://www.hrsd.gov.sa/";
const Q="https://www.qiwa.sa/";
const S="https://spa.gov.sa/N2734192";
const transferSource=H+"ministry-services/services/طلب-نقل-العمالة-الوافدة";
const entry=(id,group,title,portal,route,audience,source,verification,note,docs=[])=>Object.freeze({id,group,title,portal,route,audience,source,verification,note,docs:Object.freeze(docs),mode:"PORTAL_HANDOFF",reviewedOn:"2026-12-06"});
export const SERVICES=Object.freeze([
entry("birth-legacy","civil","إصدار شهادة ميلاد غير مسجلة إلكترونياً",A,"خدماتي ← الأحوال المدنية ← خدمات شهادة الميلاد","المواطن حسب الدليل المنشور","https://my.gov.sa/ar/services/2845616","GUIDE","القيد السابق موجود ولم تصدر شهادته رقمياً. أهلية المقيم غير مؤكدة؛ لا تعِد تسجيل الولادة.",["شهادة الميلاد القديمة إن وجدت"]),
entry("birth-new","civil","تسجيل المواليد",A,"خدماتي ← الأحوال المدنية ← تسجيل المواليد","المواطن والمقيم",C,"GUIDE","للولادة الحديثة وإشعار الولادة المسجل؛ تحقق من المهلة والأهلية في أبشر.",["إشعار الولادة"]),
entry("birth-check","civil","التحقق من شهادة ميلاد",A,"استعلامات ← الأحوال المدنية ← التحقق من شهادة ميلاد","المواطن والمقيم",C,"GUIDE","هوية صاحب الشهادة وتاريخ ميلاده المتطابقان؛ لا تستخدم رقم الأب مع تاريخ ميلاد الابن."),
entry("family-link","civil","ربط سجلات الأبناء بسجلات والديهم",A,"الأحوال المدنية ← تواصل / ربط سجلات الأبناء","المواطن والمقيم وفق ظهور الخدمة",C,"GUIDE","لا يفترض الربط إنشاء إقامة أو إسقاط رسوم. إذا غابت الخدمة، راجع المكتب الافتراضي.",["شهادة الميلاد","ما يثبت العلاقة"]),
entry("civil-improve","civil","تحسين الأحوال المدنية",A,"خدماتي ← الأحوال المدنية ← تحسين","صاحب الحساب",C,"OBSERVED","مسار متابعة واستفسار. في الشاشة التي تم رصدها: مرفق واحد حتى 1 MB. تحقق من الحد الحالي.",["الشهادة أو مستند المعاملة"]),
entry("civil-virtual","civil","المكتب الافتراضي للأحوال المدنية",A,"خدماتي ← الأحوال المدنية ← المكتب الافتراضي","وفق الخدمات الظاهرة",C,"GUIDE","اتصال مرئي مع المختص لتحديد إمكانية معالجة القيد القديم."),
entry("dependent-add","passport","إضافة مولود داخل المملكة",A,"الجوازات ← خدمات المقيمين / إضافة مولود","رب الأسرة المقيم",A,"PORTAL_ONLY","تحقق من القيد والهوية والمستندات اللازمة لدى الجوازات؛ رقمنة الشهادة وحدها ليست قبولاً.",["شهادة الميلاد","مستندات المولود بحسب الخدمة"]),
entry("dependent-remove","passport","إلغاء سجل تابع خرج ولم يعد",A,"الجوازات ← إلغاء سجل تابع","رب الأسرة المقيم",A,"PORTAL_ONLY","فقط للحالة المطابقة؛ لا تستخدم الخدمة لإلغاء تابع موجود داخل المملكة."),
entry("passport-contact","passport","تواصل الجوازات",A,"خدماتي ← الجوازات ← تواصل","صاحب الصفة",A,"OBSERVED","اختر القسم المختص والمستفيد الحقيقي؛ احتفظ بالرد والرقم المرجعي.",["المستند الداعم"]),
entry("yemen-correction","passport","تصحيح أوضاع الأشقاء اليمنيين 1448هـ",A,"الجوازات ← تواصل ← تصحيح وضع الأشقاء اليمنيين","الحالات المؤهلة وفق المبادرة",S,"GUIDE","إعلان 23 نوفمبر: بدأت 11 أكتوبر لمدة 60 يوماً؛ تحقق من استمرارها قبل كل طلب. لا ضمان للإعفاء أو حفظ الحق بمجرد التقديم.",["وثائق الجنسية والحالة بحسب الجهة"]),
entry("iqama-renew","passport","تجديد الإقامة", "https://muqeem.sa/","مقيم / أبشر أعمال","صاحب العمل المفوض",A,"PORTAL_ONLY","تحقق من الأهلية والرسوم والقيود من البوابة؛ لا تنفذ الدفع من HRB."),
entry("iqama-renew-individual","passport","تجديد الإقامة عبر أبشر",A,"أبشر ← خدمات الجوازات","صاحب العمل أو رب الأسرة بحسب الحالة",A,"PORTAL_ONLY","تحقق من الأهلية والرسوم ونطاق الحساب؛ لا تفترض إتاحة التجديد الاستثنائي."),
entry("iqama-issue","passport","إصدار هوية مقيم","https://muqeem.sa/","مقيم / أبشر أعمال","صاحب العمل المفوض",A,"PORTAL_ONLY","إصدار مستقل يخضع لتوافر المتطلبات النظامية."),
entry("sponsor-final","passport","استكمال نقل الخدمات لدى الجوازات",A,"أبشر أعمال / مقيم ← نقل الخدمات","صاحب العمل الجديد",A,"PORTAL_ONLY","تحقق من حالة النقل في قوى ومبلغ الرسوم وأثره على التابعين؛ لا يوجد إرسال تلقائي."),
entry("passport-update","passport","تحديث معلومات جواز السفر",A,"الجوازات ← تحديث معلومات الجواز","صاحب الصفة",A,"PORTAL_ONLY","تحقق من نوع الوثيقة وأهلية الحساب قبل التقديم."),
entry("labor-transfer","labor","نقل خدمات موظف وافد",Q,"قوى أعمال ← نقل خدمات موظف","المنشأة المستقبلة",transferSource,"GUIDE","يتحقق صاحب العمل من حالة المنشأة والرخص وحماية الأجور والنطاق والرصيد؛ الإرسال والقبول عبر القناة الرسمية."),
entry("work-permit","labor","إصدار وتجديد رخصة العمل",Q,"قوى أعمال ← رخص العمل","المنشأة",Q,"PORTAL_ONLY","راجع أهلية المنشأة والمهنة والمقابل المالي الفعلي."),
entry("hrsd-ticket","labor","طلب معالجة عوائق النقل",H,"وزارة الموارد البشرية ← صفحة المستفيد","المستفيد أو المفوض",H,"PORTAL_ONLY","اطلب التحقق من العائق المحدد؛ لا تصف الطلب كموافقة على النقل."),
entry("musaned-transfer","labor","نقل خدمات العمالة المنزلية","https://www.musaned.com.sa/","مساند ← نقل خدمات","صاحب العمل المؤهل","https://www.musaned.com.sa/","GUIDE","مسار مستقل عن نقل موظف المنشأة عبر قوى."),
entry("ajeer","labor","تصاريح أجير","https://ajeer.qiwa.sa/","أجير ← خدمات التصاريح","بحسب نوع التصريح",H+"ministry-services/services/إصدار-تصاريح-أجير","GUIDE","تصريح عمل مؤقت ليس إقامة؛ لا تفترض أهلية حامل الزيارة قبل التحقق."),
entry("business-setup","business","تأسيس وتعديل الشركات","https://business.sa/","المركز السعودي للأعمال ← خدمات الشركات","صاحب الصفة","https://business.sa/","PORTAL_ONLY","تحقق من نوع الكيان والملكية والتسجيل الاستثماري إن لزم."),
entry("investment","business","التسجيل الاستثماري","https://investsaudi.sa/","وزارة الاستثمار ← الخدمات","المستثمر المؤهل","https://investsaudi.sa/","PORTAL_ONLY","الأهلية والنشاط والرسوم تحتاج إفادة الوزارة."),
entry("municipal","business","الرخص البلدية","https://balady.gov.sa/","بلدي ← الرخص","صاحب الصفة","https://balady.gov.sa/","PORTAL_ONLY","تحقق من النشاط والموقع ومتطلبات الرخصة."),
entry("industrial","business","التراخيص الصناعية","https://mim.gov.sa/","وزارة الصناعة ← الخدمات الإلكترونية","صاحب المنشأة","https://mim.gov.sa/","PORTAL_ONLY","تحقق من مرحلة الترخيص ومن الموافقات اللازمة قبل التشغيل."),
entry("tax","business","الزكاة والضريبة والفوترة الإلكترونية","https://zatca.gov.sa/","زاتكا ← الخدمات الإلكترونية","المكلف أو المفوض","https://zatca.gov.sa/","PORTAL_ONLY","بيئة الاختبار منفصلة عن الإنتاج؛ لا ترسل بيانات مالية حقيقية من هذه الوحدة."),
entry("justice","justice","الخدمات العدلية","https://najiz.sa/","ناجز ← الخدمات الإلكترونية","صاحب الصفة أو الوكيل","https://najiz.sa/","PORTAL_ONLY","تحقق من الصفة والاختصاص والمواعيد؛ لا تقدم طلباً باسم الغير دون تفويض."),
entry("administrative-justice","justice","معين وديوان المظالم","https://www.bog.gov.sa/","ديوان المظالم ← معين","صاحب الصفة أو الوكيل","https://www.bog.gov.sa/","PORTAL_ONLY","المواعيد القضائية تحتاج تحققاً مستقلاً ولا يعد فتح الرابط قيداً للدعوى."),
entry("labor-contract","labor","إنشاء وتوثيق عقود العمل","https://www.qiwa.sa/","قوى ← إدارة العقود","المنشأة والموظف","https://www.hrsd.gov.sa/ministry-services/services/إدارة-العقود","GUIDE","توثيق العقد بعد موافقة الطرفين."),
entry("profession-change","labor","تغيير أو تصحيح المهنة","https://www.qiwa.sa/","قوى ← إدارة المهن","المنشأة المفوضة","https://www.hrsd.gov.sa/ministry-services/services/إدارة-المهن","GUIDE","تحقق من المهنة الفعلية والنطاق والتراخيص."),
entry("work-visa","labor","إصدار تأشيرات العمل","https://www.qiwa.sa/","قوى ← تأشيرات العمل","المنشأة","https://www.hrsd.gov.sa/ministry-services/services/طلب-إصدار-التأشيرات","GUIDE","تحقق من نوع التأشيرة والأهلية والرصيد؛ رسوم الخدمة ليست إجمالي التكلفة."),
entry("wage-protection","labor","رفع ملف حماية الأجور","https://mudad.com.sa/","مدد ← رفع ملفات حماية الأجور","المنشأة المفوضة","https://www.hrsd.gov.sa/ministry-services/services/رفع-ملف-حماية-الأجور","GUIDE","ملف البنك والفترة الصحيحة؛ لا رفع حقيقي من هذه الوحدة."),
entry("gosi-employer","labor","خدمات التأمينات الاجتماعية لأصحاب العمل","https://www.gosi.gov.sa/","التأمينات ← خدمات الأعمال","المنشأة المفوضة","https://www.gosi.gov.sa/","PORTAL_ONLY","تحقق من الخدمة والاشتراكات في البوابة."),
entry("annual-cr-company","business","التأكيد السنوي لسجل شركة","https://business.sa/","المركز السعودي للأعمال ← التأكيد السنوي","ممثل الشركة","https://mc.gov.sa/ar/mediacenter/News/Pages/22-05-25-03.aspx","GUIDE","راجع السجل النشط وموعد التأكيد والتسجيل الاستثماري عند انطباقه."),
entry("annual-cr-individual","business","التأكيد السنوي لسجل مؤسسة فردية","https://business.sa/","المركز السعودي للأعمال ← التأكيد السنوي","مالك المؤسسة أو المفوض","https://mc.gov.sa/ar/mediacenter/News/Pages/22-05-25-02.aspx","GUIDE","شروط المؤسسة تختلف عن الشركة؛ تحقق من الموعد الفعلي."),
entry("trade-name","business","حجز اسم تجاري","https://business.sa/","المركز السعودي للأعمال ← الأسماء التجارية","صاحب الصفة","https://business.sa/","PORTAL_ONLY","تحقق من توفر الاسم والمتطلبات والرسوم."),
entry("company-amend","business","تعديل عقد تأسيس شركة","https://business.sa/","المركز السعودي للأعمال ← خدمات الشركات","الشركاء أو المفوض","https://business.sa/","PORTAL_ONLY","مراجعة القرار والموافقات والملكية قبل الإرسال."),
entry("investment-entrepreneur","business","التسجيل الاستثماري للمنشآت الريادية","https://investsaudi.sa/ar/login","وزارة الاستثمار ← التسجيل الريادي","المؤسس أو الشركة المؤهلة","https://misa.gov.sa/ar/frequently-asked-questions/","GUIDE","خطاب دعم معتمد ومتطلبات صفة المتقدم؛ الموافقة من الوزارة فقط."),
entry("premium-residency","business","طلب الإقامة المميزة","https://pr.gov.sa/Select-products","مركز الإقامة المميزة ← اختيار المنتج","المتقدم المؤهل","https://pr.gov.sa/premium-residency-regulations","GUIDE","اختر المنتج المطابق وراجع شروطه؛ ليس التسجيل الاستثماري."),
entry("saber","business","شهادات مطابقة المنتجات عبر سابر","https://saber.sa/","سابر ← خدمات المنتجات والشهادات","المستورد أو المصنع حسب النشاط","https://saber.sa/","PORTAL_ONLY","تحقق من متطلبات المنتج واللائحة الفنية."),
entry("najiz-agency","justice","الوكالات الإلكترونية","https://najiz.sa/","ناجز ← الوكالات","صاحب الصفة","https://najiz.sa/","PORTAL_ONLY","تحقق من نطاق الوكالة وصلاحية التمثيل.")
]);
export const GROUPS=Object.freeze({civil:"الأحوال المدنية",passport:"الجوازات والإقامة",labor:"العمل ونقل الخدمات",business:"المنشآت والتراخيص",justice:"الخدمات العدلية"});
const find=id=>SERVICES.find(s=>s.id===id);
const step=(id,phase,reason)=>({id,phase,reason});
function foldOfficeText(value){
 return String(value??"").normalize("NFKC").replace(/[\u064B-\u065F\u0670\u0640]/g,"").replace(/[أإآ]/g,"ا").replace(/ة/g,"ه").replace(/ى/g,"ي").replace(/\s+/g," ").trim().toLowerCase();
}
export function searchServices(query="",group="all"){
 const q=foldOfficeText(query);
 return SERVICES.filter(s=>(group==="all"||s.group===group)&&(!q||foldOfficeText([s.title,s.route,s.note,GROUPS[s.group]].join(" ")).includes(q)));
}
export function attachmentCheck(file){
 if(!file)return {ok:false,errors:["لم يُختر مرفق."],safeName:null};
 const errors=[];
 if(!/^[A-Za-z0-9]+\.(pdf|jpg|jpeg|png)$/i.test(file.name))errors.push("اسم المرفق: حروف إنجليزية وأرقام ونقطة واحدة قبل الامتداد.");
 if(!Number.isSafeInteger(file.size)||file.size<=0||file.size>1000000)errors.push("الحجم يجب أن يكون أكبر من صفر وأقل من أو يساوي 1,000,000 بايت.");
 const ext=String(file.name).split(".").pop()?.toLowerCase();
 const expected={pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png"}[ext];
 const type=file.type==="image/jpg"?"image/jpeg":file.type;
 if(!expected||(type&&type!==expected))errors.push("نوع المرفق لا يطابق PDF أو JPG أو PNG.");
 return {ok:errors.length===0,errors,safeName:expected?"Document."+ext:null};
}
export function planCase(f){
 const steps=[],warnings=[];
 const add=(id,phase,reason)=>{if(find(id)&&!steps.some(s=>s.id===id))steps.push(step(id,phase,reason));};
 if(f.goal==="legacy-birth"||f.goal==="dependent"){
  if(f.digitalBirth==="yes"){
   add("family-link","NOW","تحقق من الربط بالسجل الصحيح.");
  }else if(f.paperBirth==="yes"){
   if(f.person==="citizen")add("birth-legacy","NOW","شهادة سابقة غير رقمية؛ تحقق من الأهلية.");
   else{add("civil-virtual","NOW","اطلب معالجة القيد القديم؛ خدمة الإصدار القديمة المنشورة موجهة للمواطن.");add("civil-improve","NOW","جهز الشهادة وطلب الرقمنة.");}
   warnings.push("لا تعِد تسجيل ولادة قديمة كمولود حديث.");
  }else{
   add("civil-virtual","NOW","استفسر عن القيد والمستندات المتوفرة قبل اختيار التسجيل.");
  }
  if(f.person==="resident"){
   add("dependent-add","PARALLEL","اطلب فحص إضافة التابع لدى الجوازات بالتوازي.");
   add("passport-contact","PARALLEL","عالج أي عائق يثبت من الرد الرسمي.");
  }
  if(f.hasChildId==="yes")add("birth-check","NOW","استخدم رقم صاحب الشهادة مع تاريخ ميلاده.");
  else warnings.push("التحقق من شهادة الميلاد برقم الأب وتاريخ ميلاد المولود ليس بديلاً عن هوية صاحب الشهادة.");
 }
 if(f.goal==="new-birth"){
  if(f.paperBirth==="yes"||f.digitalBirth==="yes"){add("civil-virtual","NOW","الشهادة أو القيد موجود؛ تحقق من القيد قبل إعادة التسجيل.");warnings.push("لا تعِد تسجيل واقعة ميلاد مسجلة.");}
  else if(f.paperBirth==="no"&&f.digitalBirth==="no"&&f.newBirthNotice==="yes"&&f.newbornWindow==="yes"&&(f.person==="citizen"||f.person==="resident"))add("birth-new","NOW","تحقق من شروط التسجيل الحالي في البوابة.");
  else add("civil-virtual","NOW","البلاغ أو المهلة غير متحقق؛ اطلب تحديد المسار الصحيح.");
 }
 if(f.goal==="renewal"){
  if(f.person==="resident"){
   if(f.employer==="company"){add("iqama-renew","NOW","افحص التجديد بواسطة المنشأة؛ تحقق من رخصة العمل إذا كانت لازمة.");add("work-permit","REVIEW","تحقق من رخصة العمل عند انطباقها، دون بدء نقل خدمات تلقائياً.");}
   else add("iqama-renew-individual","NOW","تحقق من خدمة التجديد لدى صاحب الصفة ونوع الكفالة.");
  }else{add("passport-contact","NOW","تحقق من نوع الوثيقة والأهلية قبل اختيار تجديد الإقامة.");}
 }
 if(f.goal==="transfer"||f.goal==="correction"){
  if(f.person==="resident"){
   if(f.employer==="company"){add("labor-transfer","NOW","بدء/فحص نقل موظف بواسطة المنشأة عند الحاجة.");add("sponsor-final","REVIEW","الاستكمال النهائي في البوابة بعد الموافقات.");}
   else if(f.employer==="household"){add("musaned-transfer","NOW","مسار العمالة المنزلية عند الحاجة.");add("sponsor-final","REVIEW","تحقق من الإجراء النهائي الذي يطلبه مساند والجوازات.");}
   else add("hrsd-ticket","NOW","تحقق من نوع صاحب العمل والأهلية قبل بدء النقل.");
  }else if(f.person==="visitor"){
   add("hrsd-ticket","NOW","تحقق من أهلية التحويل إلى إقامة عمل أو التصريح؛ الزيارة ليست إقامة عمل.");
   warnings.push("لا تستخدم نقل خدمات مقيم لحامل زيارة دون تأكيد رسمي لأهلية المسار.");
  }else if(f.person==="unknown"){add("hrsd-ticket","NOW","تحقق من صفة المستفيد ونوع صاحب العمل.");}
  else warnings.push("خدمات نقل الوافد وتصحيح الإقامة ليست مسار المواطن.");
  if(f.person==="resident"&&f.dependentPending==="yes"){add("dependent-add","PARALLEL","افحص إضافة التابع دون انتظار انتهاء المسارات الأخرى.");warnings.push("تحقق عاجلاً من أثر توقيت النقل على التابع؛ لا تفترض الإعفاء ولا تؤخر المهلة تلقائياً.");}
 }
 if((f.goal==="correction"||f.campaign==="yes")&&f.person!=="citizen"){
  add("yemen-correction","PARALLEL","اطلب إفادة الجهة بالأهلية والمهلة الحالية.");
  warnings.push("مجرد تقديم الطلب لا يضمن حفظ الاستحقاق أو إسقاط الرسوم. أكد المهلة والنتيجة مع الجهة.");
 }
 if(f.pendingCivil==="yes"){for(const s of steps){if(s.id==="civil-improve"||s.id==="family-link"||s.id==="birth-legacy"){s.reason="تابع الطلب القائم أولاً ولا ترفع طلباً مكرراً قبل التحقق من سماح الجهة.";}}warnings.push("تحقق من الطلب القائم قبل رفع طلب مماثل؛ قد تمنع خدمة تواصل الطلب المتزامن.");}
 if(f.goal==="other")warnings.push("اختر الخدمة من الدليل وتحقق من المتطلبات مباشرة.");
 return {steps,warnings,governmentSubmission:false,feeWaiverVerified:false};
}
const DRAFTS={
 "birth-legacy":"أطلب إصدار شهادة ميلاد إلكترونية للقيد المسجل سابقاً، والتحقق من البيانات والمرفقات دون إعادة تسجيل الواقعة.",
 "family-link":"أطلب التحقق من ربط سجل المولود بسجل والديه، ومعالجة أي نقص في القيد وفق المتطلبات النظامية.",
 "civil-improve":"أطلب التحقق من واقعة الميلاد المسجلة سابقاً ورقمنة الشهادة المرفقة، وإفادتي بالإجراء المطلوب.",
 "dependent-add":"أطلب استكمال إضافة المولود داخل المملكة والتحقق من المستندات والقيد الإلكتروني، وإفادتي بأي متطلبات إضافية.",
 "yemen-correction":"أطلب التحقق من أهلية الاستفادة من مبادرة تصحيح أوضاع اليمنيين، وإضافة التابع ومعالجة الرسوم وفق الضوابط إن انطبقت.",
 "hrsd-ticket":"أطلب التحقق من عوائق نقل الخدمات وتحديد الإجراء النظامي المطلوب، والتنسيق مع الجهة المختصة عند الحاجة.",
 "passport-contact":"أطلب معالجة العائق المثبت في المعاملة وإفادتي بالمستندات أو الإجراء المطلوب من الجهة المختصة."
};
export function buildDraft(id,reference=""){
 const svc=find(id); if(!svc)return "";
 const ref=String(reference).trim();
 const safe=/^[A-Za-z0-9]{5,32}$/.test(ref)?ref:"";
 const main=DRAFTS[id]||("أطلب الإفادة بمتطلبات خدمة "+svc.title+" والتحقق من أهلية الحالة قبل استكمال الإجراءات.");
 return main+(safe?" إلحاقاً بالطلب رقم "+safe+".":"");
}
export function reviewReceipt(reference,status){
 const r=String(reference).trim();
 const permitted=["SUBMITTED","PENDING","REJECTED","ACCEPTED"].includes(status);
 return {valid:permitted&&/^[A-Za-z0-9]{5,32}$/.test(r),origin:"MANUAL_USER_ENTRY",governmentVerified:false};
}

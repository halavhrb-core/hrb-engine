import { mountPosComparison } from './posComparison.mjs';
import { readStatement, parseStatement } from './statementFiles.mjs';
import { reviewBank } from './bankReview.mjs';
import { readPdf } from './pdfStatement.mjs';
import { downloadRows, printRows } from './reportTools.mjs';

const headings=['التاريخ','المرجع','البيان','مدين','دائن','الرصيد'];
const status={matched:'مطابقة',suggested:'اقتراح',unmatched:'دون مطابقة',conflict:'تعارض'};
const risks={low:'منخفضة',medium:'متوسطة',high:'عالية',critical:'حرجة'};
const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
// Split exact integer halalas before formatting. Excel retains only 15 significant
// digits in numeric cells, so larger amounts travel as exact decimal strings.
export function sarText(n, grouped = false) {
  if (n == null) return grouped ? '—' : '';
  if (!Number.isSafeInteger(n)) throw new Error('مبلغ خارج نطاق الدقة بالهللة.');
  const digits = String(Math.abs(n)).padStart(3, '0');
  const whole = digits.slice(0, -2);
  return (n < 0 ? '-' : '') + (grouped ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : whole)
    + '.' + digits.slice(-2);
}
const money = n => sarText(n, true);
export function decimal(n) {
  if (n == null) return '';
  return Math.abs(n) >= 1e15 ? sarText(n) : Number(sarText(n));
}
const numericInput=s=>s.trim().replace(/[٠-٩۰-۹]/g,x=>String(x.charCodeAt(0)&15)).replace(/٫/g,'.');
const sample=[
  ['2026-12-01','MD-102','تحصيل فرع الرياض','','4200','14200'],
  ['2026-12-02','TR-04','تحويل مشتريات','3400','','10800'],
  ['2026-12-02','TR-05','تحويل مشتريات','3400','','7400'],
  ['2026-12-02','TR-06','تحويل مشتريات','3400','','4000'],
  ['2026-12-03','MD-107','تحصيل مبيعات','','18250','22250'],
  ['2026-12-04','MD-108','دفعة عميل','','1750','24000'],
  ['2026-12-05','Q-508','رسوم نقل','400','','23600'],
  ['2026-12-05','Q-508','رسوم نقل','400','','23200'],
  ['2026-12-06','MD-110','دفعة عميل','','800','23950'],
];
const demoReceipts=[
  {date:'2026-12-01',reference:'MD-102',invoiceNumber:'INV-102',amount:'4200'},
  {date:'2026-12-03',reference:'MD-107',invoiceNumber:'INV-107',amount:'18250'},
  {date:'2026-12-04',reference:'',invoiceNumber:'INV-108',amount:'1750'},
];
export function mountDesk(root,lookup) {
  root.innerHTML=`<div class="mrdesk" dir="rtl">
    <header><div><div class="mrbrand"><b>HRB</b> مَدار الأعمال  /  مركز القيادة المالي</div>
    <h1>المحقق المالي</h1><p>راجع كشف الحساب وطابق الإيداعات مع التحصيلات المسجلة.</p></div>
    <div class="mrtools"><button data-do="sample">تجربة بمثال</button><button data-do="template">قالب Excel</button><button data-do="clear">مسح الكشف</button></div></header>
    <section class="mrinput">
      <div class="mrtools"><button data-do="file" class="mrprimary">＋ اختيار كشف</button><input type="file" hidden accept=".xlsx,.csv,.tsv,.txt,.pdf">
      <button data-do="paste">لصق جدول</button>
      <label>حد التنبيه بالريال<input data-id="limit" dir="ltr" inputmode="decimal" value="10000" maxlength="15"></label>
      <label>رصيد افتتاحي اختياري<input data-id="opening" dir="ltr" placeholder="0.00" maxlength="18"></label>
      <button data-do="rerun" hidden>تحديث التحليل</button></div>
      <div data-id="pastebox" hidden><textarea aria-label="جدول الكشف" rows="5" placeholder="التاريخ، المرجع، البيان، مدين، دائن، الرصيد"></textarea>
      <button data-do="parse" class="mrprimary">تحليل الجدول</button></div>
      <p>حساب واحد بالريال السعودي • Excel أو CSV أو TSV أو PDF نصي منسّق • حتى ٥ ميغابايت و١٠ آلاف حركة</p>
      <details><summary>طريقة القراءة وحدود المراجعة</summary>
      <p>رتّب الحركات حسب التاريخ. أدخل المدين للمبالغ الخارجة والدائن للواردة. في حالة استخدام عمود «المبلغ» وحده تعني الإشارة السالبة سحبًا. استخدم القالب لملفات Excel دون صيغ. يحتاج PDF ستة أعمدة بعناوين القالب في كل صفحة دون أسطر ملتفة أو صور.</p>
      <p>تتم القراءة على الجهاز دون رفع الملف. المطابقة تخص التحصيلات الواردة فقط، وتحتاج مرجعًا فريدًا ومبلغًا وتاريخًا متطابقين. الحد قابل للتعديل وهو مؤشر للمراجعة. التحليل لا يثبت مخالفة ولا يرحّل قيودًا أو ينفّذ مدفوعات. نزّل نتائجك قبل إغلاق الصفحة.</p></details>
    </section>
    <div class="mrpos"></div><div data-id="msg" aria-live="polite"></div>
    <div data-id="results" hidden>
      <div class="mrline"><strong data-id="source"></strong><div class="mrtools">
      <button data-do="fetch" hidden>مطابقة تحصيلات المنشأة</button><button data-do="xlsx">تصدير Excel</button><button data-do="print">طباعة / PDF</button></div></div>
      <div class="mrtools" data-id="dayOrder" hidden>
        <span data-id="orderLabel"></span><button data-do="reverse"></button>
      </div>
      <div data-id="totals" class="mrgrid"></div><div data-id="balance" class="mrbalance"></div>
      <section class="mrlist"><div class="mrline"><h2>حركات الحساب</h2><div class="mrtools">
      <input type="search" aria-label="بحث" placeholder="مرجع أو بيان أو فاتورة">
      <select aria-label="تصفية الحركات"><option value="all">كل الحركات</option><option value="flags">تحتاج مراجعة</option><option value="open">تنبيهات مفتوحة</option><option value="done">تمت مراجعتها</option>
      ${Object.entries(status).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></div></div>
      <div class="mrscroll"><table><thead><tr><th>التاريخ والمرجع</th><th>البيان</th><th>المبلغ (ر.س)</th><th>المطابقة</th><th>الخطورة</th><th>المراجعة</th></tr></thead><tbody></tbody></table></div>
      <div class="mrline"><span data-id="count"></span><div class="mrtools"><button data-do="prev">السابق</button><button data-do="next">التالي</button></div></div></section>
      <p>يحتوي التصدير على جميع الحركات وأسباب التنبيهات وملاحظات المراجعة، حتى عند التصفية.</p>
    </div>
  </div>`;
  const q=sel=>root.querySelector(sel), get=k=>q('[data-id="'+k+'"]'), btn=k=>q('[data-do="'+k+'"]');
  const removePos = mountPosComparison(q('.mrpos'));
  const file=q('input[type=file]'), search=q('[type=search]'), filter=q('select');
  let input=[],receipts=[],result=null,mode='',name='',notes=new Map(),page=0,expanded=-1,epoch=0,limitUsed='';
  const size=20;
  const msg=(label,bad=false)=>{get('msg').className=label?(bad?'mrerror':'mrinfo'):'';get('msg').textContent=label};
  const fail=err=>msg(/[ء-ي]/.test(err?.message)?err.message:'تعذرت القراءة. تحقّق من الملف واستخدم القالب.',true);
  const range=()=>{const d=input.map(row=>row.date).sort();return {from:d[0],to:d.at(-1)}};
  const flagged=r=>r.reasons.length>0;
  function renderTable() {
    const term=search.value.trim().toLowerCase();
    const rows=result.items.filter(r=>{
      const f=filter.value;
      return (f==='all'||f===r.match||(f==='flags'&&flagged(r))||(f==='open'&&flagged(r)&&!notes.has(r.index))||(f==='done'&&notes.has(r.index)))&&
        [r.reference,r.description,r.invoiceNumber,r.date].some(s=>s.toLowerCase().includes(term));
    });
    page=Math.max(0,Math.min(page,Math.ceil(rows.length/size)-1));
    const start=page*size;
    q('tbody').innerHTML=rows.slice(start,start+size).map(r=>{
      const i=r.index, incoming=r.creditHalalas>0;
      return `<tr>
        <td><bdi>${r.date}</bdi><small><bdi>${esc(r.reference)||'دون مرجع'}</bdi></small></td>
        <td>${esc(r.description)||'—'}</td>
        <td class="mrnumber ${incoming?'mrin':''}"><bdi dir="ltr">${incoming?'+':'−'}${money(incoming?r.creditHalalas:r.debitHalalas)}</bdi></td>
        <td>${r.match==='unmatched'&&!incoming?'صادر':status[r.match]}<small>${esc(r.invoiceNumber)}</small></td>
        <td><span class="mrtag ${r.risk}">${risks[r.risk]}</span></td>
        <td><button data-do="detail" data-n="${i}" aria-expanded="${i===expanded}">${notes.has(i)?'تمت المراجعة':(flagged(r)?'عرض السبب':'التفاصيل')}</button></td></tr>
        ${expanded!==i?'':`<tr class="mrextra"><td colspan="6"><div>
        <b>الرصيد في الكشف  <bdi>${money(r.balanceHalalas)}</bdi></b>
        ${r.expectedBalanceHalalas!=null?`<b>المتوقّع  <bdi>${money(r.expectedBalanceHalalas)}</bdi></b>`:''}
        <p>${r.reasons.map(esc).join(' • ')||'لا توجد إشارة خطر وفق القواعد الحالية.'}</p>
        <input aria-label="نتيجة المراجعة" maxlength="280" value="${esc(notes.get(i))}" placeholder="دوّن نتيجة المراجعة">
        <button data-do="save" class="mrprimary">حفظ للجلسة</button>
        ${notes.has(i)?'<button data-do="undo">إعادة فتح</button>':''}
        </div></td></tr>`}`;
    }).join('')||'<tr><td colspan="6">لا توجد حركات وفق هذه التصفية.</td></tr>';
    get('count').textContent=rows.length?`${start+1}–${Math.min(start+size,rows.length)} من ${rows.length}`:'٠ حركة';
    btn('next').disabled=start+size>=rows.length;btn('prev').disabled=!page;
  }
  function draw() {
    const r=result, date=range();
    get('dayOrder').hidden = !r.singleDay || !r.items.some(x => x.balanceHalalas != null);
    get('orderLabel').textContent = r.newestFirst ? 'حركات يوم واحد. نفترض أن الأحدث أولًا.' : 'حركات يوم واحد. نفترض أن الأقدم أولًا.';
    btn('reverse').textContent = r.newestFirst ? 'احتساب الأقدم أولًا' : 'احتساب الأحدث أولًا';
    get('source').textContent=`${name}  ·  من \u2066${date.from}\u2069 إلى \u2066${date.to}\u2069`;
    get('totals').innerHTML=[
      ['إجمالي الوارد',money(r.totalCreditHalalas),'ر.س'],['إجمالي الصادر',money(r.totalDebitHalalas),'ر.س'],
      ['تحصيلات مطابقة',r.counts.matched,mode==='local'?'لم تُطلب مطابقة':mode==='demo'?'تحصيلات افتراضية':'حسب بيانات المنشأة'],
      ['تنبيهات مفتوحة',r.items.filter(x=>flagged(x)&&!notes.has(x.index)).length,'من '+r.items.length+' حركة']
    ].map(([title,value,unit])=>`<article><span>${title}</span><strong dir="ltr">${value}</strong><small>${unit}</small></article>`).join('');
    get('balance').className='mrbalance'+(r.balanceErrors?' mrerror':'');
    get('balance').textContent=`الافتتاحي ${r.inferredOpening?'المستنتج ':''}${money(r.openingHalalas)}   •   الختامي ${money(r.closingHalalas)}   •   ${!r.items.some(a=>a.balanceHalalas!=null)?'لا توجد أرصدة للمقارنة':'فروقات الرصيد '+r.balanceErrors+(r.balanceErrors?' • الختامي المتوقع '+money(r.expectedClosingHalalas):'')}   •   حد التنبيه ${limitUsed} ر.س`;
    btn('fetch').hidden=!lookup||mode==='demo';btn('rerun').hidden=false;
    get('results').hidden=false;
    renderTable();
  }
  function apply(rows,list,source,label,reset=true,singleDayOrder='oldest') {
    const limit=numericInput(get('limit').value);
    const analysis=reviewBank(rows,list,{largeAmount:limit,openingBalance:numericInput(get('opening').value),singleDayOrder});
    result=analysis;limitUsed=limit;input=rows;receipts=list;mode=source;name=label;
    if(reset){notes.clear();search.value='';filter.value='all';}
    page=0;expanded=-1;
    get('pastebox').hidden=true;q('textarea').value='';
    msg(source==='demo'?'مثال للتجربة فقط. كل الحركات والفواتير المعروضة افتراضية.':
        source==='system'?`تمت المقارنة مع ${list.length} تحصيلات موثّقة للفترة. راجع الاقتراحات والتعارضات يدويًا.`:
        'اكتمل تحليل الكشف على جهازك. لم تتم مقارنته بتحصيلات المنشأة.');
    draw();
  }
  function discardAnalysis() {
    epoch++;input=[];receipts=[];result=null;notes.clear();mode='';name='';expanded=-1;
    get('results').hidden=true;btn('rerun').hidden=true;
    q('tbody').replaceChildren();get('source').textContent='';get('totals').replaceChildren();get('balance').textContent='';
    get('count').textContent='';search.value='';filter.value='all';
  }
  function reset() {
    discardAnalysis();get('pastebox').hidden=true;
    get('opening').value='';get('limit').value='10000';q('textarea').value='';file.value='';search.value='';filter.value='all';msg('');
  }
  function report() {
    return [[...headings,'المطابقة','الفاتورة','الخطورة','أسباب المراجعة','نتيجة المراجعة','نوع البيانات','حد التنبيه بالريال','الرصيد المتوقّع عند الاختلاف','ترتيب الكشف'],...result.items.map(x=>[
      x.date,x.reference,x.description,decimal(x.debitHalalas),decimal(x.creditHalalas),decimal(x.balanceHalalas),
      status[x.match],x.invoiceNumber,risks[x.risk],x.reasons.join(' • '),notes.get(x.index)||'',
      mode==='demo'?'مثال افتراضي':mode==='system'?'مقارنة مع تحصيلات المنشأة':'كشف محلي فقط',limitUsed,
      decimal(x.expectedBalanceHalalas), result.newestFirst ? 'الأحدث أولًا' : 'الأقدم أولًا'
    ])];
  }
  async function loadFile() {
    const f=file.files?.[0];file.value='';if(!f)return;
    discardAnalysis();
    get('pastebox').hidden=true;q('textarea').value='';
    const id=++epoch;msg('جارٍ قراءة الكشف…');
    try{
      const rows=await (/\.pdf$/i.test(f.name)?readPdf(f):readStatement(f));
      if(id!==epoch)return;
      apply(rows,[],'local',f.name);
    }catch(err){if(id===epoch)fail(err)}
  }
  async function click(e) {
    const action=e.target.closest('button')?.dataset.do;
    if(!action)return;
    try {
      if(notes.size && ['clear','sample','file','parse','fetch','rerun','reverse'].includes(action) && !window.confirm('ستُمسح ملاحظات المراجعة الحالية. هل تريد المتابعة؟')) return;
      if(action==='clear'){reset();return}
      if(action==='template')return downloadRows('Madar-SAR',[headings]);
      if(action==='sample'){
        reset();apply(parseStatement([headings,...sample].map(x=>x.join('\t')).join('\n')),demoReceipts,'demo','مثال افتراضي');return;
      }
      if(action==='file')return file.click();
      if(action==='paste'){get('pastebox').hidden=!get('pastebox').hidden;if(!get('pastebox').hidden)q('textarea').focus();return;}
      if(action==='parse'){discardAnalysis();apply(parseStatement(q('textarea').value),[],'local','كشف ملصق');return;}
      if(!result)return;
      const order=result.singleDay&&result.newestFirst?'newest':'oldest';
      if(action==='fetch'&&lookup&&mode!=='demo'){
        const id=++epoch;
        msg('جارٍ قراءة تحصيلات الفترة دون إرسال ملف البنك…');
        try{
          const data=await lookup(range());
          if(id!==epoch)return;
          if(data.truncated) throw new Error('تجاوزت التحصيلات حد المطابقة. استخدم فترة أقصر.');
          apply(input,data.rows,'system',name,true,order);
        }catch(err){if(id===epoch)msg(err.message?.includes('تجاوزت')?err.message:'تعذر جلب التحصيلات. تحقّق من الصلاحية والفترة والاتصال. لم تُطبّق مطابقة جديدة.',true)}
        return;
      }
      if(action==='rerun'||action==='reverse'){
        epoch++;
        apply(input,receipts,mode,name,true,action==='reverse'?(order==='oldest'?'newest':'oldest'):order);
        return;
      }
      if(action==='xlsx')return downloadRows(mode==='demo'?'Madar-Demo':'Madar-BankReview',report());
      if(action==='print')return printRows('مراجعة الحركات بالريال • '+name,report());
      if(action==='detail'){const i=Number(e.target.dataset.n);expanded=expanded===i?-1:i}
      if(action==='prev'){page--;expanded=-1}
      if(action==='next'){page++;expanded=-1}
      if(action==='save'){
        const note=q('.mrextra input').value.trim();
        if(!note){msg('اكتب نتيجة المراجعة قبل الحفظ.',true);return}
        notes.set(expanded,note);expanded=-1;
      }
      if(action==='undo'){notes.delete(expanded);expanded=-1}
      draw();
    } catch(err){fail(err)}
  }
  const update=()=>{if(result){page=0;expanded=-1;renderTable()}};
  file.addEventListener('change',loadFile);
  filter.addEventListener('change',update);search.addEventListener('input',update);
  root.addEventListener('click',click);
  return ()=>{epoch++;root.removeEventListener('click',click);removePos();root.replaceChildren()};
}

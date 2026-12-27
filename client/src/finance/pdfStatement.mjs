import { parseStatement } from './statementFiles.mjs';

// PDF tables are not spreadsheets. Only accept an unambiguous, single-line
// text grid with the same header on every page. Never guess missing rows.
const badGrid = 'يلزم جدول نصي واضح في كل صفحة بعناوين التاريخ والمرجع والبيان ومدين ودائن والرصيد. استخدم Excel عند اختلاف التنسيق أو وجود صورة.';
const columns = new Map([
  ['date','date'],['التاريخ','date'],['تاريخ','date'],['تاريخالعملية','date'],
  ['reference','reference'],['ref','reference'],['المرجع','reference'],['مرجع','reference'],['رقمالمرجع','reference'],
  ['description','description'],['details','description'],['البيان','description'],['بيان','description'],['الوصف','description'],
  ['debit','debit'],['مدين','debit'],['المدين','debit'],['credit','credit'],['الدائن','credit'],['دائن','credit'],
  ['balance','balance'],['الرصيد','balance'],['رصيد','balance'],
]);
export function gridText(items) {
  if (items.length>45000) throw new Error(badGrid);
  const pieces=items.filter(t=>typeof t.str==='string' && t.str.trim()).map(t=>({
    text:t.str.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').trim(),
    x:t.transform[4], y:t.transform[5], end:t.transform[4]+t.width
  })).sort((a,b)=>b.y-a.y);
  const lines=[];
  for (const p of pieces) {
    if (Math.abs(p.y-(lines.at(-1)?.[0].y??Infinity))>2) lines.push([]);
    lines.at(-1).push(p);
  }
  let header;
  const output=[];
  for (const line of lines) {
    line.sort((a,b)=>a.x-b.x);
    const keys=line.map(p=>columns.get(p.text.toLowerCase().replace(/\s/g,'')));
    if (keys.length===6 && keys.every(Boolean) && new Set(keys).size===6) {
      header=line.map((p,i)=>({...p,key:keys[i]})); continue;
    }
    const label=line.map(x=>x.text).join(' ');
    if (!header) {
      if (/\d[./-]\d|[٠-٩][./-][٠-٩]/.test(label)) throw new Error(badGrid);
      continue;
    }
    if (/^(?:Page|صفحة)\s+[0-9٠-٩]+(?:\s*(?:of|من|\/)\s*[0-9٠-٩]+)?$/i.test(label)) continue;
    const row={};
    for (const p of line) {
      const ranked=header.map(h=>({key:h.key,dist:Math.min(Math.abs(h.x-p.x),Math.abs(h.end-p.end))})).sort((a,b)=>a.dist-b.dist);
      const {key,dist}=ranked[0];
      if (dist>22 || ranked[1].dist-dist<3 || (key in row && key!=='description')) throw new Error(badGrid);
      row[key]=[row[key],p.text].filter(Boolean).join(' ');
    }
    if (!row.date || !row.balance || !row.reference || (!row.credit&&!row.debit)) throw new Error(badGrid);
    output.push(['date','reference','description','debit','credit','balance'].map(k=>(row[k]||'').replace(/[\t\r\n]/g,' ')).join('\t'));
  }
  if (!header || !output.length) throw new Error(badGrid);
  return output;
}
async function pdfEngine() {
  const [pdf, worker] = await Promise.all([import('pdfjs-dist'),import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdf.GlobalWorkerOptions.workerSrc=worker.default;
  return pdf;
}
export async function readPdf(file) {
  if (file.size>5*1024*1024) throw new Error('حد الكشف ٥ ميغابايت.');
  const data=new Uint8Array(await file.arrayBuffer());
  if (String.fromCharCode(...data.slice(0,5))!=='%PDF-') throw new Error(badGrid);
  const pdf=await pdfEngine();
  const job=pdf.getDocument({data,isEvalSupported:false,disableFontFace:true, useSystemFonts:false, useWorkerFetch:false, enableXfa:false, stopAtErrors:true});
  const timer=setTimeout(()=>{void job.destroy()},25000);
  try {
    const doc=await job.promise;
    if (doc.numPages>80) throw new Error(badGrid);
    const rows=['date\treference\tdescription\tdebit\tcredit\tbalance'];
    for(let i=1;i<=doc.numPages;i++){
      const page=await doc.getPage(i);
      if(page.rotate!==0) throw new Error(badGrid);
      rows.push(...gridText((await page.getTextContent()).items));
      page.cleanup();
      if(rows.length>10001) throw new Error(badGrid);
    }
    return parseStatement(rows.join('\n'));
  } catch { throw new Error(badGrid); }
  finally { clearTimeout(timer); await job.destroy(); }
}

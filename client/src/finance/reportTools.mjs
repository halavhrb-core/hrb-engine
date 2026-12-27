import { makeXlsx } from './statementFiles.mjs';
export function downloadRows(name,rows) {
  const url=URL.createObjectURL(makeXlsx(rows));
  const link=document.createElement('a');
  link.download=name+'.xlsx'; link.href=url; document.body.append(link);
  link.click(); link.remove(); setTimeout(()=>URL.revokeObjectURL(url),60000);
}
export function printRows(title,rows) {
  if(!rows.length) return;
  const frame=document.createElement('iframe');
  frame.setAttribute('title',title);
  frame.style.cssText='position:fixed;width:1px;height:1px;left:-100px;top:0;border:0';
  document.body.append(frame);
  const doc=frame.contentDocument;
  if (!doc || !frame.contentWindow) {frame.remove();throw new Error('تعذرت تهيئة الطباعة.');}
  doc.documentElement.dir='rtl'; doc.documentElement.lang='ar';doc.title=title;
  const style=doc.createElement('style');
  style.textContent='@page{size:A4 landscape;margin:12mm} body{font:11px/1.6 Arial,sans-serif;color:#163549}h1{font-size:18px}table{width:100%;border-collapse:collapse}th,td{padding:5px;text-align:right;border:1px solid #abbcc8;overflow-wrap:anywhere;max-width:180px}th{background:#ecf5f4}tr{break-inside:avoid}thead{display:table-header-group}';
  doc.head.append(style);
  const h=doc.createElement('h1');h.textContent='مَدار الأعمال  /  '+title;
  const table=doc.createElement('table'), head=table.createTHead(),body=table.createTBody();
  for (const [index,row] of rows.entries()) {
    const tr=(index?body:head).insertRow();
    for(const value of row) {
      const td=doc.createElement(index?'td':'th');
      td.textContent=String(value??'');td.dir='auto';tr.append(td);
    }
  }
  doc.body.append(h,table);
  frame.contentWindow.addEventListener('afterprint',()=>setTimeout(()=>frame.remove(),1000),{once:true});
  setTimeout(()=>frame.remove(),300000);
  frame.contentWindow.focus();frame.contentWindow.print();
}

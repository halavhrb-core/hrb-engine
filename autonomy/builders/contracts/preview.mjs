// Render only the result of the tenant-authorized detail procedure.
function escape(text) {
  if(typeof text!=="string"||!text.trim())throw Error("MISSING_DRAFT");
  return text.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
}
export function preview(row) {
  const result=row.result_snapshot;
  if(row.status!=="PREPARED_INTERNAL"||row.action_mode!=="PREPARE"||result?.localOnly!==true||
    result.dispatched!==false||!Array.isArray(result.artifacts)||!result.artifacts.length||
    !result.artifacts.every(a=>a.reviewStatus==="DRAFT_REQUIRES_REVIEW"))throw Error("UNAVAILABLE");
  return '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; base-uri \'none\'; style-src \'unsafe-inline\'">'+
    '<title>معاينة المسودة</title><style>body{margin:4vw auto;max-width:44rem;padding:1rem;font:18px/1.85 system-ui;color:#133a50}p{white-space:pre-wrap;overflow-wrap:anywhere}small{color:#785111}</style>'+
    '<main><small>مسودة داخلية قيد المراجعة</small>'+result.artifacts.map(a=>'<article><h1>'+escape(a.title)+'</h1><p>'+escape(a.body)+'</p></article>').join("")+'</main></html>';
}

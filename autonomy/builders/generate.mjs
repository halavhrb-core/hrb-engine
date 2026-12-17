import {createHash} from "node:crypto";

export const digest = s => createHash("sha256").update(s).digest("hex");
function requireThat(ok, error) { if (!ok) throw Error(error); }
const safeName = /^[\p{L}\p{N}][\p{L}\p{N}\p{M} _()/-]{0,63}$/u;
const types = new Map(Object.entries({
  "نص":"text","مال":"money","عدد":"integer","تاريخ":"date",
  "text":"text","money":"money","integer":"integer","date":"date"
}));

// Only parse the closed grammar. User strings never become executable statements.
export function parseDescription(description) {
  requireThat(typeof description==="string" && description.length<=1200,"INVALID_DESCRIPTION");
  const [title,...specs] = description.normalize("NFKC").split("|").map(s=>s.trim());
  requireThat(safeName.test(title) && specs.length>0 && specs.length<=24,"INVALID_DESCRIPTION");
  const names=new Set(), fields=[];
  for (const spec of specs) {
    const [name,kind,extra] = spec.split(":").map(s=>s.trim());
    requireThat(safeName.test(name) && !names.has(name.toLowerCase()) && extra===undefined,"INVALID_FIELD");
    names.add(name.toLowerCase());
    const key="f"+(fields.length+1);
    if (types.has(kind)) fields.push({key,name,type:types.get(kind)});
    else {
      const match=/^(?:حاصل|multiply)\(([1-9]\d*)[,،]([1-9]\d*)\)$/.exec(kind);
      requireThat(match,"INVALID_FIELD_TYPE");
      const a=fields[+match[1]-1], b=fields[+match[2]-1];
      requireThat(a?.type==="integer" && b?.type==="money" && !b.multiply,"INVALID_FORMULA");
      fields.push({key,name,type:"money",multiply:[a.key,b.key]});
    }
  }
  return {title,fields,permissions:{viewer:["read"],editor:["read","create"]}};
}

// The generated executable has no imports, disk/network effects or dynamic evaluation.
// A trusted caller supplies a tenant/role from its own authenticated context.
function domain(schema) {
  const tenants=new Map();
  const fail = code => {throw Error(code)};
  function authorize(ctx, action) {
    if (typeof ctx?.tenant!=="string" || !ctx.tenant.trim() ||
        typeof ctx.role!=="string" || !Object.hasOwn(schema.permissions,ctx.role) ||
        !schema.permissions[ctx.role].includes(action)) fail("FORBIDDEN");
    if (!tenants.has(ctx.tenant)) tenants.set(ctx.tenant,new Map());
    return tenants.get(ctx.tenant);
  }
  function validate(input) {
    if (!input || typeof input!=="object" || Array.isArray(input)) fail("INVALID_INPUT");
    if (Object.keys(input).some(k=>!schema.fields.some(f=>f.key===k && !f.multiply))) fail("UNEXPECTED_FIELD");
    const row={};
    for (const f of schema.fields) {
      const raw=input[f.key];
      if (f.multiply) {
        const product = row[f.multiply[0]]*row[f.multiply[1]];
        if (!Number.isSafeInteger(product)) fail("OVERFLOW");
        row[f.key]=product;
        continue;
      }
      if (!Object.hasOwn(input,f.key) || typeof raw!=="string" || !raw.trim() || raw.length>256) fail("INVALID_INPUT");
      const v=raw.trim();
      if (f.type==="text") row[f.key]=v;
      if (f.type==="date") {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || !Number.isFinite(Date.parse(v)) ||
            new Date(v).toISOString().slice(0,10)!==v) fail("INVALID_DATE");
        row[f.key]=v;
      }
      if (f.type==="integer") {
        if (!/^[0-9]{1,9}$/.test(v)) fail("INVALID_INTEGER");
        row[f.key]=Number(v);
      }
      if (f.type==="money") {
        if (!/^\d{1,9}(\.\d{1,2})?$/.test(v)) fail("INVALID_MONEY");
        const [units,fraction=""]=v.split(".");
        row[f.key]=Number(units)*100+Number(fraction.padEnd(2,"0"));
      }
    }
    return row;
  }
  return {
    list(ctx) {return [...authorize(ctx,"read").values()].map(row=>({...row}))},
    create(ctx,requestId,input) {
      const table=authorize(ctx,"create");
      if (typeof requestId!=="string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(requestId)) fail("BAD_REQUEST_ID");
      const row=validate(input), existing=table.get(requestId);
      if (existing && JSON.stringify(existing)!==JSON.stringify(row)) fail("REPLAY_CONFLICT");
      if (!existing) table.set(requestId,row);
      return {created:!existing,values:{...row}};
    }
  };
}

function mount(schema, app) {
  const context={tenant:"offline-preview",role:"editor"};
  const form=document.querySelector("form"), table=document.querySelector("tbody");
  const feedback=document.querySelector("output");
  let key=1;
  for (const f of schema.fields) {
    const th=document.createElement("th"); th.textContent=f.name;
    document.querySelector("thead tr").append(th);
    if (f.multiply) continue;
    const label=document.createElement("label"), box=document.createElement("input");
    label.textContent=f.name;
    box.name=f.key; box.required=true; box.maxLength=256;
    if (f.type==="date") box.type="date";
    if (["integer","money"].includes(f.type)) box.inputMode=f.type==="integer"?"numeric":"decimal";
    label.append(box);
    form.querySelector("fieldset").append(label);
  }
  form.onsubmit=event=>{
    event.preventDefault();
    try {
      const saved=app.create(context,"row-"+key,Object.fromEntries(new FormData(form)));
      const tr=document.createElement("tr");
      for(const f of schema.fields) {
        const cell=document.createElement("td"), value=saved.values[f.key];
        cell.textContent=f.type==="money"?(value/100).toFixed(2):String(value);
        tr.append(cell);
      }
      table.prepend(tr); key++;
      feedback.textContent="عدد السجلات "+app.list(context).length;
      form.reset();
    } catch {feedback.textContent="تحقق من صيغة الحقول والحدود العددية."}
  };
}

export function compileApp(description,{tenant,author,budgetHalalas,approved=false}={}) {
  requireThat([tenant,author].every(v=>typeof v==="string" && v.trim()),"MISSING_PRINCIPAL");
  requireThat(budgetHalalas===0,"PAID_BUDGET_DENIED");
  requireThat(approved===false,"UNREVIEWED_PUBLICATION");
  const schema=parseDescription(description), json=JSON.stringify(schema);
  // Function expressions compiled from static source, with escaped JSON as their only input.
  const core="("+domain.toString()+")";
  const code="export const schema="+json+";\nexport const open=()=>"+core+"("+json+");\n";
  const script="(()=>{const schema="+json+";("+mount.toString()+")(schema,"+core+"(schema));})();";
  const sha=createHash("sha256").update(script).digest("base64");
  const html='<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width, initial-scale=1">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; form-action \'none\'; base-uri \'none\'; style-src \'unsafe-inline\'; script-src \'sha256-'+sha+'\'">'+
    '<title>'+schema.title+'</title><style>body{font:17px/1.5 system-ui;color:#153645;background:#f0f5f7;margin:auto;max-width:800px;padding:24px}h1{margin:10px 0}small{color:#396574}form,section{background:white;padding:20px;border-radius:14px;margin-top:20px;overflow:auto}fieldset{border:0;padding:0;display:grid;gap:15px;grid-template-columns:repeat(auto-fit,minmax(min(210px,100%),1fr))}label,input{display:block}input,button{box-sizing:border-box;font:inherit;padding:9px;border:1px solid #96aeb8;border-radius:7px;width:100%}button{background:#086861;color:white;margin:20px auto 8px}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #cedbdd;text-align:start;padding:9px;white-space:nowrap}output{color:#065950}</style>'+
    '<small>HRB · معاينة محلية</small><h1>'+schema.title+'</h1><small>بيانات الاختبار مؤقتة وتُمسح بإغلاق الصفحة.</small>'+
    '<form><fieldset></fieldset><button>إضافة سجل</button><output aria-live="polite"></output></form><section><table><thead><tr></tr></thead><tbody></tbody></table></section><script>'+script+'</script></html>';
  const files={"schema.json":json,"app.mjs":code,"preview.html":html};
  const hashes=Object.fromEntries(Object.entries(files).map(([name,body])=>[name,digest(body)]));
  const receipt={tenantDigest:digest(tenant),authorDigest:digest(author),sourceDigest:digest(description),
    buildDigest:digest(JSON.stringify(hashes)),files:hashes,externalCostHalalas:0,
    impact:{fields:schema.fields.length,files:3,published:false},approval:"PENDING_INDEPENDENT_REVIEW"};
  return {files,receipt,receiptDigest:digest(JSON.stringify(receipt))};
}

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { sql } from "drizzle-orm";
import type { User } from "../../drizzle/schema";
const URL=process.env.DATABASE_URL??"";
const d=URL.startsWith("postgres")?describe:describe.skip;
const A="inv-tenant-a", B="inv-tenant-b";
let db: Awaited<ReturnType<typeof import("../db").getDb>>;
function ctx(tenantId:string,id:number){return{user:{id,openId:`inv-user-${id}`,email:`inv-${id}@acceptance.invalid`,role:"admin",tenantId,status:"active"} as unknown as User};}
async function admit(tenantId:string){
  await db!.execute(sql`INSERT INTO tenants (id,name,plan,is_active) VALUES (${tenantId},${`Inventory ${tenantId}`},'full_platform',true) ON CONFLICT (id) DO UPDATE SET plan='full_platform',is_active=true`);
  await db!.execute(sql`INSERT INTO tenant_registrations (tenant_id,legal_name,verification_status,verified_at,verified_by,evidence) VALUES (${tenantId},${`Inventory ${tenantId}`},'VERIFIED',now(),'acceptance-test','{}'::jsonb) ON CONFLICT (tenant_id) DO UPDATE SET verification_status='VERIFIED',verified_at=now(),verified_by='acceptance-test'`);
  await db!.execute(sql`INSERT INTO tenant_subscriptions (tenant_id,plan_code,status,activated_at,auto_renew) VALUES (${tenantId},'FULL_PLATFORM','ACTIVE',now(),false) ON CONFLICT (tenant_id) DO UPDATE SET status='ACTIVE',activated_at=now()`);
  await db!.execute(sql`INSERT INTO legal_data_admissions (tenant_id,status,isolation_revision,privacy_notice_version,dpa_version,retention_policy_version,incident_response_version,data_residency_reviewed,cross_border_processing,approved_by,approved_at,evidence) VALUES (${tenantId},'APPROVED','ISO-TEST','PN-TEST','DPA-TEST','RET-TEST','IR-TEST',true,false,'acceptance-test',now(),'{}'::jsonb) ON CONFLICT (tenant_id) DO UPDATE SET status='APPROVED',isolation_revision='ISO-TEST',privacy_notice_version='PN-TEST',dpa_version='DPA-TEST',retention_policy_version='RET-TEST',incident_response_version='IR-TEST',data_residency_reviewed=true,approved_by='acceptance-test',approved_at=now()`);
}
d("inventory transactional E2E and isolation — disposable PostgreSQL",()=>{
  beforeAll(async()=>{const {getDb}=await import("../db");db=await getDb();if(!db)throw new Error("database unavailable");await admit(A);await admit(B);});
  afterAll(async()=>{if(!db)return;for(const t of [A,B]){await db.execute(sql`DELETE FROM inventory_movements WHERE tenant_id=${t}`);await db.execute(sql`DELETE FROM inventory_items WHERE tenant_id=${t}`);await db.execute(sql`DELETE FROM warehouses WHERE tenant_id=${t}`);await db.execute(sql`DELETE FROM legal_data_admissions WHERE tenant_id=${t}`);await db.execute(sql`DELETE FROM tenant_subscriptions WHERE tenant_id=${t}`);await db.execute(sql`DELETE FROM tenant_registrations WHERE tenant_id=${t}`);await db.execute(sql`DELETE FROM tenants WHERE id=${t}`);}});
  it("creates warehouse/item and serializes stock movements without crossing tenants",async()=>{
    const {inventoryRouter}=await import("./inventory");const a=inventoryRouter.createCaller(ctx(A,9401) as never);const b=inventoryRouter.createCaller(ctx(B,9402) as never);
    const wh=await a.createWarehouse({name:"Acceptance Warehouse",code:"ACC-WH"});expect(wh?.id).toBeTruthy();
    const ownWarehouses = await a.listWarehouses();
    const otherWarehouses = await b.listWarehouses();
    expect(ownWarehouses.some((row:any)=>row.id===wh!.id && row.code==="ACC-WH")).toBe(true);
    expect(otherWarehouses.some((row:any)=>row.id===wh!.id)).toBe(false);
    await expect(b.createItem({warehouseId:wh!.id,sku:"CROSS-TENANT-WH",name:"Cross Tenant Warehouse Item",quantity:1})).rejects.toThrow("WAREHOUSE_NOT_FOUND_IN_TENANT");
    const item=await a.createItem({warehouseId:wh!.id,sku:"ACC-SKU",name:"Acceptance Item",quantity:5,minQuantity:1,reorderPoint:2,unitCost:10,sellPrice:15,vatRate:15});expect(item?.id).toBeTruthy();
    expect((await a.listItems({warehouseId:wh!.id,search:"",lowStock:false,limit:100})).some((x:any)=>x.id===item!.id)).toBe(true);
    expect((await b.listItems({search:"",lowStock:false,limit:100})).some((x:any)=>x.id===item!.id)).toBe(false);
    await expect(b.moveStock({sector:"inventory",itemId:item!.id,type:"purchase",quantity:1})).rejects.toThrow("ITEM_NOT_FOUND");
    const results=await Promise.allSettled([
      a.moveStock({sector:"inventory",itemId:item!.id,type:"sale",quantity:4,reference:"C1"}),
      a.moveStock({sector:"inventory",itemId:item!.id,type:"sale",quantity:4,reference:"C2"}),
    ]);
    expect(results.filter(r=>r.status==="fulfilled")).toHaveLength(1);expect(results.filter(r=>r.status==="rejected")).toHaveLength(1);
    const q=await db!.execute(sql`SELECT quantity FROM inventory_items WHERE id=${item!.id} AND tenant_id=${A}`);expect(Number((q.rows[0] as any).quantity)).toBe(1);
    const m=await db!.execute(sql`SELECT count(*)::int AS c FROM inventory_movements WHERE item_id=${item!.id} AND tenant_id=${A}`);expect(Number((m.rows[0] as any).c)).toBe(1);
  });
  it("rolls back an insufficient-stock movement",async()=>{
    const {inventoryRouter}=await import("./inventory");const a=inventoryRouter.createCaller(ctx(A,9401) as never);const item=await a.createItem({sku:"ACC-ROLLBACK",name:"Rollback Item",quantity:2});
    await expect(a.moveStock({sector:"inventory",itemId:item!.id,type:"sale",quantity:3})).rejects.toThrow("INSUFFICIENT_STOCK");
    const q=await db!.execute(sql`SELECT quantity FROM inventory_items WHERE id=${item!.id}`);expect(Number((q.rows[0] as any).quantity)).toBe(2);
    const m=await db!.execute(sql`SELECT count(*)::int AS c FROM inventory_movements WHERE item_id=${item!.id}`);expect(Number((m.rows[0] as any).c)).toBe(0);
  });
  it("rejects stale stock-count adjustments without another movement",async()=>{
    const {inventoryRouter}=await import("./inventory");
    const a=inventoryRouter.createCaller(ctx(A,9401) as never);
    const item=await a.createItem({sku:"ACC-STALE",name:"Stale Count Item",quantity:10});
    await a.moveStock({sector:"inventory",itemId:item!.id,type:"sale",quantity:2});
    await expect(a.moveStock({sector:"inventory",itemId:item!.id,type:"adjustment_out",quantity:2,expectedQuantity:10})).rejects.toThrow("STOCK_CHANGED_REFRESH_COUNT");
    const q=await db!.execute(sql`SELECT quantity FROM inventory_items WHERE id=${item!.id} AND tenant_id=${A}`);
    expect(Number((q.rows[0] as any).quantity)).toBe(8);
    const m=await db!.execute(sql`SELECT count(*)::int AS c FROM inventory_movements WHERE item_id=${item!.id} AND tenant_id=${A}`);
    expect(Number((m.rows[0] as any).c)).toBe(1);
    await expect(a.moveStock({sector:"inventory",itemId:item!.id,type:"adjustment_out",quantity:1,expectedQuantity:8})).resolves.toMatchObject({quantityBefore:8,quantityAfter:7});
  });
  it("executes dead-stock ordering and excludes another tenant",async()=>{
    const {inventoryRouter}=await import("./inventory");
    const a=inventoryRouter.createCaller(ctx(A,9401) as never);
    const b=inventoryRouter.createCaller(ctx(B,9402) as never);
    const item=await a.createItem({sku:"ACC-DEAD",name:"Dead Stock Item",quantity:10,unitCost:4});
    await db!.execute(sql`UPDATE inventory_items SET created_at=now()-interval '100 days' WHERE id=${item!.id} AND tenant_id=${A}`);
    expect((await a.listDeadStock({inactiveDays:90})).some((row:any)=>row.id===item!.id)).toBe(true);
    expect((await b.listDeadStock({inactiveDays:90})).some((row:any)=>row.id===item!.id)).toBe(false);
  });
});

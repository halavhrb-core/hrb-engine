// These are explicit, deterministic test inputs, never live evidence or prices.
import { sha } from './primitives.mjs'

export function createFixture(op,i,specialists) {
  const n=i+1, tenantId='lab-a', asOf='2026-12-17', id='lab-'+n
  const wrap=values=>({tenantId,synthetic:true,...values})
  switch(op) {
    case 'releaseCheck': {
      const source=sha(id).slice(0,40), hash=sha(['snapshot',n])
      return wrap({source,build:source,server:source,services:['engine','postgres','n8n'].map(id=>({id,http:200,healthy:true})),
        backup:{hash,restoredHash:hash,rehearsed:true}})
    }
    case 'advanceLedger':return wrap({entries:[['income',200000+i],['expense',120000],['cash_advance',2500],['collection',2000]]
      .map(([kind,amount],j)=>({kind,amount,currency:'SAR',party:id,id:'entry-'+j}))})
    case 'prepareOffice':return wrap({asOf,serviceId:'work-permit',reviewed:['activity','ownership'],facts:{authorized:'yes',notRed:'yes'},
      quote:{government:String(n),office:'10',officeTax:'0',sourceNote:'synthetic quote '+n,quotedOn:asOf,validUntil:'2026-12-18'}})
    case 'shipmentProof':return wrap({shipment:{id,tripId:'trip',pieces:n},trip:{id:'trip',driver:'D',vehicle:'V'},driver:'D',vehicle:'V',
      receipts:[{id:'proof-'+n,shipmentId:id,tripId:'trip',pieces:n,source:'COUNTED',receiver:'receiver',sha256:sha(id)}]})
    case 'routePlan':return wrap({load:5,availableMinutes:30,maxDelay:10,lateRate:50,
      routes:[{id:'a',capacity:6,travelMinutes:35,km:10+n,rate:25,toll:20},{id:'b',capacity:10,travelMinutes:22,km:11+n,rate:25,toll:50}]})
    case 'vehicleCheck':return wrap({vehicle:id,status:'ACTIVE',odometer:900+i,serviceAt:1000,fuel:50,requiredFuel:40,capacity:80,load:n})
    case 'partMovement':case 'stockIntegrity':return wrap({sku:'A',store:'S',opening:20,count:n+16,
      catalogue:[{sku:'A',part:id,supplier:'supplier',alternates:['B']}],
      moves:[{id:'po',sku:'A',store:'S',direction:'IN',supplier:'supplier',qty:n},{id:'sale',sku:'A',store:'S',direction:'OUT',qty:3}]})
    case 'procurement':case 'priceStudy':return wrap({sku:'A',currency:'SAR',unit:'piece',qty:n,maxLead:5,baseline:n*145,asOf,
      offers:[115,120,125].map((price,j)=>({id:'quote-'+j,sku:'A',unit:'piece',supplier:'supplier-'+j,price,lead:3+j,freight:10,
        source:'synthetic:quote-'+j,issued:asOf,expires:'2026-12-31',approved:true,currency:'SAR'}))})
    case 'freshness':return wrap({asOf,barcode:id,warningDays:5,maxTemperature:5,target:40,lots:[
      {id:'lot',expiry:'2026-12-21',qty:n,damaged:1,temperature:4},{id:'hot',expiry:'2026-12-31',qty:5,damaged:0,temperature:9}]})
    case 'recipeCost':return wrap({batch:id,goodUnits:n,overhead:55,finishedQty:10,
      recipe:[{sku:'R',stock:100,unitQty:2,issued:2*n,rate:30},{sku:'S',stock:100,unitQty:1,issued:n,rate:10}]})
    case 'batchBalance':return wrap({batch:id,unit:'kg',input:n+5,good:n+2,rejects:1,returned:1,waste:2,allowRelease:true,approval:'Q',disposition:'HOLD'})
    case 'distribution':return wrap({agent:id,loaded:n+8,counted:4,outlets:[
      {id:'a',sold:n,returned:2,price:120,collected:n*100},{id:'b',sold:2,returned:0,price:90,collected:160}]})
    case 'farmJourney':return wrap({asOf,field:{tenantId,id:'field',active:true},
      cycle:{tenantId,id:'cycle',fieldId:'field',planted:'2026-10-01',crop:'lab-crop'},
      inputs:[{tenantId,id:'water',cycleId:'cycle',date:'2026-11-15',qty:n,unitCost:100},
        {tenantId,id:'seed',cycleId:'cycle',date:'2026-10-01',qty:2,unitCost:280}],
      harvest:{tenantId,id,cycleId:'cycle',date:'2026-12-16',unit:'kg',source:'CALIBRATED_SCALE',calibration:'lab-test',
        gross:110,tare:10,quantity:100}})
    case 'cropWindow':return wrap({asOf,planted:'2026-10-01',crop:id,calendar:[{crop:id,first:55+i,last:90,reference:'synthetic:'+id}]})
    case 'waterEnergy':return wrap({periods:[{id:'a',start:60,end:120},{id:'b',start:90,end:130}],
      before:{pump:'p',well:'w',time:1,liters:400,wh:70},after:{pump:'p',well:'w',time:2,liters:400+n,wh:80+i},maxWh:26})
    case 'syncReceipt': {
      const payload={version:n}, ack={id,sha256:sha(payload),status:'RECEIVED'}
      return wrap({grants:['sync:read','sync:record'],events:[{id,payload},{id,payload,ack},{id,payload,ack}]})
    }
    case 'onboarding':return wrap({active:true,userId:id,branch:'B',activity:'retail',operation:'inventory.list',
      membership:{tenantId,userId:id,active:true,branch:'B',permissions:['inventory.list']},
      package:{activities:['retail'],permissions:['inventory.list']},documents:[{id:'SKU',branch:'B',stock:n},{id:'outside',branch:'X',stock:200}]})
    case 'tenantLookup': {
      const content='مخزون الصنف '+n
      return wrap({userId:id,membership:{tenantId,userId:id,active:true,read:['private']},asOf,question:'مخزون',
        record:{tenantId,id:'private',content,sha256:sha(content),version:n,currentVersion:n,validUntil:'2027-01-01',
          status:'VERIFIED',classification:'TENANT_APPROVED_SOURCE'}})
    }
    case 'dashboard':return wrap({from:'2026-12-01',to:asOf,indicators:[
      {id:'sales',definition:'قيمة المبيعات بالهللة',route:'/sales',source:'local:sales',records:[{id,date:asOf,value:100*n},{id:'old',date:'2026-11-30',value:50}]}]})
    case 'archiveEvidence': {
      const contents='offline sample '+n,hash=sha(contents)
      return wrap({channels:[{id:'channel',device:'lab'}],event:{id,channel:'channel',device:'lab',time:90},
        frame:{time:96,channel:'channel',contents,hash},archive:[{id:'clip-'+n,start:85,end:100,channel:'channel',contents,hash}],
        alert:{id:'notification-'+n,event:id},asOf:100,maxAge:10})
    }
    case 'constructionSurvey': {
      const registration='registered-'+n
      const raster=pixels=>({registration,pixels,sha256:sha(pixels)})
      return wrap({bim:{registration,project:id,width:4,height:2,elements:[
        {id:'wall',zone:'north',x:0,y:0,width:2,height:2},{id:'floor',zone:'south',x:2,y:0,width:2,height:2}]},
        boq:{project:id,contract:'c',lines:[{id:'wall',qty:10,unitCost:20,claimed:9},{id:'floor',qty:10,unitCost:20,claimed:7}]},
        certificate:{id:'bill-'+n,contract:'c'},minContrast:40,baseline:raster(Array(8).fill(0)),
        reference:raster(Array(8).fill(200)),photo:raster([200,200,100+i,100+i,200,200,100+i,100+i])})
    }
    case 'inventoryTransfer':return wrap({id,sku:'A',unit:'pcs',supplier:'s',from:'a',to:'b',qty:n,fromQty:35,toQty:2,history:[],
      receipt:{id:'doc',sku:'A',unit:'pcs',supplier:'s',quantity:35}})
    case 'maintenanceOrder':return wrap({asset:id,reading:1100+i,interval:100,lastService:1000,sensor:30,limit:25,
      history:[{id:'1',actual:100,predicted:101+i},{id:'2',actual:201,predicted:199}]})
    case 'payroll':return wrap({period:'2026-12',people:[{id,hours:100+i,hourly:2200,allowance:2000,deductions:1000}],previous:[]})
    case 'dialogReceipt': {
      const answer='نتيجة محلية '+n
      return wrap({messages:[],request:{id,session:'test',message:'نتيجة؟'},receipt:{session:'test',execution_id:'execution-'+n,request_id:id,
        status:'SUCCEEDED',final:true,external_calls:0,answer,answer_sha256:sha(answer)}})
    }
    case 'review':return wrap({author:'author',reviewer:'reviewer',artifact:sha(id),testedArtifact:sha(id),passed:n,failed:0,skipped:0,
      isolation:true,cost:0,externalCalls:0})
    case 'planProjects':return wrap({project:id,specialists,tasks:specialists.map((agent,j)=>({
      agent,id:'task-'+j,priority:j%3,duration:n+j,resource:'pool-'+j%5,requires:j<4?[]:['task-'+(j-4)]}))})
    default:throw new Error('UNKNOWN_OPERATION')
  }
}

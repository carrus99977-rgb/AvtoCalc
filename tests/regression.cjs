const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const files='core cbr cloud calc warehouse vin charts stats receipt export main'.split(' ');
// Изолированный браузерный контекст. Все операции ввода-вывода моделируются в памяти.
let store=new Map(), rendered={}, alerts=[], drawn=[], requests=[], downloads=[], callbacks={};
const ctx=new Proxy({measureText:s=>({width:String(s).length*6}),fillText:s=>drawn.push(s)},{get:(obj,x)=>obj[x]||(()=>{})});
const element=()=>({value:'',addEventListener:(k,fn)=>callbacks[k]=fn,scrollIntoView(){},click(){},getContext:()=>ctx,toDataURL:()=>'dummy',style:{}});
const sandbox={atob,queueMicrotask,delay:setTimeout,FileReader:class{readAsText(f){this.onload({target:{result:f.body}})}},console,Blob,URL:{createObjectURL:blob=>{downloads.push(blob);return 'blob:demo'},revokeObjectURL(){}},structuredClone,document:{addEventListener(){},querySelector:()=>null,body:{classList:{toggle(){}},appendChild(){},removeChild(){}},createElement:element,getElementById:k=>rendered[k]??=element(),querySelectorAll:()=>[]},window:{addEventListener(){},scrollTo(){}},navigator:{onLine:false},localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},alert:s=>alerts.push(s),setTimeout:()=>0,clearTimeout(){},AbortSignal,fetch:async(url)=>{requests.push(url);throw Error('offline')},performance};
vm.createContext(sandbox);for(let f of files)vm.runInContext(fs.readFileSync(__dirname+'/../js/'+f+'.js','utf8'),sandbox,{filename:f+'.js'});
Object.assign(sandbox,{assert,alerts,drawn,requests,rendered,downloads,callbacks,store});
vm.runInContext(`(async()=>{
const reset=structuredClone(S), clean=()=>{S=structuredClone(reset);store.clear();alerts.length=0;S.carName="Тестовый автомобиль";S.rates={USD:"90.1234",EUR:"100.5678"}};
const ccy=['USD','EUR','RUB'],units=[100000,2000,10000,15000,200,3000],rr=[901234,1005678,10000];
let ok=0,lo=0,hi=0,errors=0;
const originalRender=render;render=()=>{};
for(let i=0;i<2187;++i){
 clean();let cost4=0;
 for(let j=0;j<6;++j){let k=Math.floor(i/3**j)%3;S.display=String(units[j]);curClick(ccy[k]);cost4+=units[j]*rr[k]}
 const j=Math.floor(i/729),p=150000,rev4=p*rr[j],cost=cost4/10000,rev=rev4/10000,profit=(rev4-cost4)/10000;S.sellPrice=String(p);S.sellCurrency=ccy[j];
 const pd=pCalc(totR(S.entries,S.rates));let close=(a,b)=>Math.abs(a-b)<0.000001;
 if(![close(pd.cost,cost),close(pd.sell,rev),close(pd.profit,profit),close(pd.markup,profit/cost*100),close(pd.margin,profit/rev*100)].every(Boolean)){errors++;continue}
 saveCalcAs("stock");let car=S.warehouse[0];assert.equal(car.entries.length,6);
 startSell(car.id);setSellFormCur(car.id,ccy[j]);S.sellFormPrice=String(p);doSell(car.id);
 S.warehouse=[];loadAll();car=S.warehouse[0];
 assert.equal(car.status,'sold');assert.equal(car.sellCurrency,ccy[j]);assert(close(carProfit(car),profit));assert(close(carCost(car),cost));assert(close(carSellRub(car),rev));
 if(profit>0)hi++;else if(profit<0)lo++;ok++;
}
assert.equal(errors,0);assert.equal(ok,2187);console.log("Валютные комбинации",ok,"прибыль",hi,"убыток",lo);
render=originalRender;
clean();S.rates.USD="90";S.display="100000";curClick("USD");S.sellCurrency="USD";S.sellPrice="150000,50";
assert.equal(pCalc(9000000).sell,13500045);togCur("USD");assert.equal(S.sellCurrency,"USD");
S.targetMarkup="20";S.rates.USD="";assert.equal(pCalc(9000000).sell,0);addToWH();assert.equal(S.warehouse.length,0);
S.rates.USD="90";addToWH();loadAll();let car=S.warehouse[0];
assert.equal(car.askPrice,"13500045");assert.equal(car.quote.amount,150000.5);assert.equal(car.quote.rate,90);
assert.equal(S.targetMarkup,"");assert.equal(S.sellCurrency,"RUB");
startSell(car.id);setSellFormCur(car.id,"USD");S.sellFormPrice="150000,50";S.sellFormDate="2001-01-01";doSell(car.id);
assert.equal(car.status,"stock");S.sellFormDate=todayStr();doSell(car.id);loadAll();
assert.equal(carSellRub(S.warehouse[0]),13500045);
for(const v of ["139,500","139.500","12a50","-1200","1 2","15 000,123","1.2.3","1,0,0","1500USD","-5.50","1."])assert(Number.isNaN(money(v)),v);
for(const v of ["15 000 000,00","15,000,000.00","15.000.000,00","15000000.00","15 000 000,00"])assert.equal(money(v),15000000,v);
clean();digit("1");digit(".");digit("5");digit("0");assert.equal(displayAmount(),"1,50");curClick("USD");assert.equal(S.entries[0].amount,1.5);
S.rates.USD="93";S.display="3000";curClick("USD");addToWH();car=S.warehouse[0];
assert(carRateChipHTML(car).includes("90,1234 / 93,00"));
startCarEdit(car.id);bulkInput("USD","9");bulkInput("USD","");saveCarEdit(car.id);
assert.deepEqual(car.entries.map(e=>e.rate),["90.1234","93"]);
startCarEdit(car.id);updEditEntry(0,"amount","139,500");saveCarEdit(car.id);assert.equal(car.entries[0].amount,1.5);cancelCarEdit();
exportCSV();assert((await downloads.at(-1).text()).includes("90,1234"));
car.info.vin="EXAMPLE55555";S.warehouse.push({...structuredClone(car),id:"second",info:normCarInfo(null)});
S.whSearch="55555";openListBuilder();assert.equal(S.listBuilder.items.length,1);lbPrice(0,"10000000");
S.listBuilder.items[0].onRequest=false;navigator.share=async()=>{throw {name:"AbortError"}};lbSend();await new Promise(r=>delay(r,1));
assert.equal(car.askPrice,"");saveListPrices();confirmYes();assert.equal(car.askPrice,"10000000");
openRateApply("stock");assert.equal(S.rateApply.items.length,1);S.rateApply.rates.USD="99";raApply();assert.equal(car.entries[1].rate,"93");
clean();applyUsdt({usdt:92});S.display="4500";curClick("USD");loadAll();assert(S.entries[0].source.includes("USDT"));
manualRate("USD","90");assert.equal(rateSource("USD"),"Вручную");
applyCbrData({Date:"2026-01-01",Valute:{USD:{Value:89.6789}}},"2026-01-02");assert(S.cbrInfo.includes("2026-01-01")&&S.cbrInfo.includes("2026-01-02"));
console.log("Деньги, даты, импорт курсов, CSV и фильтры проверены");

clean();
assert(Number.isNaN(inputRate("9.")));assert(Number.isNaN(inputRate("9 0")));assert.equal(inputRate("90,123456"),90.123456);
assert.equal(roundPrice(-1.005),-1.01);assert.equal(roundPrice(1.005),1.01);
S.display="1500.50";S.carInfo.vin="EXAMPLE55555";curClick("EUR");addEstimate();const plan=S.warehouse[0];
cpToCalc(plan.id);addToWH();assert(S.confirmAction);assert.equal(S.warehouse.length,1);hideConfirm();assert.equal(S.warehouse.length,1);
clearCalc();confirmYes();assert.equal(S.entries.length,0);
openRateApply("estimate");S.rateApply.rates.EUR="102,50";raApply();confirmYes();
assert.equal(plan.entries[0].rate,"102.5");toastAction();assert.equal(plan.entries[0].rate,"100.5678");
const uploaded={warehouse:[{...structuredClone(plan),id:"broken",rates:{},entries:[{currency:"USD",amount:12345}]},
 {...structuredClone(plan),id:"valid"},plan]};
callbacks.change({target:{files:[{size:1024,body:JSON.stringify(uploaded)}]}});assert(S.confirmAction);confirmYes();
assert.equal(S.warehouse.length,2);assert(S.warehouse.some(c=>c.id==="valid"));assert(!S.warehouse.some(c=>c.id==="broken"));
clean();S.display="42000";S.carInfo.vin="PRIVATE987";curClick("USD");S.sellPrice="15 000 000,00";addToWH();
car=S.warehouse[0];assert.equal(car.askPrice,"15000000");car.note="SECRET-NOTE";drawn.length=0;drawClientReceiptPNG(car);
assert(!drawn.join(" ").includes("PRIVATE987")&&!drawn.join(" ").includes("SECRET-NOTE"));
startSell(car.id);touch(car);S.sellFormPrice="15000000";doSell(car.id);assert.equal(car.status,"stock");
cancelSell();startSell(car.id);S.sellFormPrice="12000000,75";doSell(car.id);assert.equal(car.status,"sold");
startEditSale(car.id);S.sellFormPrice="12000001,50";saveSaleEdit(car.id);assert.equal(carSellRub(car),12000001.5);
console.log("Импорт, повтор VIN, прикидки, клиентский чек и изменение продажи проверены");

// Тестовый транспорт. Нет сети, рабочих адресов, паролей или ключей.
clean();S.rates.USD="90";S.display="100000";curClick("USD");S.sellPrice="15000000";addToWH();
car=S.warehouse[0];const id=car.id;car.updatedAt="2026-01-01T09:00:00.000Z";
const row=(c,rev=c.updatedAt)=>({id:c.id,data:structuredClone(c),updated_at:rev});
const remote=new Map(),events=[];let problem="",onRead,onWrite;
function table(){
  let mode="read",payload,filters={};
  return {
    eq(k,v){filters[k]=v;return this},
    insert(p){mode="insert";payload=p;return this},
    update(p){mode="update";payload=p;return this},
    select(){return this},
    then(resolve,reject){
      (async()=>{
        events.push(mode);
        assert.equal(mode==="insert"?payload.user_id:filters.user_id,"owner");
        if(mode==="read"){
          const data=structuredClone([...remote.values()]);
          if(onRead){const f=onRead;onRead=null;await f()}
          return {data,count:data.length+(problem==="partial"?1:0)}
        }
        if(onWrite){const f=onWrite;onWrite=null;await f()}
        if(problem==="rights")return {error:{code:"42501"}};
        const k=payload.id||filters.id,old=remote.get(k);
        if(mode==="update"&&(!old||old.updated_at!==filters.updated_at))return {data:[]};
        if(mode==="insert"&&old)return {error:{code:"23505"}};
        const next={id:k,data:structuredClone(payload.data),updated_at:payload.updated_at};
        remote.set(k,next);
        if(problem==="lost")throw Error("offline");
        return {data:[next]};
      })().then(resolve,reject)
    }
  }
}
function connect(){
  CL.sb={from:table};CL.url="demo";CL.key="public-demo";CL.user={id:"owner"};
  CL.owner="owner";CL.verified=true;store.set("autoCalc_owner","owner");
}
const tick=async()=>{await new Promise(r=>delay(r,1));assert(!CL.syncing)};
const sync=async()=>{navigator.onLine=true;await fullSync();await tick();navigator.onLine=false};
const changed=(amt,stamp)=>{const copy=structuredClone(remote.get(id)?.data||car);copy.entries[0].amount=amt;copy.updatedAt=stamp;remote.set(id,row(copy))};
connect();changed(120000,"2026-01-01T10:00:00.000Z");
cloudUpsert(car);await tick();await sync();
assert.deepEqual(events,["read"]);assert.equal(CL.conflicts.size,1);assert(!CL.synced);
assert.equal(remote.get(id).data.entries[0].amount,120000);assert.equal(S.warehouse[0].entries[0].amount,100000);
resolveVersion(id,false);confirmYes();await sync();
assert(CL.synced);car=S.warehouse[0];assert.equal(car.entries[0].amount,120000);
const mutate=amt=>{const c=S.warehouse[0];c.entries[0].amount=amt;touch(c);saveWH();cloudUpsert(c)};
mutate(122000);await tick();await sync();assert(CL.synced);assert.equal(remote.get(id).data.entries[0].amount,122000);
mutate(123000);await tick();onWrite=()=>changed(130000,"2027-01-01T12:00:00.001Z");await sync();
assert(!CL.synced);assert.equal(CL.queue.length,1);assert(CL.status.includes("Версия"));await sync();assert.equal(CL.conflicts.size,1);
assert.equal(remote.get(id).data.entries[0].amount,130000);
resolveVersion(id,true);confirmYes();await sync();assert.equal(remote.get(id).data.entries[0].amount,123000);
mutate(124000);await tick();problem="partial";await sync();assert(CL.status.includes("часть"));assert.equal(CL.queue.length,1);
problem="rights";await sync();assert(CL.status.includes("прав"));assert.equal(CL.queue.length,1);
problem="lost";await sync();assert.equal(CL.queue.length,1);assert(!CL.synced);
const writes=events.filter(x=>x==="update").length;problem="";await sync();
assert(CL.synced);assert.equal(events.filter(x=>x==="update").length,writes);
mutate(125000);await tick();onWrite=()=>mutate(126000);await sync();assert(CL.synced);assert.equal(remote.get(id).data.entries[0].amount,126000);
onRead=()=>mutate(127000);await sync();assert(CL.synced);assert.equal(remote.get(id).data.entries[0].amount,127000);
const second={...structuredClone(S.warehouse[0]),id:"other"};S.warehouse.push(second);cloudUpsert(second);await tick();await sync();
assert(CL.synced);assert.equal(remote.size,2);assert(events.includes("insert"));
S.warehouse=S.warehouse.filter(c=>c.id!==second.id);cloudDelete(second.id);await tick();await sync();assert(remote.get(second.id).data.deletedAt);assert(CL.synced);
const c=S.warehouse.shift();cloudDelete(id);changed(135000,"2027-02-01T09:00:00.000Z");await tick();await sync();
assert(CL.conflicts.has(id));assert.equal(remote.get(id).data.entries[0].amount,135000);
resolveVersion(id,false);confirmYes();await sync();assert(CL.synced);assert.equal(S.warehouse.length,1);
console.log("Сверка версий, удаление, сбои записи, потеря ответа и повторная отправка проверены");
S.carName="Секретный черновик";saveDraft();cloudLogout();assert(S.confirmAction);confirmYes();
assert(screenLocked());assert(!rendered.app.innerHTML.includes("Секретный черновик"));assert(!rendered.app.innerHTML.includes("Тестовый автомобиль"));
assert(store.get("autoCalc_draft").includes("Секретный черновик"));
CL.sb.auth={getUser:async()=>({data:{user:{id:"other"}}})};await verifyOwner(CL.sb,CL.epoch,true);assert(screenLocked());
assert.equal(store.get("autoCalc_owner"),"owner");assert(S.warehouse.length);
CL.sb.auth.getUser=async()=>({data:{user:{id:"owner"}}});await verifyOwner(CL.sb,CL.epoch,true);assert(!screenLocked());
lastActivity=Date.now()-IDLE_MS-1;activity();assert(screenLocked());
assert(!publicConfig("https://example.supabase.co","private"));assert(!publicConfig("http://demo.example","test"));
connect();mutate(136000);await tick();onRead=()=>lockScreen();await sync();assert.equal(remote.get(id).data.entries[0].amount,135000);
assert.equal(CL.queue.length,1);connect();await sync();assert(CL.synced);
const originalSet=localStorage.setItem;localStorage.setItem=()=>{throw Error("quota")};
assert(!saveDraft());assert(!saveQueue());assert(!saveWH());assert.equal(storageErrors.size,3);
localStorage.setItem=originalSet;saveDraft();saveQueue();saveWH();assert.equal(storageErrors.size,0);
console.log("Блокировка, смена владельца, черновик и переполнение памяти проверены");

mutate(138000);await tick();const savedOps=JSON.stringify(CL.queue);
CL.queue=[];CL.bases.clear();loadCloud();loadAll();assert.equal(JSON.stringify(CL.queue),savedOps);
assert(CL.bases.has(id));await sync();assert(CL.synced);assert.equal(remote.get(id).data.entries[0].amount,138000);
const pending=JSON.parse(store.get("autoCalc_wh"))[0];
pending.entries[0].amount=142000;pending.updatedAt="2028-04-04T00:00:00.000Z";
remote.set(id,row(pending));await sync();assert.equal(S.warehouse[0].entries[0].amount,142000);
console.log("Восстановление очереди и получение новой версии проверены");
})()`,sandbox).catch(e=>{console.error(e);process.exitCode=1});

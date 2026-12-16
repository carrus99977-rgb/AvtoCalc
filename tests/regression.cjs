const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const files='core cbr cloud calc warehouse impact vin charts stats offers receipt export main'.split(' ');
// Изолированный браузерный контекст. Все операции ввода-вывода моделируются в памяти.
let store=new Map(), rendered={}, alerts=[], drawn=[], requests=[], downloads=[], callbacks={};
const ctx=new Proxy({measureText:s=>({width:String(s).length*6}),fillText:s=>drawn.push(s)},{get:(obj,x)=>obj[x]||(()=>{})});
const element=()=>({value:'',addEventListener:(k,fn)=>callbacks[k]=fn,scrollIntoView(){},click(){},getContext:()=>ctx,toDataURL:()=>'dummy',style:{}});
const sandbox={atob,queueMicrotask,delay:setTimeout,FileReader:class{readAsText(f){this.onload({target:{result:f.body}})}},console,Blob,File,URL:{createObjectURL:blob=>{downloads.push(blob);return 'blob:demo'},revokeObjectURL(){}},structuredClone,document:{addEventListener(){},querySelector:()=>null,body:{classList:{toggle(){}},appendChild(){},removeChild(){}},createElement:element,getElementById:k=>rendered[k]??=element(),querySelectorAll:()=>[]},window:{addEventListener(){},scrollTo(){}},navigator:{onLine:false},localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},alert:s=>alerts.push(s),setTimeout:()=>0,clearTimeout(){},AbortSignal,fetch:async(url)=>{requests.push(url);throw Error('offline')},performance};
vm.createContext(sandbox);for(let f of files)vm.runInContext(fs.readFileSync(__dirname+'/../js/'+f+'.js','utf8'),sandbox,{filename:f+'.js'});
Object.assign(sandbox,{assert,alerts,drawn,requests,rendered,downloads,callbacks,store,crypto:require("node:crypto").webcrypto,TextEncoder});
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
 drawn.length=0;buildCarReceiptPNG(car);
 assert(drawn.includes(fmt(carCost(car))+" ₽"));assert(drawn.includes(fmt(carSellRub(car))+" ₽"));
 assert(drawn.includes(signedMoney(carProfit(car))));
 drawn.length=0;drawClientReceiptPNG(car);
 assert(drawn.includes(fmt(carSellRub(car))+" ₽"));assert(!drawn.includes("Себестоимость"));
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

// При отказе записи в хранилище нельзя закрывать форму или отправлять новые значения в облако.
{
 clean();S.rates.USD="90";S.display="100000";curClick("USD");S.sellPrice="11000000";addToWH();
 const c=S.warehouse[0],key=c.id,put=localStorage.setItem,queueCard=cloudUpsert;
 let sent=0;cloudUpsert=()=>{sent++};
 function noSpace(attempt){
   const cards=JSON.stringify(S.warehouse),saved=store.get("autoCalc_wh"),calls=sent;
   localStorage.setItem=(k,v)=>{if(k==="autoCalc_wh")throw Error("quota");put(k,v)};
   try{attempt()}finally{localStorage.setItem=put}
   assert(storageErrors.has("склад"));assert.equal(JSON.stringify(S.warehouse),cards);
   assert.equal(store.get("autoCalc_wh"),saved);assert.equal(sent,calls)
 }
 startSell(key);S.sellFormPrice="13200000";noSpace(()=>doSell(key));
 assert.equal(S.sellingCarId,key);assert.equal(S.sellFormPrice,"13200000");
 doSell(key);assert.equal(c.status,"sold");assert.equal(sent,1);
 startEditSale(key);S.sellFormPrice="13200001,50";noSpace(()=>saveSaleEdit(key));
 assert(S.sellEditMode);saveSaleEdit(key);assert.equal(carSellRub(c),13200001.5);
 noSpace(()=>{retStock(key);confirmYes()});retStock(key);confirmYes();assert.equal(c.status,"stock");
 startCarEdit(key);updEditEntry(0,"amount","125000");noSpace(()=>saveCarEdit(key));
 assert.equal(S.editingCarId,key);saveCarEdit(key);assert.equal(carCost(c),11250000);
 {
  const quote=JSON.stringify(c.quote),invoice=c.askPrice,base=downloads.length;
  startCarEdit(key);
  assert(autopilotPriceEditor(c).includes("Цена для АВТОПИЛОТА"));
  for(const bad of ["0","-12","1234567891234","2,30","1e6","24 55","$"]){
   S.editAutopilotPrice=bad;saveCarEdit(key);assert.equal(S.editingCarId,key);
   assert.equal(c.autopilotPrice,null)
  }
  S.editAutopilotPrice="24 200 000";noSpace(()=>saveCarEdit(key));
  assert.equal(c.autopilotPrice,null);assert.equal(downloads.length,base);
  saveCarEdit(key);assert.equal(c.autopilotPrice,"24200000");assert.equal(c.askPrice,invoice);
  assert.equal(JSON.stringify(c.quote),quote);assert.equal(downloads.length,base);
  assert.equal(normalizeCar(JSON.parse(store.get("autoCalc_wh"))[0]).autopilotPrice,"24200000");
  const first=c.autopilotPriceAt;startCarEdit(key);saveCarEdit(key);
  assert.equal(c.autopilotPriceAt,first);
  startCarEdit(key);S.editAutopilotPrice="";saveCarEdit(key);
  assert.equal(c.autopilotPrice,"");assert.equal(normalizeCar(c).autopilotPrice,"");
  assert.equal(normalizeCar({...c,autopilotPrice:"bad"}).autopilotPrice,null);
  assert.equal(normalizeCar({...c,autopilotPrice:undefined}).autopilotPrice,null);
  assert.equal(c.askPrice,invoice);
 }
 noSpace(()=>stockToTransit(key));stockToTransit(key);assert.equal(c.status,"transit");
 toastAction();assert.equal(c.status,"stock");
 openListBuilder();lbPrice(0,"13600000");S.listBuilder.items[0].onRequest=false;
 noSpace(()=>{saveListPrices();confirmYes()});saveListPrices();confirmYes();assert.equal(c.askPrice,"13600000");
 assert.equal(c.autopilotPrice,"");
 stockToEstimate(key);openRateApply("estimate");S.rateApply.rates.USD="98";
 noSpace(()=>{raApply();confirmYes()});raApply();confirmYes();assert.equal(carCost(c),12250000);
 assert(!storageErrors.size);loadAll();assert.equal(carCost(S.warehouse[0]),12250000);
 cloudUpsert=queueCard;
 console.log("Отказ записи и повторное сохранение продажи, правки стоимости, статуса, прайса и переоценки проверены")
}

// Ввод сумм — имитируем до/после редактирования в текстовом поле.
{
  const field={value:"",selectionStart:0,selectionEnd:0,hasAttribute:k=>k==="data-money",
    setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end}};
  function edit(value,start,end,text,kind="insertText"){
    field.value=value;field.setSelectionRange(start,end);
    beforeAmountEdit({target:field});
    if(kind==="deleteContentBackward"&&start===end)start--;
    if(kind==="deleteContentForward"&&start===end)end++;
    field.value=value.slice(0,start)+text+value.slice(end);field.setSelectionRange(start+text.length,start+text.length);
    return readAmount(field,{inputType:kind})
  }
  for(const amount of ["1600000","16000000","160000000","16000000,50","1000000000000","999999999999.99"]){
    field.value="";let raw="";
    for(const d of amount){
      const size=field.value.length;
      raw=edit(field.value,size,size,d);assert.equal(field.selectionStart,field.value.length);
      assert.equal(field.value,amountText(raw));assert(!raw.includes(" "))
    }
    assert.equal(money(raw),money(field.value));assert.equal(money(field.value),Number(amount.replace(",",".")));
    assert.equal(field.value.split(",")[0],Math.trunc(money(raw)).toLocaleString("en-US").replaceAll(","," "))
  }
  assert.equal(edit("16 000 000",2,3,"","deleteByCut"),"16000000");
  assert.equal(edit("16 000 000",3,3,"","deleteContentBackward"),"1000000");assert.equal(field.selectionStart,1);
  assert.equal(edit("16 000 000",2,2,"","deleteContentForward"),"1600000");
  assert.equal(edit("16 000 000",1,2,"75"),"175000000");assert.equal(field.selectionStart,3);
  assert.equal(edit("16 000 000,50",3,6,"340"),"16340000,50");assert.equal(field.value,"16 340 000,50");
  assert.equal(edit("16 000 000,50",11,12,"7"),"16000000,70");assert.equal(field.selectionStart,12);
  for(const s of ["16 000 000,50","16 000 000,50","16,000,000.50","16.000.000,50","16000000.50"]){
    assert.equal(money(edit("1 000",0,5,s,"insertFromPaste")),16000000.5);assert.equal(field.value,"16 000 000,50")
  }
  for(const s of ["1 2","16 00 000","139,500","16.000","12a50","-1200","1 000 000,000","1.2.3","1,0,0","1500USD","1."]){
    assert(Number.isNaN(money(edit("",0,0,s,"insertFromPaste"))),s);assert(Number.isNaN(money(field.value)),s)
  }
  clean();S.rates.USD="90";S.display="100000";curClick("USD");S.sellPrice="16000000,50";
  saveDraft();loadAll();assert(pricingHTML(9000000).includes('value="16 000 000,50"'));assert.equal(pCalc(9000000).sell,16000000.5);
  addToWH();const sample=S.warehouse[0];sample.note="INTERNAL";sample.info.vin="EXAMPLE55555";sample.name="BMW X5 EXAMPLE55555";
  const old=JSON.stringify(sample);
  openRateApply("stock");S.rateApply.rates.USD="95";rRateApplyPv("USD");
  let panel=rateApplyHTML("stock").replaceAll("\\u00a0"," ");
  assert(panel.includes("9 000 000 ₽")&&panel.includes("9 500 000 ₽")&&panel.includes("+500 000 ₽"));
  assert(!panel.includes("checkbox"));assert(!panel.includes("raApply()"));raApply();assert.equal(JSON.stringify(sample),old);
  openListBuilder();lbPrice(0,"16123456,50");lbPreview();
  const preview=S.listBuilder.preview;
  assert(preview.includes("BMW X5")&&preview.replaceAll("\\u00a0"," ").includes("16 123 456,5 ₽"));
  assert(!preview.includes("EXAMPLE55555")&&!preview.includes("INTERNAL")&&!preview.includes("9 000 000"));
  let sent; navigator.share=async payload=>{sent=payload.text;throw {name:"AbortError"}};
  lbSend();await new Promise(r=>delay(r,1));assert.equal(sent,preview);assert.equal(JSON.stringify(sample),old);
  S.listBuilder.preview=false;lbToggle(0);assert(clientListText(S.listBuilder).includes("цена по запросу"));
  lbPrice(0,"16400000");assert(!S.listBuilder.items[0].onRequest);
  lbInclude(0,false);assert(!clientListText(S.listBuilder));delete navigator.share;
  console.log("Пробелы при наборе и вставке, курсор, дробная часть, влияние курса, предпросмотр списка и цены проверены")
}

// Склад и путь. Один вариант курса, две разные базы сравнения, никаких записей.
{
  clean();
  const testCar=(id,status,entries,askPrice,usd="")=>normalizeCar({id,name:"Авто "+id,status,askPrice,
    date:"2025-11-03T12:00:00Z",rates:{USD:usd},entries:entries.map(([currency,amount,rate])=>({currency,amount,rate}))});
  const first=testCar("one","stock",[["USD",100000,90]],9500000);
  const two=testCar("two","transit",[["USD",10000,89],["USD",5000,91],["EUR",3000,100],["RUB",600000]],3000000,90);
  const three=testCar("three","stock",[["RUB",1000000]],1200000);
  const four=testCar("four","transit",[["EUR",100,110]],"");
  S.warehouse=[first,two,three,four,testCar("skip","stock",[["USD",500]],40000),
    testCar("estimate","estimate",[["USD",500,90]],70000),testCar("sold","sold",[["USD",90000,90]],9800000)];
  saveWH();const original=JSON.stringify(S.warehouse),snapshot=store.get("autoCalc_wh"),operations=CL.queue.length;
  assert(transitHTML().includes("Влияние курса"));
  openRateApply("stock");S.rateApply.rates={USD:"100",EUR:"110"};rRateApplyPv("USD");
  let d=impactData();assert.equal(d.count,4);assert.equal(d.skipped,1);
  assert.equal(d.current/100,12256000);assert.equal(d.next/100,13441000);
  assert.equal((d.next-d.current)/100,1185000);
  const text=html=>html.replaceAll("\\u00a0"," ");
  let panel=text(rateApplyHTML("stock"));
  assert(panel.includes("Курсы оплат")&&panel.includes("+1 185 000 ₽")&&panel.includes("В пути · 2"));
  assert(!panel.includes("Авто skip")&&!panel.includes("Авто estimate")&&!panel.includes("Авто sold"));
  const one=impactResult(first,100);assert.equal(one.profit,-5000);assert.equal(one.rubProfit,500000);
  assert(text(impactProfitHTML(one)).includes("-5 000 $"));
  assert.equal(impactResult(two,100).capital,25000);assert.equal(impactResult(two,100).profit,5000);
  assert.equal(impactResult(three,100).profit,null);assert.equal(impactResult(four,100).profit,null);
  assert(impactDetails(three,impactResult(three,100)).includes("open"));
  impactBase("three","80,00");assert.equal(impactResult(three,100).profit,-500);
  assert(text(rendered["impact-profit-three"].innerHTML).includes("≈ -500 $"));
  impactBase("two","0");assert.equal(impactResult(two,100).profit,null);
  impactBase("two","100");assert.equal(impactResult(two,100).profit,6000);
  assert.equal(impactData().current,d.current);
  S.rateApply.rates.EUR="";rRateApplyPv("EUR");assert.equal(impactData().next/100,13411000);
  S.rateApply.rates.USD="1,2,";rRateApplyPv("USD");assert(rendered["impact-summary"].innerHTML.includes("Проверьте курс USD"));
  assert(!rendered["ra-cost-one"].innerHTML.includes("10 000 000"));
  S.rateApply.rates.USD="";rRateApplyPv("USD");assert.equal(impactData().next,d.current);
  assert(rendered["impact-profit-one"].innerHTML.includes("Укажите новый курс"));
  S.rateApply.rates.USD="95";rRateApplyPv("USD");assert.equal(impactResult(first,95).profit,0);
  raApply();assert.equal(JSON.stringify(S.warehouse),original);assert.equal(store.get("autoCalc_wh"),snapshot);
  assert.equal(CL.queue.length,operations);closeRateApply();
  S.whSearch="three";openRateApply("stock");
  assert.equal(impactData().count,1);assert.equal(impactResult(three,100).profit,null);
  assert(rateApplyHTML("stock").includes("По результатам поиска"));
  closeRateApply();S.whSearch="two";openRateApply("stock");assert.equal(impactData().count,1);
  impactBase("two","103");toggleImpact("transit");
  assert(transitHTML().includes("impact-summary")&&!whHTML().includes("impact-summary"));
  assert.equal(impactResult(two,100).raw,"103");
  two.status="sold";assert.equal(impactData().count,0);
  closeRateApply();S.whSearch="";S.warehouse=[testCar("a","transit",[["EUR",1,10.125]],""),
    testCar("b","stock",[["EUR",1,10.125]],"")];
  S.rateSources={USD:"USDT · тест"};openRateApply("stock");assert.equal(S.rateApply.rates.USD,"");
  S.rateApply.rates.EUR="10,135";d=impactData();assert.equal(d.current,2026);assert.equal(d.next,2028);
  assert(text(impactSummary(d)).includes("+0,02 ₽"));
  const m={usd:99,eur:121,ts:Date.now()};setPanelRates(S.rateApply,m);assert.equal(raPr().USD,99);
  assert(rateApplyHTML("stock").includes("МСК"));closeRateApply();
  // Шесть статей, независимая валюта и курс платежа. Проводим контроль в целых единицах.
  for(let i=0;i<729;i++){
    let before=0,next=0,basisRub=0;
    const entries=units.map((amount,j)=>{
      const k=Math.floor(i/3**j)%3,paid=[90+j,110+j,1][k];
      before+=amount*paid;next+=amount*[100,120,1][k];
      basisRub+=amount*(k===0?80:paid);
      return [ccy[k],amount,paid]
    });
    const check=testCar("matrix",i%2?"stock":"transit",entries,17000000,80);
    S.warehouse=[check];S.rateApply={scope:"stock",bases:new Map(),rates:{USD:"100",EUR:"120"}};
    const totals=impactData();assert.equal(totals.current,100*before);assert.equal(totals.next,100*next);
    assert.equal(impactResult(check,100).profit,roundPrice(170000-basisRub/80))
  }
  closeRateApply();
  const savedFetch=fetch;let send;
  fetch=()=>new Promise(resolve=>{send=resolve});
  openRateApply("transit");raRefresh();S.rateApply.rates.USD="96,5";rRateApplyPv("USD");
  send({ok:true,headers:{get:()=>null},json:async()=>({usd:101,eur:130,ts:Date.now()})});
  await new Promise(resolve=>delay(resolve,1));assert.equal(raPr().USD,96.5);
  assert(!rendered["ra-refresh"].disabled);closeRateApply();
  openRateApply("stock");assert.equal(raPr().USD,101);raRefresh();
  send({ok:true,headers:{get:()=>null},json:async()=>({usd:102,ts:Date.now()})});
  await new Promise(resolve=>delay(resolve,1));assert.equal(raPr().USD,102);
  assert.equal(panelSource(S.rateApply,"EUR"),"Прошлый курс");
  closeRateApply();fetch=savedFetch;_mkCache=null;
  console.log("Сценарии · 729 наборов валют склада и пути, ручной ввод во время обновления и частичный ответ банка — OK")
  console.log("Влияние курса · склад и путь, рублёвая прибыль при убытке в USD, разные оплаты, курс вложения, фильтры, округление и неизменность карточек — OK")
}


// Оба документа на одной сделке. Вывод canvas записываем в массив, без отправки.
clean();S.rates={USD:"90",EUR:"100"};S.carInfo.vin="EXAMPLE55555";
S.carName="BMW X5";S.carInfo.trim="M Sport";
for(const [currency,amount,rate] of [["USD",100000,90],["USD",3000,93],["EUR",10000,100],["RUB",500000],["RUB",12000],["RUB",9000]]){
 if(rate)S.rates[currency]=String(rate);
 S.display=String(amount);curClick(currency)
}
S.rates.USD="90";S.sellPrice="150000,50";S.sellCurrency="USD";
const imgText=fn=>{drawn.length=0;fn();return drawn.join(" ").replaceAll("\\u00a0"," ")};
const verifyInternal=t=>{for(const v of ["EXAMPLE55555","90,00","93,00","10 800 000 ₽","13 500 045 ₽","+2 700 045 ₽","20,00%","25,00%"])assert(t.includes(v),v+" "+t)};
verifyInternal(imgText(buildCalcReceiptPNG));
S.sellPrice="";S.targetMarkup="25";assert(imgText(buildCalcReceiptPNG).includes("13 500 000 ₽"));
S.sellPrice="150000,50";S.targetMarkup="";printR();
S.sellPrice="160000";assert(imgText(rReceipt).includes("14 400 000 ₽"));
S.sellPrice="139,500";rReceipt();assert(!rendered["receipt-section"].outerHTML.includes("<img"));
S.sellPrice="150000,50";S.display="12";assert(calcReceiptError());S.display="0";
addToWH();car=S.warehouse[0];car.note="SECRET-NOTE";
verifyInternal(imgText(()=>buildCarReceiptPNG(car)));
const clientOnly=(p)=>{
 const t=imgText(()=>drawClientReceiptPNG(car));assert(t.includes(p),t);
 for(const v of ["EXAMPLE55555","SECRET-NOTE","Прибыль","прибыль","Наценка","Маржа","VIN","Логистика","Себестоимость","Закупка","10 800 000","2 700 045","Курс","90,00","93,00"])assert(!t.includes(v),v)
};
car.name="BMW X5 EXAMPLE55555";clientOnly("13 500 045 ₽");
car.name="BMW X5";
const originalCreate=document.createElement,images=[],shares=[];
document.createElement=k=>{
 const el=originalCreate(k);
 if(k==="a")el.click=()=>images.push({name:el.download,du:el.href});
 if(k==="canvas")el.toDataURL=()=>"data:image/png;base64,QQ==";
 return el
};
const handlers=html=>{
 const ids=[...html.matchAll(/\\sid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);
 for(const [,s] of html.matchAll(/\\son(?:click|input|change)="([^"]+)"/g))new Function("event",s)
};
openClientQuote(car.id,"short");handlers(rendered.app.innerHTML);assert(S.clientQuote.preview);
changeQuoteField("pct","10");assert.equal(S.clientQuote.preview,null);sendClientQuote(car.id,true);assert.equal(images.length,0);
changeQuoteField("add","1000,25");calcClientQuote(car.id);assert.equal(S.clientQuote.preview.price,11881000.25);
const previewDu=S.clientQuote.preview.du;sendClientQuote(car.id,true);
assert.equal(images[0].du,previewDu);assert(images[0].name.startsWith("Клиенту_"));assert.equal(car.askPrice,"13500045");
assert.equal(car.history.at(-1).e,"quoted");const histLen=car.history.length;
openClientQuote(car.id,"short");changeQuoteField("price","11881000.25");sendClientQuote(car.id,true);assert.equal(car.history.length,histLen);
openClientQuote(car.id,"short");changeQuoteField("price","12340000,42");S.clientQuote.save=true;
const storeSave=localStorage.setItem;localStorage.setItem=()=>{throw Error("disk")};
sendClientQuote(car.id,true);assert.equal(car.askPrice,"13500045");assert.equal(car.history.length,histLen);assert.equal(images.length,2);
localStorage.setItem=storeSave;sendClientQuote(car.id,true);assert.equal(car.askPrice,"12340000.42");assert.equal(car.quote,null);
openClientQuote(car.id,"short");touch(car);sendClientQuote(car.id,true);assert.equal(images.length,3);closeClientQuote();
carReceipt(car.id);handlers(rendered.app.innerHTML);saveCalcReceipt(car.id);assert(images.at(-1).name.startsWith("Себе_"));
navigator.canShare=()=>true;navigator.share=async payload=>{shares.push(payload)};
shareCalcReceipt(car.id);assert(S.confirmAction);hideConfirm();assert.equal(shares.length,0);
shareCalcReceipt(car.id);confirmYes();assert.equal(shares.length,1);assert(shares[0].files[0].name.startsWith("Себе_"));
openClientQuote(car.id,"short");sendClientQuote(car.id,false);
assert.equal(shares.length,2);assert(shares[1].files[0].name.startsWith("Клиенту_"));assert.equal(shares[1].files[0].type,"image/png");
assert.deepEqual(Object.keys(shares[1]),["files"]);
navigator.share=async()=>{throw {name:"AbortError"}};openClientQuote(car.id,"short");sendClientQuote(car.id,false);
await new Promise(r=>delay(r,1));assert.equal(images.length,4);
navigator.share=async()=>{throw Error("unavailable")};openClientQuote(car.id,"short");sendClientQuote(car.id,false);
await new Promise(r=>delay(r,1));assert.equal(images.length,5);
delete navigator.canShare;delete navigator.share;document.createElement=originalCreate;
startCarEdit(car.id);handlers(rendered.app.innerHTML);setEditEntryCat(0,"other");rmEditEntry(1);confirmYes();
assert.equal(S.editCarEntries.length,5);cancelCarEdit();assert.equal(car.entries.length,6);assert.equal(car.entries[0].category,"car_price");
startSell(car.id);setSellFormCur(car.id,"EUR");S.sellFormPrice="100000,50";S.sellFormRate="99,50";doSell(car.id);
S.rates.EUR="155";clientOnly("9 950 049,75 ₽");
const soldReceipt=imgText(()=>buildCarReceiptPNG(car));
for(const part of ["9 950 049,75 ₽","-849 950,25 ₽","Убыток","99,50","Дата продажи"])assert(soldReceipt.includes(part),part);
openClientQuote(car.id,"short");assert.equal(S.clientQuote.preview.price,9950049.75);assert(!rendered.app.innerHTML.includes('id="cq-price"'));closeClientQuote();
const now=new Date(),earlier=new Date(now.getFullYear(),now.getMonth()-1,10);
S.warehouse.push({...structuredClone(car),id:"prior",name:"Other",sellDate:earlier.toISOString()});
assert.equal(scopedSold().length,2);statsHTML();selMonth(11);assert.equal(scopedSold().length,1);selAll();assert.equal(scopedSold().length,2);
S.whSearch="Other";rLists();assert(!rendered["inventory-results"].innerHTML.includes("BMW X5"));assert(rendered["inventory-results"].innerHTML.includes("Other"));
console.log("Клиентский и внутренний PNG, цена, приватность, план и факт, версия, ошибка записи, передача файла и отмена проверены");

clean();const offlineFetch=fetch;navigator.onLine=true;
assert(ratePanel().includes("fetchCbr()")&&ratePanel().includes("fetchMarket()")&&ratePanel().includes("fetchUsdt()"));
let calls=[];
const requestsForRates=[];
const testFetch=mock=>async(url,opts)=>{
 requestsForRates.push([url,opts.credentials,opts.referrerPolicy]);
 return mock(url)
};
const response=d=>({ok:true,json:async()=>d,headers:{get:()=>null}});
fetch=testFetch(u=>{calls.push(u);return response({usd:84,eur:96,ts:Date.now()})});
_mkCache=null;await Promise.all([loadMarketShared(),loadMarketShared()]);assert.equal(calls.length,1);assert.equal(S.rates.USD,"90.1234");
await fetchMarket();assert.deepEqual(S.rates,{USD:"84",EUR:"96"});
fetch=testFetch(()=>response({usdt:87.7654}));await fetchUsdt();assert.deepEqual(S.rates,{USD:"87.7654",EUR:"96"});
let release;fetch=()=>new Promise(res=>{release=res});const slow=fetchUsdt();manualRate("USD","89,12");release(response({usdt:99}));await slow;
assert.equal(S.rates.USD,"89,12");
const reference={Date:"2020-01-03",Valute:{USD:{Nominal:10,Value:833.533},EUR:{Nominal:1,Value:92.58}}};
chooseRateDate("2020-01-04");calls=[];
fetch=async u=>{calls.push(u);return response(reference)};await fetchCbr();
assert.deepEqual(calls,["/api/cbr?date=2020-01-04"]);assert.deepEqual(S.rates,{USD:"83.3533",EUR:"92.58"});
assert(S.cbrInfo.includes("2020-01-03")&&S.cbrInfo.includes("2020-01-04"));
chooseRateDate("2020-01-05");fetch=testFetch(u=>{if(u.startsWith("/api/"))throw Error("timeout");return response(reference)});await fetchCbr();assert(rateSource("USD").includes("Зеркало"));
assert.deepEqual(requestsForRates,[
 ["/api/market","same-origin","no-referrer"],["/api/usdt","same-origin","no-referrer"],
 ["/api/cbr?date=2020-01-05","same-origin","no-referrer"],
 ["https://www.cbr-xml-daily.ru/archive/2020/01/05/daily_json.js","omit","no-referrer"]
]);
chooseRateDate("2020-01-06");fetch=async()=>response({...reference,Date:"2020-01-07"});await fetchCbr();
assert(S.cbrInfo.includes("не изменены"));assert.equal(S.rates.EUR,"92.58");
fetch=async()=>response({usdt:"Infinity"});await fetchUsdt();assert.equal(S.rates.USD,"83.3533");
navigator.onLine=false;fetch=offlineFetch;_mkCache=_usdtCache=_cbrCache=null;
console.log("Курсы, номинал ЦБ, архив, запасной источник и запоздалый ответ проверены");

// Ручная смета. Все суммы клиентские, открытие не переносит затраты.
clean();S.carName="BMW X5";S.rates.USD="90";S.display="100000";curClick("USD");
S.carInfo.vin="EXAMPLE55555";S.sellPrice="13500045";addToWH();car=S.warehouse[0];
car.note="SECRET-NOTE";const originalLines=JSON.stringify(car.entries);const originalPrice=car.askPrice;
openClientQuote(car.id);const active=S.clientQuote;
assert.equal(active.mode,"detail");assert.equal(active.preview,null);assert(active.rows.every(r=>!r.amount&&!r.rate));
handlers(rendered.app.innerHTML);
const update=(i,amount,currency="RUB",rate="")=>{
 updateOfferRow(i,"currency",currency);updateOfferRow(i,"amount",amount);if(rate)updateOfferRow(i,"rate",rate)
};
update(0,"11 700 000");update(1,"3000","USD");assert.equal(active.preview,null);
updateOfferRow(1,"rate","93");update(2,"10 000","EUR","100");update(3,"500000");
update(4,"12 000");addOfferRow();updateOfferRow(6,"label","Доставка до клиента");update(6,"9000");
assert.equal(active.preview.price,13500000);
let example=active.preview.offer;
let publicPng=imgText(()=>drawOfferPNG(example));
for(const part of ["11 700 000 ₽","Логистика","279 000 ₽","Таможенное оформление","1 000 000 ₽","Утилизационный сбор","Доставка до клиента","13 500 000 ₽"])assert(publicPng.includes(part),part);
for(const part of ["100 000 $","9 000 000 ₽","Прибыль","Себестоимость","EXAMPLE55555","SECRET-NOTE","Прочие расходы","93,00","13 500 045"])assert(!publicPng.includes(part),part);
active.fx=true;rClientQuotePv();assert(imgText(()=>drawOfferPNG(active.preview.offer)).includes("3 000 $ × 93,00"));
assert.equal(offerLineKopecks(1.5,"89.99"),13499);
sendClientQuote(car.id,"save");assert.equal(car.offers.length,1);assert.equal(active.archive,1);handlers(rendered.app.innerHTML);
const firstSnapshot=JSON.stringify(car.offers[0]);assert.equal(car.offers[0].items.length,6);
assert.equal(JSON.stringify(car.entries),originalLines);assert.equal(car.askPrice,originalPrice);
copyClientOffer(1);updateOfferRow(1,"rate","95");assert.equal(active.preview.price,13506000);
assert.equal(offerChanges(car.offers[0],active.preview.offer)[0].diff,600000);
sendClientQuote(car.id,"save");assert.equal(car.offers.length,2);compareQuote(1);handlers(rendered.app.innerHTML);
assert(rendered.app.innerHTML.includes('id="comparison-preview"'));
const comparePng=imgText(()=>drawOfferComparison(car.offers[0],car.offers[1]));
assert(comparePng.includes("+6 000 ₽")&&comparePng.includes("Логистика")&&!comparePng.includes("9 000 000 ₽"));
copyClientOffer(2);updateOfferRow(1,"rate","93");updateOfferRow(0,"amount","11706000");
assert.equal(active.preview.price,13506000);sendClientQuote(car.id,"save");
assert.equal(car.offers.length,3);assert.equal(offerChanges(car.offers[1],car.offers[2]).length,2);
copyClientOffer(3);sendClientQuote(car.id,"save");assert.equal(car.offers.length,3);
copyClientOffer(3);removeOfferRow(6);assert.equal(active.preview.price,13497000);
updateOfferRow(1,"rate","");assert.equal(active.preview,null);sendClientQuote(car.id,true);assert.equal(car.offers.length,3);
updateOfferRow(1,"rate","89,99");updateOfferRow(1,"amount","1,50");assert.equal(active.preview.offer.items[1].rub,13499);
updateOfferRow(1,"amount","139,500");assert.equal(active.preview,null);
updateOfferRow(1,"amount","");assert(!active.preview.offer.items.find(r=>r.key==="logistics"));
addOfferRow();updateOfferRow(6,"label","EXAMPLE55555");updateOfferRow(6,"amount","10");assert.equal(active.preview,null);
updateOfferRow(6,"label","Сбор <страховка>");handlers(rendered.app.innerHTML);
const remember=localStorage.setItem;localStorage.setItem=()=>{throw Error("disk")};
sendClientQuote(car.id,"save");assert.equal(car.offers.length,3);assert.equal(active.archive,0);
localStorage.setItem=remember;saveWH();touch(car);sendClientQuote(car.id,true);assert.equal(car.offers.length,3);
closeClientQuote();confirmYes();car.name="Изменённая модель";car.rates.USD="120";
for(let k=0;k<60;k++)addHist(car,"edited","проверка");
saveWH();loadAll();car=S.warehouse[0];assert.equal(car.offers.length,3);
assert.equal(JSON.stringify(car.offers[0]),firstSnapshot);assert.equal(car.offers[0].name,"BMW X5");
openClientQuote(car.id,"detail",1);assert.equal(S.clientQuote.preview.price,13500000);
assert(imgText(()=>drawOfferPNG(S.clientQuote.preview.offer)).includes("BMW X5"));
sendClientQuote(car.id,true);assert.equal(car.offers.length,3);
exportData();const copy=JSON.parse(await downloads.at(-1).text()).warehouse[0];
assert.equal(JSON.stringify(normalizeCar(copy).offers[0]),firstSnapshot);
const bad=structuredClone(copy);bad.offers[0].items[0].rub=1;assert.equal(normalizeCar(bad),null);
const mixed=["RUB","USD","EUR"];
for(let k=0;k<729;k++){
 const fields=emptyEstimateRows();let sum=0;
 for(let j=0;j<6;j++){
  const index=Math.floor(k/3**j)%3;
  const amount=101+j,rate=[10000,901234,1005678][index];
  fields[j].amount=(amount/100).toFixed(2);fields[j].currency=mixed[index];fields[j].rate=String(rate/10000);
  sum+=Math.floor((amount*rate+5000)/10000)
 }
 assert.equal(estimateValues(fields,"").cents,sum)
}
console.log("Сметы · 729 наборов валют, копейки, закрытые поля, сравнение версий, перезагрузка, архив и резервная копия проверены");

// Отдельный профиль и демонстрационный архив того же формата, что у ежедневной копии.
clean();
const backupCase={version:2,day:todayStr(),exported:new Date().toISOString(),
  removed:[{id:"gone",deletedAt:new Date().toISOString()}],changes:[{car_id:"gone",op:"UPDATE"}],
  warehouse:Array.from({length:35},(_,i)=>({...structuredClone(copy),id:"archive"+i,
    status:i<4?"stock":i<7?"transit":i<12?"sold":"estimate",
    sellPrice:i>=7&&i<12?"16000000":"",sellCurrency:"RUB",sellDate:i>=7&&i<12?copy.date:null}))};
const restoreDemo=()=>{
  const body=JSON.stringify(backupCase);
  callbacks.change({target:{files:[{size:body.length,body}]}});
  assert(S.confirmAction);confirmYes();S.warehouse=[];loadAll();
  assert.equal(S.warehouse.length,35);assert(!S.warehouse.some(c=>c.id==="gone"));
  for(const [stage,n] of Object.entries({stock:4,transit:3,sold:5,estimate:23}))
    assert.equal(S.warehouse.filter(c=>c.status===stage).length,n);
  for(const restored of S.warehouse){
    assert.equal(carCost(restored),carCost(copy));
    assert.equal(JSON.stringify(restored.offers[0]),firstSnapshot);
    assert.equal(restored.history.length,copy.history.length);
  }
};
restoreDemo();restoreDemo();
console.log("Копия Диска · 35 демонстрационных карточек, сметы, история, исключение удалённых и повторный импорт — OK");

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
openClientQuote(id);updateOfferRow(0,"amount","16000000");sendClientQuote(id,"save");await tick();await sync();
assert(CL.synced);assert.equal(remote.get(id).data.offers[0].cents,1600000000);
assert.equal(asCard(remote.get(id)).offers[0].items[0].amount,"16000000");closeClientQuote();
const noArchive=structuredClone(remote.get(id));delete noArchive.data.offers;
noArchive.data.updatedAt=noArchive.updated_at="2029-01-01T10:00:00.010Z";remote.set(id,noArchive);
await sync();assert(CL.conflicts.has(id));assert.equal(S.warehouse[0].offers.length,1);
resolveVersion(id,false);assert(S.confirmAction.msg.includes("предложения"));hideConfirm();
resolveVersion(id,true);confirmYes();await sync();assert.equal(remote.get(id).data.offers.length,1);
console.log("Сверка версий, удаление, сбои записи, потеря ответа, смета и повторная отправка проверены");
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

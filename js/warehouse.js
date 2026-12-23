// ===== WAREHOUSE =====
// Общее сохранение расчёта из калькулятора: на склад (stock) или в прикидки (estimate).
// Прикидка — «примерился к машине с аукциона»: лежит отдельной секцией, не считается
// в «заморожено ₽», в возрасте стока и в статистике, но синхронизируется как обычная машина.
function saveCalcAs(status,allowDuplicate=false){if(!S.carName.trim()){alert("Введите название авто");return}
if(S.entries.length===0){alert("Добавьте хотя бы одну позицию");return}
for(const e of S.entries){if(e.currency!=="RUB"&&!(entryRate(e,S.rates)>0)){alert("Проверьте курсы — есть позиции без курса");return}}
const cleanRates={};Object.keys(S.rates).forEach(k=>{cleanRates[k]=numStr(S.rates[k])}); // храним каноничные курсы (точка)
// цена продажи из «Расчёт прибыли» (ручная или по целевой наценке %) → цена для клиента (askPrice, в ₽);
// в предложении клиенту сначала показывается предпросмотр этой цены
const pd=pCalc(totR(S.entries,S.rates));
if(pd.invalid){alert(MONEY_HINT);return}
if(pd.noRate){alert("Введите курс "+S.sellCurrency+" или очистите цену продажи.");return}
if(!pd.sell&&String(S.targetMarkup).trim()){alert("Проверьте наценку");return}
if(S.display!=="0"||S.editingEntry!==null){alert("Завершите ввод позиции и выберите валюту или очистите поле");return}
const askPrice=pd.sell>0?String(roundPrice(pd.sell)):"";
if(pd.sell>0&&!(money(askPrice)>0)){alert(MONEY_HINT);return}
const quote=pd.sell>0&&!pd.byMarkup?cleanQuote({amount:money(S.sellPrice),currency:S.sellCurrency,
 rate:S.rates[S.sellCurrency],source:rateSource(S.sellCurrency)}):null;
const vin=normVin(S.carInfo.vin);
if(!allowDuplicate&&vin&&S.warehouse.some(c=>c.info?.vin===vin)){
showConfirm("В базе уже есть автомобиль с этим VIN. Создать ещё одну карточку?",()=>saveCalcAs(status,true));return}
S.warehouse.unshift({id:uid(),name:S.carName.trim(),date:new Date().toISOString(),
rates:cleanRates,eurRate:cleanRates.EUR||"",usdRate:cleanRates.USD||"",
entries:JSON.parse(JSON.stringify(S.entries)),note:"",updatedAt:new Date().toISOString(),
info:normCarInfo(S.carInfo),askPrice,autopilotPrice:null,autopilotPriceAt:null,quote,offers:[],
status,transitCheckAt:status==="transit"?new Date().toISOString():null,
sellPrice:"",sellCurrency:"RUB",sellDate:null,sellRates:null,sellEurRate:"",sellUsdRate:"",history:[]});
addHist(S.warehouse[0],"created",fmt(carCost(S.warehouse[0]))+" ₽"+(status==="estimate"?" · прикидка":status==="transit"?" · в пути":""));
if(!saveWH()){S.warehouse.shift();return}
cloudUpsert(S.warehouse[0]);
rateRevision++;S.cbrBusy=false;S.carName="";S.entries=[];S.display="0";S.curCat=0;S.showReceipt=false;S.sellPrice="";S.targetMarkup="";S.sellCurrency="RUB";S.editingEntry=null;
S.carInfo=normCarInfo(null);
S.whSearch="";S.expandedCar=S.warehouse[0].id;saveDraft();render();
setTimeout(()=>document.getElementById(status==="estimate"?"est-section":status==="transit"?"transit-section":"wh-section")?.scrollIntoView({behavior:"smooth"}),150)}
function addToWH(){saveCalcAs("stock")}
function addEstimate(){saveCalcAs("estimate")}
function addTransit(){saveCalcAs("transit")}
// Сначала записываем весь изменённый набор на устройстве. При ошибке исходные
// карточки, сообщения об успехе, формы и очередь синхронизации не меняются.
function commitCards(cards,edit){
  if(cards.some(c=>!c||!S.warehouse.includes(c))){alert("Карточка изменилась. Откройте её заново.");return false}
  const pending=new Map();
  cards.forEach((car,i)=>{
    const copy=JSON.parse(JSON.stringify(car));
    if(edit(copy,i)===false)return;
    touch(copy);pending.set(car,copy)
  });
  if(!pending.size)return true;
  if(!saveWH(S.warehouse.map(car=>pending.get(car)||car)))return false;
  for(const [car,copy] of pending){
    Object.assign(car,copy);
    delete S.carReceipts[car.id];
    cloudUpsert(car)
  }
  return true
}

function moveCard(id,from,to,reason,message){
  const car=S.warehouse.find(c=>c.id===id);
  if(!car||car.status!==from)return;
  const previous={status:car.status,date:car.date,transitCheckAt:car.transitCheckAt,history:car.history};
  if(!commitCards([car],c=>{
    c.status=to;
    if(to!=="estimate")c.date=new Date().toISOString();
    c.transitCheckAt=to==="transit"?c.date:null;
    addHist(c,"edited",reason)
  }))return;
  const revision=car.updatedAt;
  S.rateApply=null;render();
  showToast(message,"Отменить",()=>{
    if(car.updatedAt!==revision){alert("После перемещения карточка изменилась. Проверьте её перед отменой.");return}
    if(commitCards([car],c=>Object.assign(c,previous)))render()
  })
}
function estToStock(id){moveCard(id,"estimate","stock","прикидка → на склад","Машина на складе")}
function estToTransit(id){moveCard(id,"estimate","transit","прикидка → в пути","Машина в пути")}
function stockToEstimate(id){moveCard(id,"stock","estimate","склад → прикидка","Машина в прикидках")}
function stockToTransit(id){moveCard(id,"stock","transit","склад → в пути","Машина в пути")}
function transitToStock(id){moveCard(id,"transit","stock","в пути → на склад (пришла)","Машина пришла — на складе")}

// Еженедельное напоминание (в приложении, при открытии): для машин «в пути» старше недели с последней
// отметки спрашиваем «пришла или ещё в пути?». Очередь — по одной машине.
function checkTransitReminders(){
const WEEK=7*864e5;
const due=S.warehouse.filter(c=>c.status==="transit"&&Date.now()-(Date.parse(c.transitCheckAt||c.date)||0)>=WEEK);
askTransit(due,0)}
function askTransit(list,i){if(screenLocked()||!list||i>=list.length)return;
// не перебиваем уже открытый диалог (напр. смены владельца облака) — ждём, пока закроют
if(S.confirmAction){setTimeout(()=>askTransit(list,i),600);return}
const car=list[i];const days=Math.max(0,Math.floor((Date.now()-(Date.parse(car.date)||Date.now()))/864e5));
showConfirm(`🚚 «${car.name}» в пути уже ${days} дн. Машина пришла или ещё едет?`,
()=>{transitToStock(car.id);setTimeout(()=>askTransit(list,i+1),120)},
()=>{const c=S.warehouse.find(x=>x.id===car.id);if(c&&c.status==="transit"){commitCards([c],draft=>{draft.transitCheckAt=new Date().toISOString()})}setTimeout(()=>askTransit(list,i+1),120)},
{yes:"✅ Пришла",no:"🚚 Ещё в пути",yesClass:"btn-green"})}

function startSell(id){S.carReceipts={};S.expandedCar=id;S.saleStarted=S.warehouse.find(c=>c.id===id)?.updatedAt;S.sellingCarId=id;S.editingCarId=null;S.sellEditMode=false;S.clientQuote=null;S.rateApply=null;S.sellFormPrice="";S.sellFormCurr="RUB";
S.sellFormRate="";S.sellFormDate=todayStr();render();jumpTo("sale-form")}
function cancelSell(){S.sellingCarId=null;S.sellEditMode=false;render()}
// смена валюты в форме продажи. Новая продажа — подставляем курс «сегодня». ПРАВКА — курс СДЕЛКИ
// для своей валюты, иначе пусто (не затираем историю курсом калькулятора; см. validateSaleForm)
function setSellFormCur(id,c,confirmed=false){
if(S.sellFormCurr===c)return;
if(!confirmed&&String(S.sellFormPrice).trim()){
showConfirm("Оставить число "+amountText(S.sellFormPrice)+" и изменить валюту продажи на "+c+" без пересчёта?",()=>setSellFormCur(id,c,true));return}
S.sellFormCurr=c;
if(S.sellEditMode){const car=S.warehouse.find(x=>x.id===id);
S.sellFormRate=(car&&c===car.sellCurrency&&c!=="RUB")?String(carSellRate(car)||""):""}
else S.sellFormRate=S.rates[c]||"";
render()}
// общая валидация и запись формы продажи (используют и продажа, и правка цены)
function validateSaleForm(car){
if(S.sellingCarId!==car.id||car.updatedAt!==S.saleStarted){alert("Данные изменились. Откройте продажу заново.");return false}
if(!validDay(S.sellFormDate)||S.sellFormDate<carDateInput(car)||S.sellFormDate>todayStr()){
alert("Дата продажи должна быть между датой покупки и сегодняшним днём");return false}
if(!(money(S.sellFormPrice)>0)){alert(MONEY_HINT);return false}
if(S.sellFormCurr!=="RUB"&&!(inputRate(S.sellFormRate)>0)){alert("Введите курс продажи");return false}
return true}
// дата продажи из формы: yyyy-mm-dd → ISO (полдень выбранного дня, без сдвига пояса);
// пустая/битая → fallback (при продаже — сейчас, при правке — прежняя дата)
function sellFormDateISO(fb){
if(!/^\d{4}-\d{2}-\d{2}$/.test(S.sellFormDate||""))return fb;
const d=new Date(S.sellFormDate+"T12:00:00");return isNaN(d)?fb:d.toISOString()}
function applySaleForm(car){
car.sellPrice=String(parseRub(S.sellFormPrice)||0);car.sellCurrency=S.sellFormCurr;
// правка продажи: без фолбэка на курс калькулятора (см. validateSaleForm), чтобы не затереть курс сделки
const sRate=S.sellFormRate;
car.sellRates={};
if(S.sellFormCurr!=="RUB")car.sellRates[S.sellFormCurr]=numStr(sRate);
// зеркала для совместимости со старыми версиями
car.sellEurRate=car.sellRates.EUR||"";car.sellUsdRate=car.sellRates.USD||""}
// краткая запись о продаже для истории/деталей: «1 500 000 ₽» или «20 000 € → 1 904 048 ₽»
function saleStr(car){const s=curInfo(car.sellCurrency);const p=fmt(parseNum(car.sellPrice)||0)+" "+s.symbol;
return car.sellCurrency!=="RUB"?p+" → "+fmt(carSellRub(car))+" ₽":p}
function doSell(id){const car=S.warehouse.find(c=>c.id===id);if(!car||car.status==="sold"||!priced(car))return;
if(!validateSaleForm(car))return;
if(!commitCards([car],car=>{
applySaleForm(car);car.status="sold";car.sellDate=sellFormDateISO(new Date().toISOString());
addHist(car,"sold",saleStr(car));
}))return;
S.rateApply=null;S.sellingCarId=null;S.sellEditMode=false;render()}
// изменить цену уже проданной: статус и дату продажи не трогаем
function startEditSale(id){S.carReceipts={};const car=S.warehouse.find(c=>c.id===id);if(!car)return;
S.saleStarted=car.updatedAt;S.sellingCarId=id;S.sellEditMode=true;S.editingCarId=null;S.clientQuote=null;S.rateApply=null;
S.sellFormPrice=String(car.sellPrice||"");S.sellFormCurr=car.sellCurrency||"RUB";
S.sellFormRate=car.sellCurrency!=="RUB"?String(carSellRate(car)||""):"";
S.sellFormDate=car.sellDate?isoToDateInput(car.sellDate):todayStr();render()}
function saveSaleEdit(id){const car=S.warehouse.find(c=>c.id===id);if(!car||car.status!=="sold")return;
if(!validateSaleForm(car))return;
if(!commitCards([car],car=>{
const was=saleStr(car),wasD=car.sellDate; // фиксируем «было» до применения новых значений
applySaleForm(car);
car.sellDate=sellFormDateISO(car.sellDate); // продал вчера, внёс сегодня — правится и дата
const now=saleStr(car),dCh=isoToDateInput(wasD||"")!==isoToDateInput(car.sellDate||"");
if(now!==was||dCh)addHist(car,"priceEdit",
(now!==was?was+" → "+now:"")+(dCh?(now!==was?" · ":"")+"дата: "+(wasD?dShort(wasD):"—")+" → "+(car.sellDate?dShort(car.sellDate):"—"):""));
}))return;
S.rateApply=null;S.sellingCarId=null;S.sellEditMode=false;render()}
function delCar(id){showConfirm("Удалить машину из базы?",()=>{
const idx=S.warehouse.findIndex(c=>c.id===id);if(idx<0)return;
const removed=S.warehouse[idx];const receipt=S.carReceipts[id];
S.warehouse.splice(idx,1);
if(!saveWH()){S.warehouse.splice(idx,0,removed);return}
cloudDelete(id);
if(S.expandedCar===id)S.expandedCar=null;if(S.clientQuote&&S.clientQuote.id===id)S.clientQuote=null;S.rateApply=null;delete S.carReceipts[id];render();
showToast("Машина удалена","Отменить",()=>{
if(S.warehouse.some(c=>c.id===id))return;
const next=S.warehouse.slice();touch(removed);next.splice(Math.min(idx,next.length),0,removed);
if(!saveWH(next))return;
S.warehouse=next;if(receipt)S.carReceipts[id]=receipt;cloudUpsert(removed);render()})})}
function retStock(id){showConfirm("Вернуть машину на склад? Данные продажи будут стёрты.",()=>{
const car=S.warehouse.find(c=>c.id===id);if(!car)return;
if(!commitCards([car],car=>{
car.status="stock";car.sellPrice="";car.sellCurrency="RUB";car.sellDate=null;
car.sellRates=null;car.sellEurRate="";car.sellUsdRate="";
addHist(car,"returned","");
}))return;
S.sellingCarId=null;S.sellEditMode=false;S.rateApply=null;render()})}
function togExp(id){
if(typeof Desk!=="undefined"&&Desk.active()&&(S.editingCarId||S.sellingCarId||S.clientQuote?.dirty)){showToast("Завершите редактирование перед закрытием карточки.");return}
S.carReceipts={};S.expandedCar=S.expandedCar===id?null:id;S.sellingCarId=null;S.sellEditMode=false;S.histOpen=false;S.clientQuote=null;S.rateApply=null;S.listBuilder=null;
if(S.editingCarId!==id)S.editingCarId=null;render()}
function togHist(){S.histOpen=!S.histOpen;render()}

// Панель курса. Склад и путь — просмотр, сохранение доступно только прикидкам.
const raR4=x=>String(Math.round(x*1e4)/1e4);
function openRateApply(scope){
const view=scope==="transit"?"transit":"stock";
scope=scope==="estimate"?"estimate":"stock";
const cars=scope==="stock"?impactCars().filter(priced):
  S.warehouse.filter(c=>c.status==="estimate"&&priced(c)&&whMatch(c)&&c.entries.some(e=>e.currency!=="RUB"));
if(!cars.length){alert(scope==="stock"?"Проверьте суммы и курсы в карточках":"Нет расходов в валюте для пересчёта");return}
// Карточки склада здесь доступны только для просмотра. Для прикидок не сбрасываем открытую правку.
if(scope==="estimate"&&(S.sellingCarId||S.editingCarId||S.clientQuote?.dirty)){alert("Завершите редактирование карточки перед пересчётом.");return}
S.listBuilder=null;
const mk=marketRates();
const source={},rates={};
for(const code of ["USD","EUR"]){
  const value=mk?.[code.toLowerCase()];
  const usdt=scope==="stock"&&code==="USD"&&S.rateSources?.USD?.startsWith("USDT");
  source[code]=value?"Рынок":"Калькулятор";
  rates[code]=value?raR4(value):usdt?"":numStr(S.rates[code]);
}
S.rateApply={scope,view,source,rates,marketTime:mk?.ts,bases:new Map(),items:cars.map(c=>({id:c.id,off:false}))};
render();
// рынок не прогрет — тянем в фоне; НЕ перетираем, если пользователь уже печатает в поле (как prefetchRates)
const panel=S.rateApply;
if(!mk&&navigator.onLine!==false)loadMarketShared().then(()=>{const m=marketRates();
if(m&&m.usd>0&&S.rateApply===panel&&!panel.dirty&&!screenLocked()){const a=document.activeElement,busy=a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
if(!busy){setPanelRates(panel,m)}}}).catch(()=>{});
setTimeout(()=>document.getElementById("rate-apply")?.scrollIntoView({behavior:"smooth",block:"start"}),100)}
function setPanelRates(panel,m){
  panel.marketTime=m.ts;
  for(const key of ["USD","EUR"]){
    const value=m[key.toLowerCase()];
    if(value>0){panel.rates[key]=raR4(value);panel.source[key]="Рынок"}
    else if(panel.source[key]==="Рынок")panel.source[key]="Прошлый курс"
  }
  render()
}
function closeRateApply(){S.rateApply=null;render()}
function raRefresh(){if(!S.rateApply)return;
const panel=S.rateApply,rev=panel.dirty;
const btn=document.getElementById("ra-refresh");
if(btn){btn.disabled=true;btn.textContent="Обновляю…"}
loadMarketShared().then(()=>{if(panel!==S.rateApply||panel.dirty!==rev||screenLocked())return;const m=marketRates();
if(m&&m.usd>0&&S.rateApply){setPanelRates(panel,m)}
else alert("Рыночный курс недоступен — попробуйте позже или впишите вручную")}).catch(()=>{
  if(panel===S.rateApply&&panel.dirty===rev&&!screenLocked())alert("Курс не обновился. Проверьте сеть или введите курс вручную.")
}).finally(()=>{if(btn){btn.disabled=false;btn.textContent="Обновить курс"}})}
function raToggle(id,on){const it=S.rateApply&&S.rateApply.items.find(x=>x.id===id);if(it){it.off=!on;render()}}
function raAll(on){if(!S.rateApply)return;S.rateApply.items.forEach(it=>it.off=!on);render()}
// себестоимость машины при курсах из панели: валютная позиция — по панели (если задан), иначе прежний курс
function raNewCost(car){const pr=S.rateApply?S.rateApply.rates:{};
return car.entries.reduce((s,e)=>{if(e.currency==="RUB")return s+e.amount;
const rp=inputRate(pr[e.currency]);const r=rp>0?rp:entryRate(e,carRates(car));
return s+e.amount*(r>0?r:0)},0)}
// применится ли рыночный курс к машине при текущих полях (есть валютная позиция под заданный курс)
function raWillApply(car,pr){return car.entries.some(e=>e.currency!=="RUB"&&pr[e.currency]>0)}
function raPr(){const r={};const u=inputRate(S.rateApply.rates.USD),e=inputRate(S.rateApply.rates.EUR);if(u>0)r.USD=u;if(e>0)r.EUR=e;return r}
function panelSource(panel,code){
  const value=panel.rates[code];
  if(!String(value).trim())return "Курс прежний";
  if(!(inputRate(value)>0))return "Проверьте курс";
  if(panel.scope==="stock"&&panel.source[code]==="Рынок"&&panel.marketTime)return "Рынок · "+rateStamp(panel.marketTime);
  return panel.source[code]
}
function estimateCostHTML(car,pr){
  const current=carCost(car),changed=raWillApply(car,pr);
  const projected=changed?raNewCost(car):current;
  const delta=roundPrice(roundPrice(projected)-roundPrice(current));
  return `<span>В прикидке<b>${fmt(current)} ₽</b></span>
    <span>По новому курсу<b>${fmt(projected)} ₽</b></span>
    <span>Разница<b class="${delta>0?"loss":delta<0?"gain":""}">${signedMoney(delta)}</b></span>`
}
function rRateApplyPv(code){
  const ra=S.rateApply;if(!ra)return;
  ra.dirty=(ra.dirty||0)+1;
  ra.source[code]="Вручную";
  const label=document.getElementById("ra-source-"+code);
  if(label)label.textContent=panelSource(ra,code);
  if(ra.scope==="stock"){updateImpact();return}
  const pr=raPr();let count=0;
  for(const it of ra.items){
    const car=S.warehouse.find(c=>c.id===it.id);if(!car)continue;
    if(!it.off&&raWillApply(car,pr))count++;
    const line=document.getElementById("ra-cost-"+it.id);
    if(line)line.innerHTML=estimateCostHTML(car,pr)
  }
  const tally=document.getElementById("ra-count");if(tally)tally.textContent=count
}
function raApply(){const ra=S.rateApply;if(!ra||ra.scope!=="estimate")return;
if(Object.values(ra.rates).some(v=>String(v).trim()&&!(inputRate(v)>0))){alert("Проверьте введённые курсы");return}
const rUSD=inputRate(ra.rates.USD),rEUR=inputRate(ra.rates.EUR);
if(!(rUSD>0)&&!(rEUR>0)){alert("Введите рыночный курс (USD и/или EUR)");return}
const pr={};if(rUSD>0)pr.USD=rUSD;if(rEUR>0)pr.EUR=rEUR;
const sel=ra.items.filter(it=>!it.off).map(it=>S.warehouse.find(c=>c.id===it.id)).filter(Boolean)
.filter(c=>c.status==="estimate"&&raWillApply(c,pr));
if(!sel.length){alert("Нет отмеченных машин с валютными позициями под этот курс");return}
showConfirm(`Пересчитать выбранные прикидки (${sel.length}) по указанным курсам? Если поле пустое, курс останется прежним.`,()=>{
const undo=[]; // снимок только реально изменённых машин
if(!commitCards(sel,car=>{const old=carCost(car);
// «было» берём из самих позиций (e.rate) — как показывает чип и как считает себестоимость; car.rates мог отстать
const oldR={};car.entries.forEach(e=>{if(e.currency!=="RUB"&&!(e.currency in oldR)){const v=numStr(e.rate);if(v)oldR[e.currency]=v}});
const before={id:car.id,entries:JSON.parse(JSON.stringify(car.entries)),rates:{...(car.rates||{})},
eurRate:car.eurRate,usdRate:car.usdRate,history:JSON.parse(JSON.stringify(car.history||[]))};
let mut=false;
car.entries.forEach(e=>{if(e.currency!=="RUB"&&pr[e.currency]>0){const nr=numStr(pr[e.currency]);if(e.rate!==nr){e.rate=nr;e.source="Переоценка прикидки · "+ra.source[e.currency];mut=true}}});
// car.rates — только для валют, реально используемых машиной (не затираем чужие фолбэки — напр. EUR у USD-only машины)
if(!car.rates)car.rates={};const used=new Set(car.entries.map(e=>e.currency));
Object.keys(pr).forEach(k=>{if(used.has(k)){const nr=numStr(pr[k]);if(car.rates[k]!==nr){car.rates[k]=nr;mut=true}}});
car.eurRate=car.rates.EUR||"";car.usdRate=car.rates.USD||"";
if(!mut)return false; // курс уже такой — не пишем историю и не синкаем
undo.push(before);
const nw=carCost(car),d=roundPrice(roundPrice(nw)-roundPrice(old));
// показываем какой курс был → стал (по каждой применённой валюте)
const sym={USD:"$",EUR:"€"},rc=[];["USD","EUR"].forEach(k=>{if(pr[k]>0&&used.has(k)){const o=numStr(oldR&&oldR[k]||""),n=numStr(pr[k]);if(o!==n)rc.push((sym[k])+" "+(o?fmtRate(Number(o)):"—")+"→"+fmtRate(Number(n)))}});
addHist(car,"edited","пересчёт по курсу"+(rc.length?" "+rc.join(", "):"")+": "+fmt(nw)+" ₽"+(d?" ("+(d>0?"+":"")+fmt(d)+")":""));
}))return;
S.rateApply=null;render();
if(!undo.length){showToast("Курс уже такой — ничего не изменилось");return}
const applied=undo.map(s=>sel.find(c=>c.id===s.id)),versions=applied.map(c=>c.updatedAt);
showToast("Курс применён к "+undo.length+" маш.","Отменить",()=>{
if(applied.some((c,i)=>c.updatedAt!==versions[i])){alert("После переоценки данные изменились. Проверьте прикидки.");return}
if(commitCards(applied,(c,i)=>Object.assign(c,undo[i])))render()})})}
function rateFieldsHTML(codes){
  const ra=S.rateApply;
  return `<div class="scenario-fields">
    ${codes.map(code=>`<label>₽ за 1 ${code}
      <input class="edit-input" type="text" inputmode="decimal" maxlength="24" aria-label="Новый курс ${code}" placeholder="Как в карточке" value="${esc(ra.rates[code])}" oninput="S.rateApply.rates['${code}']=this.value;rRateApplyPv('${code}')">
      <small id="ra-source-${code}">${panelSource(ra,code)}</small></label>`).join("")}
    <button id="ra-refresh" onclick="raRefresh()">Обновить курс</button></div>`
}
function rateApplyHTML(forScope){
  const ra=S.rateApply;if(!ra||forScope&&forScope!==ra.scope)return "";
  if(ra.scope==="stock")return impactHTML();
  const pr=raPr(),cars=new Map(S.warehouse.filter(c=>c.status==="estimate").map(c=>[c.id,c]));
  const items=ra.items.filter(it=>cars.has(it.id));
  const active=items.filter(it=>!it.off&&raWillApply(cars.get(it.id),pr)).length;
  const codes=["USD","EUR"].filter(code=>items.some(it=>cars.get(it.id).entries.some(e=>e.currency===code)));
  return `<section class="stock-panel" id="rate-apply">
    <div class="bill-head"><h3>Пересчёт прикидок</h3>
      <button onclick="closeRateApply()">Закрыть</button></div>
    <p>Пересчёт затронет только отмеченные прикидки.</p>
    ${rateFieldsHTML(codes)}
    ${items.length>1?`<div class="tools"><button onclick="raAll(true)">Выбрать все</button><button onclick="raAll(false)">Снять выбор</button></div>`:""}
    ${items.map(it=>{
      const car=cars.get(it.id);
      return `<div class="scenario-row">
        <label class="tool-check"><input type="checkbox" ${it.off?"":"checked"} onchange="raToggle('${esc(car.id)}',this.checked)"><strong>${esc(car.name)}</strong></label>
        <div class="card-money" id="ra-cost-${esc(car.id)}">${estimateCostHTML(car,pr)}</div>
      </div>`
    }).join("")}
    <button class="solid" onclick="raApply()">Пересчитать прикидки (<span id="ra-count">${active}</span>)</button>
  </section>`
}
function cpToCalc(id){const car=S.warehouse.find(c=>c.id===id);if(!car)return;
const doCopy=()=>{
rateRevision++;S.cbrBusy=false;S.carName=car.name;S.rateSources={};S.cbrInfo="";
S.carInfo=normCarInfo(car.info); // данные авто (VIN, цвета, год) едут вместе с расчётом
const cr=carRates(car);Object.keys(cr).forEach(c=>{if(cr[c])S.rates[c]=cr[c]});
car.entries.forEach(e=>{if(e.currency!=="RUB"&&CUR[e.currency]&&!S.activeCur.includes(e.currency))S.activeCur.push(e.currency)});
S.activeCur=Object.keys(CUR).filter(k=>S.activeCur.includes(k));
S.entries=JSON.parse(JSON.stringify(car.entries));S.display="0";S.curCat=0;S.showReceipt=false;S.sellPrice="";S.targetMarkup="";S.sellCurrency="RUB";
S.editingEntry=null; // иначе форма правки позиции «прилипнет» к скопированной машине со старыми значениями
if(typeof Desk!=="undefined"&&Desk.active())Desk.copied();
saveDraft();render();window.scrollTo({top:0,behavior:"smooth"});
// копия не связана с машиной: правки в калькуляторе её не меняют, а сохранение создаст новую — говорим прямо
showToast("Это копия для нового расчёта. Машина «"+car.name.slice(0,40)+"» не изменится — её меняет ✏️ ПРАВКА")};
// незавершённый расчёт в калькуляторе не затираем молча
if(S.entries.length)showConfirm("Заменить текущий расчёт данными этой машины?",doCopy);
else doCopy()}

// ===== CAR EDIT MODE (per-entry rates and amounts) =====
// ISO-строка → yyyy-mm-dd для input[type=date] (локальный день, без сдвига пояса)
function isoToDateInput(iso){try{const d=new Date(iso);if(isNaN(d))return"";
const p=n=>String(n).padStart(2,"0");return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate())}catch(e){return""}}
function carDateInput(car){return isoToDateInput(car.date)}
// Человекочитаемый дифф правки для истории: что именно менялось (курсы валют, суммы позиций,
// добавленные/удалённые позиции). Возвращает массив коротких строк «поле: было→стало».
function editDiffNote(oldE,newE){
const sym={USD:"$",EUR:"€"};const parts=[];
// курс валюты берём из самих позиций (e.rate) — там правится в редакторе, не в car.rates
// История ниже сравнивает каждую оплату, включая повторные расходы одной валюты.
// позиции — сопоставляем по названию (label), запасной ключ — категория.
// Очередь старых на каждый ключ: дубли одного названия (две «Прочие расходы») мэтчим по ПОРЯДКУ.
const key=e=>(e.label||e.category||"позиция");
const oldByKey=Object.create(null);(oldE||[]).forEach(e=>{(oldByKey[key(e)]=oldByKey[key(e)]||[]).push(e)});
(newE||[]).forEach(e=>{const k=key(e);const o=(oldByKey[k]||[]).shift();
const cur=e.currency==="RUB"?"₽":(sym[e.currency]||e.currency);
const na=money(e.amount);
if(!o)parts.push("+ "+k+": "+fmt(na)+" "+cur);
else{if(o.currency!==e.currency)parts.push(k+" "+o.currency+" → "+e.currency);
if(e.currency!=="RUB"&&numStr(o.rate)!==numStr(e.rate))parts.push(k+" · "+cur+" "+(o.rate||"—")+" → "+e.rate);
const oa=parseNum(o.amount);if(oa!==na)parts.push(k+": "+fmt(oa)+"→"+fmt(na)+" "+cur)}});
// не разобранные из очередей = удалённые позиции
Object.keys(oldByKey).forEach(k=>{(oldByKey[k]||[]).forEach(()=>parts.push("− "+k))});
return parts}

function startCarEdit(id){S.carReceipts={};const car=S.warehouse.find(c=>c.id===id);if(!car)return;
S.editingCarId=id;S.sellingCarId=null;S.sellEditMode=false;S.clientQuote=null;S.rateApply=null;S.listBuilder=null;S.expandedCar=id;
S.editName=car.name;S.editDate=carDateInput(car);S.editAskPrice=car.askPrice||"";S.editNote=car.note||"";
S.editAutopilotPrice=car.autopilotPrice||"";S.editAutopilotClear=false;
S.editInfo=normCarInfo(car.info);S.bulkBefore=new Map();S.editStarted=car.updatedAt;
const cr=carRates(car);
S.editCarEntries=car.entries.map(e=>({...e,
rate:e.rate||(e.currency==="RUB"?"":(cr[e.currency]||""))}));
syncBulkRates();
render()}
// Общее поле курса показывает курс САМОЙ машины (раньше — сегодняшний курс калькулятора, что путало):
// у всех позиций валюты курс один → он; курсы разные (платили в разные дни) → пусто с подсказкой «разные».
function syncBulkRates(){if(!S.editCarEntries)return;const seen={};
S.editCarEntries.forEach(e=>{if(e.currency==="RUB")return;const r=numStr(e.rate);
if(!(e.currency in seen))seen[e.currency]=r;else if(seen[e.currency]!==r)seen[e.currency]=null});
S.bulkRates={};Object.keys(seen).forEach(c=>{S.bulkRates[c]=seen[c]||""});
// если форма уже на экране — обновляем общие поля без перерисовки (фокус в поле позиции не теряется)
document.querySelectorAll("input[data-bulk-cur]").forEach(el=>{const c=el.getAttribute("data-bulk-cur");
if(c in S.bulkRates&&document.activeElement!==el)el.value=S.bulkRates[c]})}
function cancelCarEdit(){S.editingCarId=null;S.editCarEntries=null;render()}
function saveCarEdit(id){const car=S.warehouse.find(c=>c.id===id);if(!car||S.editingCarId!==id||!S.editCarEntries)return;
if(car.updatedAt!==S.editStarted){alert("Карточка обновлена на другом устройстве. Откройте её заново.");return}
if(!validDay(S.editDate)||S.editDate>todayStr()||(car.sellDate&&S.editDate>isoToDateInput(car.sellDate))){alert("Проверьте дату покупки");return}
if(String(S.editAskPrice).trim()&&!(money(S.editAskPrice)>0)){alert(MONEY_HINT);return}
const canPrice=car.status==="stock"||car.status==="transit";
const amount=canPrice?autopilotRub(S.editAutopilotPrice):null;
if(canPrice&&amount===null){alert("Цена для АВТОПИЛОТА должна быть целой суммой в рублях от 1 до 999 999 999 999. Для цены по запросу очистите поле.");return}
const oldPrice=car.autopilotPrice??null;
const nextPrice=canPrice&&(amount||S.editAutopilotClear||oldPrice!==null)?amount:oldPrice;
const priceChanged=nextPrice!==oldPrice;
if(Object.values(S.bulkRates).some(v=>String(v).trim()&&!(inputRate(v)>0))){alert("Проверьте общий курс");return}
if(!S.editCarEntries.length){alert("Добавьте расход");return}
if(!String(S.editName||"").trim()){alert("Введите название авто");return}
for(const e of S.editCarEntries){if(!(money(e.amount)>0)){alert(MONEY_HINT);return}
if(e.currency!=="RUB"&&!(inputRate(e.rate)>0)){alert("Проверьте курсы — есть пустые");return}}
if(!commitCards([car],car=>{
const oldCost=carCost(car); // себестоимость до правки — для истории
// снимок ДО перезаписи — чтобы в истории показать что именно менялось (курсы, суммы позиций).
// rate с тем же фолбэком, что в редакторе (легаси-курс мог лежать в car.rates) — иначе фантом «—→X».
const _ocr=carRates(car);
const oldEntriesSnap=car.entries.map(e=>({label:e.label,category:e.category,amount:e.amount,currency:e.currency,
rate:e.rate||(e.currency==="RUB"?"":(_ocr[e.currency]||""))}));
const oldNameSnap=car.name;
// сигнатура значимых полей (дата — на уровне дня): событие пишем, только если реально что-то изменилось
const sig=c=>JSON.stringify({n:c.name||"",no:c.note||"",a:c.askPrice||"",ap:c.autopilotPrice??null,d:carDateInput(c),e:c.entries,i:c.info||null});
const before=sig(car);
car.entries=S.editCarEntries.map(e=>{const{_new,...rest}=e;
return{...rest,amount:money(e.amount),rate:e.currency==="RUB"?"":numStr(e.rate)}});
// ресинк карты курсов машины из позиций (иначе car.rates устаревает → cpToCalc/raApply берут старый курс)
car.rates=car.rates||{};car.entries.forEach(e=>{if(e.currency!=="RUB"&&e.rate)car.rates[e.currency]=e.rate});
car.eurRate=car.rates.EUR||"";car.usdRate=car.rates.USD||"";
car.name=S.editName.trim();
car.note=String(S.editNote||"").trim().slice(0,500);
car.info=normCarInfo(S.editInfo);
const ap=money(S.editAskPrice),ask=ap>0?String(ap):"";
if(ask!==car.askPrice)car.quote=null;
car.askPrice=ask;
if(priceChanged){car.autopilotPrice=nextPrice;car.autopilotPriceAt=Date.now()}
// пустую/битую дату не трогаем; иначе фиксируем полдень выбранного дня (без сдвига пояса)
if(carDateInput(car)!==S.editDate){const d=new Date(S.editDate+"T12:00:00");if(!isNaN(d))car.date=d.toISOString()}
if(sig(car)!==before){const newCost=carCost(car);const dCost=roundPrice(newCost-oldCost); // дельта на уровне ₽
const parts=editDiffNote(oldEntriesSnap,car.entries); // что именно менялось (курсы из позиций, суммы)
if(car.name!==oldNameSnap)parts.unshift("название");
if(priceChanged)parts.unshift("АВТОПИЛОТ · "+(nextPrice?fmt(Number(nextPrice))+" ₽":"цена по запросу"));
let det=parts.join(" · ");if(det.length>88)det=det.slice(0,87)+"…"; // оставляем место для итоговой суммы (лимит 120)
addHist(car,"edited",(det?det+" · ":"")+fmt(newCost)+" ₽"+(dCost?" ("+(dCost>0?"+":"")+fmt(dCost)+")":""));}
}))return;
S.editingCarId=null;S.editCarEntries=null;render();
if(priceChanged&&!(typeof CL!=="undefined"&&CL.user&&CL.sb))sendAutopilotPrice(car)}
function updEditEntry(i,field,val){if(!S.editCarEntries)return;S.editCarEntries[i][field]=val;
if(field==="rate"){const e=S.editCarEntries[i];S.bulkBefore.delete(e);e.source="Вручную";syncBulkRates()}updEditCost()}
function updEditCost(){if(!S.editCarEntries)return;
const car=S.warehouse.find(c=>c.id===S.editingCarId);if(!car)return;
const entries=S.editCarEntries.map(e=>({...e,amount:money(e.amount)||0}));
// null вместо карты курсов машины: строка без введённого курса честно даёт 0 ₽ в превью
const cost=totR(entries,null);
const el=document.getElementById("edit-cost-val");if(el)el.textContent=fmt(cost)+" ₽";
// разница с исходной
const orig=carCost(car);const diff=cost-orig;
const del=document.getElementById("edit-cost-diff");
if(del){del.textContent=(diff===0?"без изменений":(diff>0?"+":"")+fmt(diff)+" ₽ к исходной");
del.style.color=diff>0?"var(--neg)":diff<0?"var(--pos)":"var(--t4)"}}
// Общий курс валюты: вводишь — он СРАЗУ встаёт во все позиции этой валюты (раньше нужно было ещё нажать
// «→ ВСЕМ», и без этого «Сохранить» ничего не меняло). Без render(): поле не теряет фокус при наборе.
function bulkInput(curr,val){
if(!S.editCarEntries)return;
S.bulkRates[curr]=val;
const matching=S.editCarEntries.filter(e=>e.currency===curr);
for(const e of matching){
if(!S.bulkBefore.has(e))S.bulkBefore.set(e,{rate:e.rate,source:e.source||""});
if(inputRate(val)>0){e.rate=numStr(val);e.source="Вручную"}
else Object.assign(e,S.bulkBefore.get(e));
}
document.querySelectorAll('input[data-rate-cur="'+curr+'"]').forEach((el,i)=>{if(matching[i])el.value=matching[i].rate});
updEditCost()}

// ===== ДОБАВЛЕНИЕ РАСХОДА К МАШИНЕ (в режиме правки) =====
function addEditEntry(){if(!S.editCarEntries)return;
const cat=CATS.find(c=>c.id==="other")||CATS[CATS.length-1];
S.editCarEntries.push({_new:true,category:cat.id,label:cat.label,icon:cat.icon,amount:"",currency:"RUB",rate:""});
render()}
function rmEditEntry(i){
  const entry=S.editCarEntries?.[i];if(!entry)return;
  if(S.editCarEntries.length===1){alert("Нужна хотя бы одна статья расходов.");return}
  const remove=()=>{
    if(S.editCarEntries?.[i]!==entry)return;
    S.editCarEntries.splice(i,1);S.bulkBefore.delete(entry);syncBulkRates();render()
  };
  if(entry._new)remove();else showConfirm("Убрать расход «"+entry.label+"» из правки? Карточка изменится после сохранения.",remove)
}
function setEditEntryCat(i,catId){const c=CATS.find(x=>x.id===catId);const e=S.editCarEntries&&S.editCarEntries[i];
if(!c||!e)return;e.category=c.id;e.label=c.label;e.icon=c.icon;render()}
function setEditEntryCur(i,cur){const e=S.editCarEntries&&S.editCarEntries[i];if(!e||!CUR[cur]||cur===e.currency)return;
S.bulkBefore.delete(e);e.source=rateSource(cur);e.currency=cur;e.rate=cur==="RUB"?"":(S.rates[cur]||"");syncBulkRates();render()}
// выбор цвета кузова/салона в правке машины (свотч или палитра); "" — сброс. Пишется в car при СОХРАНИТЬ.
function setEditColor(field,hex){if(!S.editInfo)return;S.editInfo[field]=normColor(hex);S.colorOpen=null;render()}

// ===== BACKUP =====
function autopilotPriceEditor(car){
 const hint=car.autopilotPrice==null?"Сохранить цену витрины":"По запросу";
 return `<div class="ap-price">
 <label class="edit-lbl" for="ap-price">Цена для АВТОПИЛОТА, ₽</label>
 <input id="ap-price" class="edit-input" type="text" inputmode="numeric" data-money maxlength="24" aria-describedby="ap-help"
 placeholder="${S.editAutopilotClear?"По запросу":hint}" value="${esc(amountText(S.editAutopilotPrice))}"
 oninput="S.editAutopilotPrice=readAmount(this,event);S.editAutopilotClear=false">
 <div id="ap-help">${typeof CL!=="undefined"&&CL.user?"Для связанной по VIN машины цена на витрине обновится после синхронизации.":"Для локальной передачи цены сохраните файл в «Загрузки» на Mac."}</div>
 <button type="button" onclick="setAutopilotRequest()">По запросу</button></div>`
}
function setAutopilotRequest(){
 const input=document.getElementById("ap-price");
 S.editAutopilotPrice="";S.editAutopilotClear=true;
 input.value="";input.placeholder="По запросу"
}
function autopilotVin(car){
 return String(car.info?.vin||"").replace(/[\s-]/g,"").toUpperCase()
}
// Same two digests as the existing owner links. No raw IDs, VINs or accounting data.
async function autopilotDigest(kind,value){
 const text="["+JSON.stringify(kind)+", "+JSON.stringify(String(value))+"]";
 const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
 return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("")
}
async function sendAutopilotPrice(car){
 const vin=autopilotVin(car),at=car.autopilotPriceAt,price=car.autopilotPrice;
 if(!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)||!safeId(car.id)||!["stock","transit"].includes(car.status)||
    S.warehouse.some(c=>c!==car&&(c.id===car.id||autopilotVin(c)===vin)&&c.status!=="estimate")){
    showToast("Цена сохранена в AvtoCalc. Для автообновления нужен уникальный полный VIN и связь с витриной.");return
 }
 try{
   const [source,vehicle]=await Promise.all([autopilotDigest("avto",car.id),autopilotDigest("vin",vin)]);
   if(screenLocked()||!S.warehouse.includes(car)||at!==car.autopilotPriceAt||vin!==autopilotVin(car)||!["stock","transit"].includes(car.status))return;
   const record={version:1,at,source,vehicle,price};
   const href=URL.createObjectURL(new Blob([JSON.stringify(record)],{type:"application/json"}));
   const a=document.createElement("a");a.href=href;a.download="Autopilot_price_"+at+".json";
   document.body.appendChild(a);a.click();document.body.removeChild(a);
   setTimeout(()=>URL.revokeObjectURL(href),15000);
   showToast("Цена сохранена. Проверьте файл Autopilot_price в «Загрузках» на Mac.")
 }catch(_){showToast("Цена сохранена в AvtoCalc. Для передачи в витрину используйте «Экспорт базы».")}
}
function exportData(){
const data={version:2,exported:new Date().toISOString(),warehouse:S.warehouse};
const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
const a=document.createElement("a");a.href=URL.createObjectURL(blob);
a.download="АвтоСклад_бэкап_"+new Date().toLocaleDateString("ru-RU").replace(/\./g,"-")+".json";
document.body.appendChild(a);a.click();document.body.removeChild(a);
setTimeout(()=>URL.revokeObjectURL(a.href),1000);markBackup();S.backupHidden=true;render()}
function importData(){document.getElementById("import-file").click()}
document.getElementById("import-file").addEventListener("change",function(ev){
const f=ev.target.files[0];if(!f){return}
// отклоняем огромный файл ДО чтения/парсинга — иначе он подвесит вкладку ещё до лимита машин.
// потолок щедрый: даже тяжёлый бэкап 5000 машин (заметки/история) укладывается, цель — отсечь абсурд
const MAX_FILE=100*1024*1024; // 100 МБ
if(f.size>MAX_FILE){alert("Файл слишком большой ("+Math.round(f.size/1048576)+" МБ). Максимум 100 МБ.");ev.target.value="";return}
const reader=new FileReader();
reader.onerror=()=>{alert("Не удалось прочитать файл");ev.target.value=""};
reader.onload=e=>{try{const data=JSON.parse(e.target.result);
const rawAll=Array.isArray(data)?data:(data.warehouse||[]);
const MAX_IMPORT=5000; // потолок против раздутого бэкапа (реальному складу столько не нужно)
const raw=(Array.isArray(rawAll)?rawAll:[]).slice(0,MAX_IMPORT);
const cars=raw.map(c=>{
const n=normalizeCar(c);
if(!n||!priced(n)||n.entries.length!==c.entries.length)return null;
if(c.entries.some(e=>!["USD","EUR","RUB"].includes(e.currency)||!(money(e.amount)>0)))return null;
if(n.status==="sold"&&(!(money(c.sellPrice)>0)||!["USD","EUR","RUB"].includes(c.sellCurrency)||!n.sellDate||isoToDateInput(n.sellDate)<carDateInput(n)))return null;
return n}).filter(Boolean);
if(!cars.length){alert("Нет подходящих карточек. Проверьте суммы, даты, валюты и курсы в файле.");return}
const skipped=raw.length-cars.length;
const truncated=(Array.isArray(rawAll)?rawAll.length:0)-raw.length;
showConfirm(`Найдено машин: ${cars.length}${skipped?` (пропущено неполных или повреждённых: ${skipped})`:""}${truncated>0?` (обрезано сверх лимита: ${truncated})`:""}. Добавить к текущему складу? (уже известные ID, включая облачные удаления, пропускаются)`,()=>{
if(screenLocked())return;
const added=[];
for(const nc of cars){
if(S.warehouse.some(c=>c.id===nc.id)||CL.bases.has(nc.id)||opFor(nc.id))continue;
S.warehouse.push(nc);added.push(nc)}
if(!saveWH()){S.warehouse.splice(S.warehouse.length-added.length);return}
added.forEach(cloudUpsert);render();showToast("Добавлено карточек — "+added.length+". Пропущено — "+(raw.length-added.length));
if(typeof fullSync==="function")fullSync()})}catch(err){alert("Ошибка чтения файла")}};
reader.readAsText(f);ev.target.value=""});

// ===== ПОИСК И СОРТИРОВКА =====
function whMatch(car){const q=S.whSearch.trim().toLowerCase();
return !q||(car.name+" "+(car.note||"")+" "+(car.info?.vin||"")).toLowerCase().includes(q)}
function sortStock(list){const l=[...list];
if(S.whSort==="old")return l.sort((a,b)=>(a.date||"").localeCompare(b.date||""));
if(S.whSort==="exp")return l.sort((a,b)=>carCost(b)-carCost(a));
if(S.whSort==="cheap")return l.sort((a,b)=>carCost(a)-carCost(b));
return l.sort((a,b)=>(b.date||"").localeCompare(a.date||""))}
function stockListHTML(){
const stk=sortStock(S.warehouse.filter(c=>c.status==="stock"&&whMatch(c)));
if(!stk.length)return `<div class="empty-state"><div class="em-icon">🏭</div><div class="em-text">${S.whSearch.trim()?"Ничего не найдено":"Склад пуст"}<br><span style="color:var(--t5);font-size:11px">${S.whSearch.trim()?"Поправьте запрос":"Добавьте машину через калькулятор"}</span></div></div>`;
return stk.map(c=>carCardHTML(c)).join("")}
function soldListHTML(){
const sld=S.warehouse.filter(c=>c.status==="sold"&&whMatch(c));
if(!sld.length)return `<div class="empty-state"><div class="em-icon">📊</div><div class="em-text">${S.whSearch.trim()?"Ничего не найдено":"Нет проданных машин"}</div></div>`;
return sld.map(c=>carCardHTML(c)).join("")}
function togglePreferences(open=!S.preferences){
  S.preferences=open;render();
  if(open){jumpTo("preferences");checkCopies(true)}
}
function settingsHTML(){
  if(!S.preferences)return "";
  return `<section class="preferences" id="preferences">
    <div class="bill-head"><h2>Настройки</h2><button onclick="togglePreferences(false)">Закрыть</button></div>
    <div class="tools">
      <button onclick="toggleTheme()">${S.theme==="light"?"Тёмная тема":"Светлая тема"}</button>
      <button onclick="exportCSV()">Таблица CSV</button>
      <button onclick="exportData()">Сохранить копию</button>
      <button onclick="importData()">Импорт JSON</button>
    </div>${cloudBoxHTML()}</section>`
}
function rLists(){
  if(screenLocked())return;
  S.listBuilder=null;S.rateApply=null;
  const el=document.getElementById("inventory-results");
  if(el)el.innerHTML=inventoryResults();
}
function inventoryResults(){
  const filtered=S.warehouse.filter(whMatch),q=!!S.whSearch.trim();
  const anchors=[["stock","Склад","wh"],["transit","В пути","transit"],["estimate","Прикидки","est"],["sold","Продано","sold"]];
  return `<div class="inventory-tabs">${anchors.map(([status,name,id])=>{
    const count=filtered.filter(c=>c.status===status).length;
    return count?`<button onclick="jumpTo('${id}-section')">${name} <b>${count}</b></button>`:""
  }).join("")}</div>`+(q&&!filtered.length?
    `<p class="empty-prompt">Ничего не найдено. Проверьте VIN или название.</p><div id="sold-section"></div>`:
    whHTML()+transitHTML()+estHTML()+soldHTML())
}
function inventoryHTML(){
  return `<section id="inventory">
    <div class="inv-heading"><h2>Автомобили</h2>
      <div class="search-wrap"><input type="search" class="wh-search" aria-label="Поиск по всем автомобилям" placeholder="Модель, VIN или заметка" value="${esc(S.whSearch)}" oninput="S.whSearch=this.value;rLists()">
        <button aria-label="Очистить поиск" onclick="S.whSearch='';this.previousElementSibling.value='';rLists()">×</button></div>
    </div>
    <div id="inventory-results">${inventoryResults()}</div>
  </section>`
}
function whHTML(){
  const stk=S.warehouse.filter(c=>c.status==="stock"&&whMatch(c));
  const frozen=stk.filter(priced).reduce((s,c)=>s+carCost(c),0);
  let h=`<section id="wh-section"><div class="group-title"><h3>На складе · ${stk.length}</h3>
    ${stk.length?`<span>Вложено <b>${fmt(frozen)} ₽</b></span>`:""}</div>`;
  if(backupNeeded())h+=`<div class="backup-warn">Давно не было копии склада.<button onclick="exportData()">Сохранить копию</button></div>`;
  if(stk.length)h+=`<div class="stock-tools">
    <select aria-label="Сортировка склада" onchange="S.whSort=this.value;document.getElementById('wh-list').innerHTML=stockListHTML()">
    ${[["new","Сначала новые"],["old","Дольше на складе"],["exp","Дороже"],["cheap","Дешевле"]].map(([k,l])=>`<option value="${k}" ${S.whSort===k?"selected":""}>${l}</option>`).join("")}</select>
    ${stk.some(priced)?impactButton():""}
    <button aria-expanded="${!!S.listBuilder}" onclick="S.listBuilder?closeListBuilder():openListBuilder()">Список для клиента</button></div>`;
  h+=listBuilderHTML()+(S.rateApply?.view==="transit"&&S.warehouse.some(c=>c.status==="transit"&&whMatch(c))?"":rateApplyHTML("stock"));
  return h+`<div id="wh-list">${!stk.length&&S.whSearch.trim()?"":stockListHTML()}</div></section>`
}
function estHTML(){
  const est=S.warehouse.filter(c=>c.status==="estimate"&&whMatch(c));
  if(!est.length)return "";
  const fx=est.some(c=>c.entries.some(e=>e.currency!=="RUB"));
  return `<section id="est-section"><div class="group-title"><h3>Прикидки · ${est.length}</h3>
    ${fx?`<button onclick="openRateApply('estimate')">Пересчитать по курсу</button>`:""}</div>
    ${rateApplyHTML("estimate")}${est.map(carCardHTML).join("")}</section>`
}
function transitHTML(){
  const tr=S.warehouse.filter(c=>c.status==="transit"&&whMatch(c));
  if(!tr.length)return "";
  const cost=tr.filter(priced).reduce((s,c)=>s+carCost(c),0);
  return `<section id="transit-section"><div class="group-title"><h3>В пути · ${tr.length}</h3>
  <span>Вложено <b>${fmt(cost)} ₽</b></span></div>
  ${tr.some(priced)?`<div class="stock-tools">${impactButton("transit")}</div>`:""}
  ${S.rateApply?.view==="transit"?rateApplyHTML("stock"):""}${tr.map(carCardHTML).join("")}</section>`
}
function soldHTML(){
  const sold=S.warehouse.filter(c=>c.status==="sold"&&whMatch(c));
  const total=sold.filter(priced).reduce((s,c)=>s+carProfit(c),0);
  return `<section id="sold-section"><div class="group-title"><h3>Проданные · ${sold.length}</h3>
  ${sold.length?`<span>Прибыль <b class="${total>=0?"gain":"loss"}">${signedMoney(total)}</b></span>`:""}</div>
  <div id="sold-list">${soldListHTML()}</div></section>`
}

function carRateChipHTML(car){
const parts=[];
for(const c of ["USD","EUR"]){
const rr=[...new Set(car.entries.filter(e=>e.currency===c).map(e=>entryRate(e,carRates(car))).filter(Boolean))];
if(rr.length)parts.push(curInfo(c).symbol+" "+rr.map(fmtRate).join(" / "))}
return parts.length?`<span class="wh-rate-chip">${parts.join(" · ")}</span>`:""}
function carCardHTML(car){
if(!priced(car)&&S.editingCarId!==car.id)return `<div class="wh-card"><div class="wh-car-name">${esc(car.name)}</div>
<p>Нет суммы или курса. Машина исключена из финансовых итогов до проверки.</p>
<button class="backup-btn" onclick="startCarEdit('${esc(car.id)}')">Проверить расходы</button>
${car.status==="sold"?`<button class="backup-btn" onclick="retStock('${esc(car.id)}')">Отменить продажу</button>`:""}</div>`;
const cost=carCost(car),exp=S.expandedCar===car.id,selling=S.sellingCarId===car.id,editing=S.editingCarId===car.id;
const sellR=carSellRub(car),pr=sellR-cost;
const rateChip=carRateChipHTML(car); // зафиксированный за позициями курс — под ценой справа
const mk=cost>0?marketRates():null; // справочный эквивалент цены в валюте по рыночному курсу банка
const sold=car.status==="sold",sale=sold?sellR:parseNum(car.askPrice);
const margin=sale>0?(sale-cost)/sale*100:null;
const markup=sale>0&&cost>0?(sale-cost)/cost*100:null;
const days=daysBetween(car.date,sold?car.sellDate:new Date());
const status={sold:"Продано",stock:"На складе",estimate:"Прикидка",transit:"В пути"}[car.status];
const label=[car.info?.year,car.info?.vin?"VIN · "+car.info.vin.slice(-6):"",dShort(car.date)].filter(Boolean).join("  ·  ");
let h=`<article class="wh-card ${car.status}">
<button class="card-toggle" aria-expanded="${exp}" onclick="togExp('${esc(car.id)}')">
  <span class="card-title"><b>${esc(car.name)}</b><span class="card-age ${car.status==="stock"&&days>=90?"loss":car.status==="stock"&&days>=60?"age-warn":""}">${status}${car.status!=="estimate"?" · "+days+" дн.":""} ${exp?"▴":"▾"}</span></span>
  <span class="card-note">${esc(label)} ${carColorsHTML(car.info,false)}</span>
  <span class="card-money">
    <span>Себестоимость<b>${fmt(cost)} ₽</b></span>
    <span>${sold?"Продажа":"Цена клиенту"}<b>${sale>0?fmt(sale)+" ₽":"—"}</b></span>
    <span>${sold?"Прибыль":"Плановая прибыль"}<b class="${sale>0?sale>=cost?"gain":"loss":""}">${sale>0?signedMoney(sale-cost):"—"}</b></span>
  </span>
  <span class="card-foot">
    <span>${sale>0?"Маржа "+fmtD(margin,2)+"% · Наценка "+(markup==null?"—":fmtD(markup,2)+"%"):"Цена пока не задана"}</span>
    ${rateChip}
  </span>
</button>`;
if(!exp&&car.status==="stock")h+=`<div class="quick-actions">
  <button onclick="openClientQuote('${esc(car.id)}')">Чек клиенту</button>
  <button class="solid" onclick="startSell('${esc(car.id)}')">Продать</button></div>`;

if(exp&&editing&&S.editCarEntries){
// ===== РЕЖИМ РЕДАКТИРОВАНИЯ КУРСОВ И СУММ =====
const bulkCurs=Object.keys(S.bulkRates);
h+=`<div class="wh-detail" onclick="event.stopPropagation()">
<div class="edit-columns"><div><div style="color:var(--gold);font-size:11px;font-weight:700;margin-bottom:10px;letter-spacing:1px">РЕДАКТИРОВАНИЕ МАШИНЫ</div>
<div class="edit-fields" style="margin-bottom:10px">
<div class="edit-field" style="flex:2"><label class="edit-lbl">НАЗВАНИЕ</label>
<input type="text" class="edit-input" value="${esc(S.editName)}" oninput="S.editName=this.value"></div>
<div class="edit-field"><label class="edit-lbl">ДАТА ПОКУПКИ</label>
<input type="date" class="edit-input edit-date" value="${esc(S.editDate)}" oninput="S.editDate=this.value"></div></div>
<div class="edit-fields" style="margin-bottom:10px">
<div class="edit-field"><label class="edit-lbl">ЦЕНА ДЛЯ КЛИЕНТА ₽ (для списка машин, не себестоимость)</label>
<input type="text" inputmode="decimal" maxlength="32" class="edit-input" placeholder="не указана" aria-label="Цена для клиента, ₽" data-money value="${esc(amountText(S.editAskPrice))}" oninput="S.editAskPrice=readAmount(this,event)"></div></div>
${car.status==="stock"||car.status==="transit"?autopilotPriceEditor(car):""}
<div class="edit-fields" style="margin-bottom:10px">
<div class="edit-field"><label class="edit-lbl">ЗАМЕТКА (контакты, детали — только для себя)</label>
<textarea class="edit-input edit-area" rows="2" maxlength="500" placeholder="пусто" oninput="S.editNote=this.value">${esc(S.editNote)}</textarea></div></div>
<div style="color:var(--t4);font-size:9px;margin-bottom:6px;letter-spacing:.5px">ДАННЫЕ АВТО — попадают в чек клиенту (кроме VIN, он внутренний):</div>
<div class="edit-fields" style="align-items:flex-end;margin-bottom:8px">
<div class="edit-field" style="flex:2"><label class="edit-lbl">VIN (внутренний)</label>
<input type="text" maxlength="20" class="edit-input" placeholder="WBA..." value="${esc(S.editInfo.vin)}" oninput="S.editInfo.vin=this.value"></div>
<div class="bulk-apply" onclick="vinFillEdit()">🔎 ПО VIN</div></div>
<div class="edit-fields" style="margin-bottom:8px">
<div class="edit-field"><label class="edit-lbl">ГОД ВЫПУСКА</label>
<input type="text" inputmode="numeric" maxlength="4" class="edit-input" placeholder="2023" value="${esc(S.editInfo.year)}" oninput="S.editInfo.year=this.value"></div>
<div class="edit-field"><label class="edit-lbl">ОБЪЁМ, Л</label>
<input type="text" inputmode="decimal" maxlength="10" class="edit-input" placeholder="3.5" value="${esc(S.editInfo.vol)}" oninput="S.editInfo.vol=this.value"></div></div>
<div style="margin-bottom:8px"><label class="edit-lbl">ЦВЕТ КУЗОВА</label>${colorPickerHTML("body",S.editInfo.body,"setEditColor","edit:body")}</div>
<div style="margin-bottom:8px"><label class="edit-lbl">ЦВЕТ САЛОНА</label>${colorPickerHTML("inter",S.editInfo.inter,"setEditColor","edit:inter")}</div>
<div class="edit-fields" style="margin-bottom:10px">
<div class="edit-field"><label class="edit-lbl">КОМПЛЕКТАЦИЯ (видит клиент)</label>
<input type="text" maxlength="80" class="edit-input" placeholder="Premium, панорама" value="${esc(S.editInfo.trim)}" oninput="S.editInfo.trim=this.value"></div></div>
</div><div><div style="color:var(--t4);font-size:9px;margin-bottom:6px;letter-spacing:.5px">КУРСЫ ПО ФАКТУ ОПЛАТЫ:</div>`;
if(bulkCurs.length){
h+=`<div style="color:var(--t4);font-size:9px;margin-bottom:6px;letter-spacing:.5px">ОБЩИЙ КУРС — СРАЗУ МЕНЯЕТ ВСЕ ПОЗИЦИИ ЭТОЙ ВАЛЮТЫ:</div>`;
bulkCurs.forEach(c=>{h+=`<div class="bulk-rate-row"><div class="bulk-rate-field">
<label class="edit-lbl">${curInfo(c).symbol} ${esc(c)} / ₽ — ВСЕ ПОЗИЦИИ</label>
<input type="text" inputmode="decimal" maxlength="32" class="edit-input" data-bulk-cur="${esc(c)}" placeholder="разные курсы" value="${esc(S.bulkRates[c])}" oninput="bulkInput('${esc(c)}',this.value)"></div></div>`});
}
S.editCarEntries.forEach((e,i)=>{const cm=curInfo(e.currency);
// Категория и валюта доступны любому расходу до сохранения правки.
h+=`<div class="edit-entry-card"><div class="edit-entry-title" style="display:flex;justify-content:space-between;align-items:center">
<span>${e._new?"Новый расход":esc(e.label)}</span>
<span class="entry-act del" style="opacity:.6" onclick="rmEditEntry(${i})">✕</span></div>
<select class="edit-input edit-select" onchange="setEditEntryCat(${i},this.value)">
${CATS.map(c=>`<option value="${c.id}" ${e.category===c.id?"selected":""}>${c.icon} ${c.label}</option>`).join("")}</select>
<div class="profit-curr-row" style="margin:8px 0">
${[...new Set(["RUB",...S.activeCur,e.currency])].map(c=>`<div class="pcb ${e.currency===c?"a-"+curInfo(c).cls:""}"
onclick="setEditEntryCur(${i},'${esc(c)}')">${curInfo(c).symbol} ${esc(c)}</div>`).join("")}</div>
<div class="edit-fields">
<div class="edit-field"><label class="edit-lbl">СУММА ${cm.symbol}</label>
<input type="text" inputmode="decimal" maxlength="32" class="edit-input" aria-label="Сумма · ${esc(e.label)}" placeholder="0" data-money value="${esc(amountText(e.amount))}" oninput="updEditEntry(${i},'amount',readAmount(this,event))"></div>
${e.currency!=="RUB"?`<div class="edit-field"><label class="edit-lbl">КУРС ₽</label>
<input type="text" inputmode="decimal" maxlength="32" class="edit-input" data-rate-cur="${esc(e.currency)}" value="${esc(e.rate)}" oninput="updEditEntry(${i},'rate',this.value)"></div>`:""}
</div></div>`});
h+=`<div class="backup-btn" style="margin-bottom:10px" onclick="addEditEntry()">➕ ДОБАВИТЬ РАСХОД</div></div></div>`;
const editCost=totR(S.editCarEntries.map(e=>({...e,amount:money(e.amount)||0})),null);
const editDiff=editCost-cost;
h+=`<div class="edit-cost-preview"><span class="ecp-lbl">СЕБЕСТОИМОСТЬ</span>
<div style="text-align:right"><div class="ecp-val" id="edit-cost-val">${fmt(editCost)} ₽</div>
<div id="edit-cost-diff" style="font-size:9px;color:${editDiff>0?"var(--neg)":editDiff<0?"var(--pos)":"var(--t4)"}">${editDiff===0?"без изменений":(editDiff>0?"+":"")+fmt(editDiff)+" ₽ к исходной"}</div></div></div>
<div class="d-save-editor" style="display:flex;gap:8px">
<div class="btn-action btn-green" style="flex:1;margin:0;font-size:11px;padding:11px 0" onclick="saveCarEdit('${esc(car.id)}')">Сохранить</div>
<div class="btn-action btn-outline" style="flex:0 0 auto;margin:0;padding:11px 16px;font-size:11px" onclick="cancelCarEdit()">Отмена</div></div></div>`;
}else if(exp){
// ===== ОБЫЧНЫЙ ПРОСМОТР =====
const cr=carRates(car);
h+=`<div class="wh-detail">
<div style="color:var(--t4);font-size:10px;font-weight:600;margin-bottom:8px;letter-spacing:1px">РАЗБИВКА РАСХОДОВ (курс на дату оплаты)</div>`;
car.entries.forEach(e=>{const cm=curInfo(e.currency);const r=entryRate(e,cr);
const rv=entryRub(e,cr);
h+=`<div class="wh-detail-row"><span class="wh-detail-lbl">${esc(e.icon)} ${esc(e.label)}</span>
<span class="wh-detail-val">${esc(fmt(e.amount))} ${cm.symbol}${e.currency!=="RUB"?" × "+(r?fmtRate(r):"⚠ нет курса")+" = "+fmt(rv)+" ₽":""}${e.source?`<br><small>${esc(e.source)}</small>`:""}</span></div>`});
h+=`<div class="wh-detail-row" style="border-top:2px solid var(--br2);padding-top:8px;margin-top:4px">
<span style="color:var(--gold);font-size:12px;font-weight:700">СЕБЕСТОИМОСТЬ</span>
<span style="color:var(--gold);font-size:15px;font-weight:700;font-variant-numeric:tabular-nums">${fmt(cost)} ₽</span></div>`;
if(mk)h+=`<div class="wh-detail-row"><span class="wh-detail-lbl">💱 В валюте по рынку (${fmtRate(mk.usd)} ₽/$)</span>
<span class="wh-detail-val">≈ ${fmt(cost/mk.usd)} $${mk.eur?` · ${fmt(cost/mk.eur)} €`:""}</span></div>`;
if(car.quote)h+=`<div class="wh-detail-row"><span class="wh-detail-lbl">Плановая цена</span><span class="wh-detail-val">${fmt(car.quote.amount)} ${esc(car.quote.currency)}${car.quote.currency==="RUB"?"":" × "+fmtRate(car.quote.rate)} → ${fmt(Number(car.askPrice))} ₽</span></div>`;
if(car.status==="stock"&&parseNum(car.askPrice)>0&&!car.quote)h+=`<div class="wh-detail-row">
<span class="wh-detail-lbl">💰 Цена для клиента</span>
<span class="wh-detail-val">${fmt(parseNum(car.askPrice))} ₽</span></div>`;
if(car.status==="stock"||car.status==="transit")h+=`<div class="wh-detail-row"><span class="wh-detail-lbl">Цена для АВТОПИЛОТА</span>
<span class="wh-detail-val">${car.autopilotPrice==null?"Не задана":car.autopilotPrice?fmt(Number(car.autopilotPrice))+" ₽":"По запросу"}</span></div>`;
const specs=carSpecsStr(car.info);
if(specs||(car.info&&car.info.trim))h+=`<div class="wh-detail-row"><span class="wh-detail-lbl">🔧 Авто</span>
<span class="wh-detail-val">${esc(specs)}${car.info.trim?(specs?" · ":"")+esc(car.info.trim):""}</span></div>`;
if(car.note)h+=`<div class="wh-note">📝 ${esc(car.note)}</div>`;
if(car.status==="sold"){const mg=cost>0?(pr/cost)*100:0,ip=pr>=0;
const sCur=curInfo(car.sellCurrency);
h+=`<div class="wh-detail-row"><span class="wh-detail-lbl">💰 Продажа</span>
<span class="wh-detail-val">${fmt(parseNum(car.sellPrice)||0)} ${sCur.symbol}${car.sellCurrency!=="RUB"?" → "+fmt(sellR)+" ₽":""}</span></div>
${car.sellCurrency!=="RUB"?`<div class="wh-detail-row"><span class="wh-detail-lbl">📈 Курс продажи</span>
<span class="wh-detail-val">${fmtRate(carSellRate(car))} ₽/${sCur.symbol}</span></div>`:""}
<div class="wh-detail-row"><span class="wh-detail-lbl">📊 Прибыль</span>
<span class="wh-detail-val" style="color:${ip?"var(--pos)":"var(--neg)"}">${ip?"+":""}${fmt(pr)} ₽  · наценка ${fmtD(mg,2)}%</span></div>
${car.sellDate?`<div class="wh-detail-row"><span class="wh-detail-lbl">📅 Продана</span>
<span class="wh-detail-val">${dShort(car.sellDate)} · стояла ${daysBetween(car.date,car.sellDate)} дн.</span></div>`:""}`}
const id=esc(car.id);
const action=(fn,label,cls="")=>`<button class="${cls}" onclick="${fn}('${id}')">${label}</button>`;
const primary={stock:["startSell","Продать"],estimate:["estToStock","На склад"],transit:["transitToStock","Принять на склад"],sold:["startEditSale","Изменить продажу"]};
h+=`<div class="car-buttons">
  ${action(...primary[car.status],"solid")}
  ${action("startCarEdit","Изменить")}
  ${action("openClientQuote","Чек клиенту")}
  ${action("carReceipt","Чек себе")}
</div>
<details class="more-actions"><summary>Ещё действия</summary>
  <div class="tools">
  ${!sold?action("cpToCalc","Копия в расчёт"):""}
  ${sold?action("retStock","Вернуть на склад"):""}
  ${car.status==="stock"?action("stockToEstimate","В прикидки")+action("stockToTransit","В пути"):""}
  ${car.status==="estimate"?action("estToTransit","В пути"):""}
  ${action("delCar","Удалить карточку","loss")}
  </div>
</details>`;
if(car.info?.vin)h+=`<div class="wh-detail-row"><span class="wh-detail-lbl">VIN</span><span class="wh-detail-val selectable">${esc(car.info.vin)}</span></div>`;
if(S.carReceipts[car.id]===true)h+=receiptHTML(car.id);
if(car.offers?.length)h+=`<button class="offer-archive" onclick="openClientQuote('${id}','detail',${car.offers.length})">Предложения клиенту · ${car.offers.length}<span>Открыть ›</span></button>`;
const hist=carHistory(car);
h+=`<div class="wh-hist"><div class="wh-hist-head" onclick="event.stopPropagation();togHist()">
<span>🕓 История (${hist.length})</span><span class="coll-arrow" style="transform:rotate(${S.histOpen?180:0}deg)">▾</span></div>`;
if(S.histOpen)h+=`<div class="wh-hist-body">${hist.slice().reverse().map(ev=>{const m=HIST_META[ev.e]||{icon:"•",label:ev.e};
return `<div class="wh-hist-row"><span class="wh-hist-ic">${m.icon}</span>
<div class="wh-hist-info"><div class="wh-hist-lbl">${esc(m.label)}${ev.d?` · <span class="wh-hist-d">${esc(ev.d)}</span>`:""}</div>
<div class="wh-hist-date">${esc(histDate(ev.t))}</div></div></div>`}).join("")}</div>`;
h+=`</div></div>`}

if(selling){h+=`<div id="sale-form" class="wh-sell-form" onclick="event.stopPropagation()">
<div style="color:var(--t3);font-size:11px;font-weight:600;margin-bottom:8px">${S.sellEditMode?"ИЗМЕНИТЬ ПРОДАЖУ":"ОФОРМИТЬ ПРОДАЖУ"}</div>
${!S.sellEditMode&&car.quote?`<p style="font-size:12px;margin:6px 0 12px;color:var(--t3)">План — ${fmt(car.quote.amount)} ${esc(car.quote.currency)} · ${fmt(Number(car.askPrice))} ₽. Укажите фактическую цену ниже.</p>`:""}
<input type="text" inputmode="decimal" maxlength="32" class="wh-sell-input" aria-label="Фактическая цена продажи" placeholder="Цена продажи" data-money value="${esc(amountText(S.sellFormPrice))}" oninput="S.sellFormPrice=readAmount(this,event)">
<div class="profit-curr-row">
${[...new Set(["RUB",...S.activeCur,S.sellFormCurr])].map(c=>`<div class="pcb ${S.sellFormCurr===c?"a-"+curInfo(c).cls:""}"
onclick="setSellFormCur('${esc(car.id)}','${esc(c)}')">${curInfo(c).symbol} ${esc(c)}</div>`).join("")}</div>
${S.sellFormCurr!=="RUB"?`<label class="sell-rate-lbl">КУРС НА ДАТУ ПРОДАЖИ ${curInfo(S.sellFormCurr).symbol}/₽</label>
<input type="text" inputmode="decimal" maxlength="32" class="wh-sell-input" value="${esc(S.sellFormRate)}" oninput="S.sellFormRate=this.value">`:""}
<label class="sell-rate-lbl">ДАТА ПРОДАЖИ (продал вчера — поставь вчера)</label>
<input type="date" class="wh-sell-input" value="${esc(S.sellFormDate)}" min="${carDateInput(car)}" max="${todayStr()}" oninput="S.sellFormDate=this.value">
<div style="display:flex;gap:8px;margin-top:4px">
<div class="btn-action btn-green" style="flex:1;margin:0" onclick="${S.sellEditMode?"saveSaleEdit":"doSell"}('${esc(car.id)}')">${S.sellEditMode?"✅ СОХРАНИТЬ":"✅ ПРОДАТЬ"}</div>
<div class="btn-action btn-outline" style="flex:0 0 auto;margin:0;padding:10px 16px" onclick="cancelSell()">✕</div></div></div>`}

if(S.clientQuote?.id===car.id&&exp)h+=quoteFormHTML(car,S.clientQuote);
h+=`</article>`;
return h}

// Сметы не читают закупочную цену, оплаты или заметки.
// В архиве хранятся введённые для клиента строки и характеристики на дату предложения.
const ESTIMATE_FIELDS=[
  ["car_price","Стоимость автомобиля"],["logistics","Логистика"],
  ["customs","Таможенное оформление"],["util_fee","Утилизационный сбор"],
  ["registration","Оформление ЭПТС / СБКТС"],["other","Прочие расходы"]
];
function emptyEstimateRows(){
  return ESTIMATE_FIELDS.map(([key,label])=>({key,label,amount:"",currency:"RUB",rate:""}))
}
function removeOfferVin(text,vin){
  const token=normVin(vin),s=String(text||"").trim();
  return token.length>=6?s.replace(new RegExp(token,"gi"),"").trim():s
}
function publicVehicle(name,info={}){
  const clean=s=>removeOfferVin(s,info.vin);
  return {name:clean(name).slice(0,200),info:{year:clean(info.year).slice(0,4),
    vol:clean(info.vol).slice(0,10),trim:clean(info.trim).slice(0,80),
    body:normColor(info.body),inter:normColor(info.inter)}}
}
function offerTime(iso){
  return new Date(iso).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",day:"2-digit",
    month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"})+" МСК"
}
function offerMoney(kopecks){return fmt(kopecks/100)+" ₽"}
function offerDiff(kopecks){return (kopecks>0?"+":"")+offerMoney(kopecks)}
function quoteFxText(row){
  return fmt(money(row.amount))+" "+curInfo(row.currency).symbol+" × "+fmtRate(inputRate(row.rate))+" ₽"
}
// Считаем каждую строку в копейках, с округлением половины вверх.
// 1,50 × 89,99 = 134,985 → 134,99. Итог равен сумме видимых строк.
function offerLineKopecks(amount,rate){
  const a=BigInt(Math.round(amount*100));
  const [whole,fraction=""]=String(rate).replace(",",".").split(".");
  const scale=10n**BigInt(fraction.length);
  const c=(a*BigInt(whole+fraction)+scale/2n)/scale;
  return Number(c)
}
function estimateValues(fields,vin){
  const items=[],keys=new Set();let cents=0;
  for(const field of fields){
    const key=safeId(field.key),label=String(field.label||"").trim();
    const custom=key.startsWith("extra-");
    if(!String(field.amount??"").trim()&&!(custom&&label))continue;
    if(!key||keys.has(key)||(!custom&&!ESTIMATE_FIELDS.some(([k])=>k===key)))throw Error("Проверьте строки сметы.");
    keys.add(key);
    if(!label||label.length>70)throw Error("Укажите название дополнительного расхода.");
    if(label!==removeOfferVin(label,vin))throw Error("Уберите VIN из названия расхода.");
    const amount=money(field.amount),currency=field.currency;
    if(!["USD","EUR","RUB"].includes(currency)||!(amount>=0))
      throw Error("Проверьте сумму в строке «"+label+"». Введите число с точностью до двух знаков после запятой.");
    const rate=currency==="RUB"?"1":String(field.rate||"").trim().replace(",",".");
    if(!(inputRate(rate)>0))throw Error("Укажите курс "+currency+" в строке «"+label+"».");
    const rub=offerLineKopecks(amount,rate);
    if(amount>0&&rub===0)throw Error("После пересчёта сумма меньше копейки. Проверьте курс.");
    cents+=rub;
    if(!Number.isSafeInteger(cents)||cents>1e14)throw Error("Слишком большая сумма. Проверьте цену и курс.");
    items.push({key,label,amount:String(amount),currency,rate,rub})
  }
  if(!cents)throw Error("Заполните хотя бы одну сумму. Пустые строки в смету не попадут.");
  return {items,cents}
}
function normalizeOffers(raw){
  if(raw==null)return [];
  if(!Array.isArray(raw))return null;
  try{
    return raw.map((o,i)=>{
      if(!o||o.n!==i+1||!Number.isFinite(Date.parse(o.at))||!Array.isArray(o.items)||
        !Number.isSafeInteger(o.cents)||o.cents<=0||o.cents>1e14||!o.info||typeof o.name!=="string")throw Error("record");
      const vehicle=publicVehicle(o.name,o.info);
      const {items,cents}=o.items.length?estimateValues(o.items,""):{items:[],cents:o.cents};
      if(cents!==o.cents||items.length!==o.items.length||items.some((item,j)=>item.rub!==o.items[j].rub))throw Error("sum");
      return {n:o.n,at:new Date(o.at).toISOString(),...vehicle,sold:o.sold===true,
        fx:o.fx===true,items,cents}
    })
  }catch(_){return null}
}
function buildOffer(car,q){
  const sold=q.mode==="short"&&car.status==="sold";
  let values;
  if(q.mode==="detail")values=estimateValues(q.rows,car.info?.vin);
  else{
    const price=sold?roundPrice(carSellRub(car)):money(q.price);
    if(!(price>0&&price<=1e12))throw Error(q.price?MONEY_HINT:"Укажите цену или рассчитайте её по наценке.");
    values={items:[],cents:Math.round(price*100)}
  }
  const last=car.offers?.at(-1);
  const fx=!!q.fx&&values.items.some(r=>r.currency!=="RUB");
  const content={...publicVehicle(car.name,car.info),sold,fx,...values};
  if(last){
    const {at,n,...before}=last;
    if(JSON.stringify(before)===JSON.stringify(content))return last
  }
  return {n:(last?.n||0)+1,at:q.at,...content}
}
function offerRowsForCopy(offer){
  const rows=emptyEstimateRows();
  for(const row of offer.items){
    const target=rows.find(x=>x.key===row.key);
    if(target)Object.assign(target,row);else rows.push({...row})
  }
  return rows
}
function offerChanges(prev,next){
  if(!prev.items.length||!next.items.length)return [];
  const left=new Map(prev.items.map(r=>[r.key,r])),right=new Map(next.items.map(r=>[r.key,r]));
  const changes=[];
  for(const key of new Set([...left.keys(),...right.keys()])){
    const a=left.get(key),b=right.get(key);
    const fxA=prev.fx&&a&&a.currency!=="RUB"?quoteFxText(a):"";
    const fxB=next.fx&&b&&b.currency!=="RUB"?quoteFxText(b):"";
    if(a?.rub===b?.rub&&a?.label===b?.label&&fxA===fxB)continue;
    const label=a&&b&&a.label!==b.label?a.label+" → "+b.label:(a||b).label;
    changes.push({label,before:a?.rub,after:b?.rub,diff:(b?.rub||0)-(a?.rub||0),fxA,fxB})
  }
  return changes
}
function offerRange(a,b){
  return (a==null?"—":offerMoney(a))+" → "+(b==null?"—":offerMoney(b))
}
function drawOfferPNG(offer){
  const detail=offer.items.length>0;
  return receiptCanvas(({block,vehicle,rule,gap,bronze,muted,total,pair,ink})=>{
    const title=detail?"СМЕТА":offer.sold?"СТОИМОСТЬ АВТОМОБИЛЯ":"ПРЕДЛОЖЕНИЕ";
    block(title+"  № "+offer.n,13,true,bronze);gap(14);vehicle(offer.name,offer.info);gap(10);rule();
    for(const row of offer.items){
      pair(row.label,offerMoney(row.rub),16,ink);
      if(offer.fx&&row.currency!=="RUB"){block(quoteFxText(row),13,false,muted);gap(6)}
    }
    if(detail)rule();
    block(detail?"Итого по смете":offer.sold?"Цена продажи":"Цена для вас",15,false,muted);
    gap(2);total(offerMoney(offer.cents));gap(4)
  },offerTime(offer.at))
}
function drawOfferComparison(prev,next){
  return receiptCanvas(({block,rule,gap,bronze,muted,total,pair})=>{
    block("ИЗМЕНЕНИЕ СТОИМОСТИ",13,true,bronze);gap(12);
    block(next.name,22,true);gap(8);
    pair("№ "+prev.n+" · "+offerTime(prev.at),offerMoney(prev.cents),16);
    pair("№ "+next.n+" · "+offerTime(next.at),offerMoney(next.cents),16);
    rule();
    const changes=offerChanges(prev,next);
    for(const row of changes){
      pair(row.label,offerDiff(row.diff),16);
      block(offerRange(row.before,row.after),14,false,muted);
      if(row.fxA&&row.fxB&&row.fxA!==row.fxB)block(row.fxA+" → "+row.fxB,13,false,muted);
      gap(8)
    }
    if(changes.length)rule();
    block("Изменение общей стоимости",14,false,muted);
    total(offerDiff(next.cents-prev.cents));gap(6);
    pair("Новая цена",offerMoney(next.cents),19)
  },offerTime(next.at))
}

// Редактор клиентской сметы. Внутренние суммы не подставляем.
function openClientQuote(id,mode="detail",archive=0){
  const car=S.warehouse.find(c=>c.id===id);if(!car)return;
  S.sellingCarId=null;S.sellEditMode=false;S.editingCarId=null;S.expandedCar=id;
  S.carReceipts={};S.clientQuote={id,version:car.updatedAt,pct:"",add:"",mode,archive,base:0,
    at:new Date().toISOString(),rows:emptyEstimateRows(),fx:false,dirty:false,
    price:car.status==="sold"?String(roundPrice(carSellRub(car))):car.askPrice||"",save:false};
  render();jumpTo("quote-form")
}
function closeClientQuote(){
  const q=S.clientQuote;
  const close=()=>{S.clientQuote=null;render()};
  if(q?.dirty)showConfirm("Закрыть несохранённую смету и убрать введённые суммы?",close);
  else close()
}
function quoteCar(q){return q&&S.warehouse.find(c=>c.id===q.id)}
function quoteMode(mode){
  const q=S.clientQuote;if(!q)return;
  q.mode=mode;q.archive=0;render()
}
function chooseQuoteVersion(n){
  const q=S.clientQuote;if(!q)return;
  q.archive=Number(n);q.compare=0;render()
}
function copyClientOffer(n){
  const q=S.clientQuote,car=quoteCar(q),offer=car?.offers?.[n-1];
  if(!offer||q.version!==car.updatedAt)return;
  const copy=()=>{
    if(q!==S.clientQuote||car.updatedAt!==q.version)return;
    q.rows=offerRowsForCopy(offer);q.mode="detail";q.archive=0;q.base=offer.n;q.fx=offer.fx;
    q.at=new Date().toISOString();q.dirty=false;render();jumpTo("quote-form")
  };
  if(q.dirty)showConfirm("Заменить введённые строки суммами из сметы № "+n+"?",copy);
  else copy()
}
function updateOfferRow(index,field,value){
  const q=S.clientQuote,row=q?.rows[index];
  if(!row||q.archive)return;
  q.dirty=true;
  if(field==="currency"){
    if(!["USD","EUR","RUB"].includes(value))return;
    row.currency=value;row.rate="";render();return
  }
  if(["label","rate","amount"].includes(field))row[field]=value;
  rClientQuotePv()
}
function addOfferRow(){
  const q=S.clientQuote;if(!q||q.archive)return;
  q.rows.push({key:"extra-"+uid(),label:"",amount:"",currency:"RUB",rate:""});
  render();document.getElementById("offer-label-"+(q.rows.length-1))?.focus?.()
}
function removeOfferRow(index){
  const q=S.clientQuote;if(!q||!q.rows[index]?.key.startsWith("extra-"))return;
  q.rows.splice(index,1);q.dirty=true;render()
}
function quoteRowHTML(row,i){
  const custom=row.key.startsWith("extra-"),fx=row.currency!=="RUB";
  return `<div class="offer-line">
    ${custom?`<div class="offer-label"><input aria-label="Название расхода" type="text" maxlength="70" id="offer-label-${i}" value="${esc(row.label)}" placeholder="Название расхода" oninput="updateOfferRow(${i},'label',this.value)">
      <button onclick="removeOfferRow(${i})" aria-label="Удалить дополнительную строку">×</button></div>`:
    `<label for="offer-amount-${i}">${esc(row.label)}</label>`}
    <div class="offer-money">
      <input id="offer-amount-${i}" aria-label="Сумма · ${esc(row.label||"Новый расход")}" type="text" inputmode="decimal" maxlength="32" placeholder="Сумма" data-money value="${esc(amountText(row.amount))}" oninput="updateOfferRow(${i},'amount',readAmount(this,event))">
      <select aria-label="Валюта · ${esc(row.label||"Новый расход")}" onchange="updateOfferRow(${i},'currency',this.value)">
        ${["RUB","USD","EUR"].map(c=>`<option value="${c}" ${c===row.currency?"selected":""}>${c}</option>`).join("")}
      </select>
    </div>
    ${fx?`<div class="offer-rate"><label for="offer-rate-${i}">₽ за 1 ${row.currency}</label>
      <input id="offer-rate-${i}" aria-label="Курс ${row.currency}" inputmode="decimal" maxlength="24" type="text" placeholder="Ваш курс" value="${esc(row.rate)}" oninput="updateOfferRow(${i},'rate',this.value)">
      <span id="offer-rub-${i}">${convertedLabel(row)}</span></div>`:""}
  </div>`
}
function convertedLabel(row){
  const value=money(row.amount),rate=String(row.rate||"").trim().replace(",",".");
  if(!(value>=0)||!(inputRate(rate)>0))return "";
  const result=offerLineKopecks(value,rate);
  return result<=1e14?offerMoney(result):"Проверьте сумму"
}
function offerFormHTML(q){
  return `<p class="quote-preview">Введите свои цены для клиента. Пустые строки не попадут в документ. Склад и себестоимость не изменятся.</p>
    ${q.base?`<p class="offer-origin">На основе сметы № ${q.base}. Исходная версия сохранится.</p>`:""}
    <div class="offer-fields">${q.rows.map(quoteRowHTML).join("")}</div>
    <button class="extra-offer" onclick="addOfferRow()">+ Добавить расход</button>
    ${q.rows.some(r=>r.currency!=="RUB")?`<label class="remember-price">
      <input type="checkbox" ${q.fx?"checked":""} onchange="S.clientQuote.fx=this.checked;S.clientQuote.dirty=true;rClientQuotePv()"> Показать клиенту валюту и курс</label>`:""}`
}
function offerDeltaHTML(prev,offer){
  if(!prev||prev.n>=offer.n)return "";
  const changes=offerChanges(prev,offer);
  return `<section class="offer-changes">
    <h4>По сравнению с № ${prev.n}</h4>
    ${changes.map(v=>`<div><span>${esc(v.label)}<small>${offerRange(v.before,v.after)}</small></span><b>${offerDiff(v.diff)}</b></div>`).join("")}
    <div><span>Изменение итога<small>${offerRange(prev.cents,offer.cents)}</small></span><b>${offerDiff(offer.cents-prev.cents)}</b></div>
    <small>Пояснение для вас. В смете клиент увидит только новые суммы.</small>
    </section>`
}
function quotePreview(car,q){
  q.preview=null;
  if(!car||car.id!==q.id||car.updatedAt!==q.version)return "Карточка изменилась. Откройте предложение заново.";
  let offer;
  try{offer=q.archive?car.offers?.[q.archive-1]:buildOffer(car,q)}
  catch(e){return `<p class="offer-message">${esc(e.message)}</p>`}
  if(!offer)return "Смета недоступна. Откройте карточку заново.";
  try{
    const du=drawOfferPNG(offer),price=offer.cents/100;
    const prev=!q.archive&&q.mode==="detail"?car.offers?.[q.base-1]:null;
    q.preview={price,du,offer};
    return `<div class="offer-total"><span>Итого клиенту</span><strong>${offerMoney(offer.cents)}</strong></div>
      ${offerDeltaHTML(prev,offer)}
      <p class="quote-preview">Клиент увидит это изображение</p>
      <img src="${du}" alt="Предложение № ${offer.n} на ${offerMoney(offer.cents)}">`
  }catch(_){return receiptFailure}
}
function rClientQuotePv(){
  const el=document.getElementById("cq-pv"),q=S.clientQuote;
  if(!el||!q)return;
  if(!q.archive)q.at=new Date().toISOString();
  if(!q.archive&&q.mode==="detail")q.rows.forEach((row,i)=>{
    const converted=document.getElementById("offer-rub-"+i);if(converted)converted.textContent=convertedLabel(row)
  });
  el.innerHTML=quotePreview(quoteCar(q),q);
  for(const button of document.querySelectorAll(".offer-send button"))button.disabled=!q.preview
}
function changeQuoteField(field,value){
  const q=S.clientQuote;if(!q)return;
  q[field]=value;
  if(field==="price"){
    q.pct=q.add="";
    for(const key of ["pct","add"]){const el=document.getElementById("cq-"+key);if(el)el.value=""}
  }else{
    q.price="";const el=document.getElementById("cq-price");if(el)el.value=""
  }
  rClientQuotePv()
}
function calcClientQuote(id){
  const car=S.warehouse.find(c=>c.id===id),q=S.clientQuote;
  if(!car||car.status==="sold"||q?.id!==id||!validSurcharge(q))return;
  const pct=lbNum(q.pct),add=money(q.add);
  if(!Number.isFinite(pct)&&!(add>0)){alert("Введите процент или сумму наценки.");return}
  q.price=String(roundPrice(carCost(car)*(1+(pct||0)/100)+(add||0)));render()
}
function sendClientQuote(id,dl){
  const q=S.clientQuote,car=quoteCar(q);
  if(!car||q.id!==id||screenLocked())return;
  if(car.updatedAt!==q.version){alert("Карточка изменилась. Откройте предложение заново.");return}
  if(!q.preview){alert("Проверьте суммы и предпросмотр.");return}
  const {offer,du,price}=q.preview;
  const archive=car.offers||[];
  let check;
  try{check=q.archive?archive[q.archive-1]:buildOffer(car,q)}catch(_){}
  if(!check||JSON.stringify(check)!==JSON.stringify(offer)){
    alert("Данные изменились. Проверьте предложение ещё раз.");render();return
  }
  const change=!q.archive&&q.mode==="short"&&!offer.sold&&q.save&&money(car.askPrice)!==price;
  const append=!q.archive&&offer.n>archive.length;
  if(append||change){
    const previous={askPrice:car.askPrice,quote:car.quote,updatedAt:car.updatedAt,
      history:[...(car.history||[])],offers:archive};
    if(change){car.askPrice=String(price);car.quote=null}
    if(append){
      car.offers=[...archive,offer];
      addHist(car,"quoted","№ "+offer.n+" · "+offerMoney(offer.cents))
    }
    touch(car);
    if(!saveWH()){Object.assign(car,previous);return}
    cloudUpsert(car)
  }
  // Версия фиксирует документ. Доставку мессенджеру не приписываем.
  const name="Клиенту_"+(offer.items.length?"Смета":offer.sold?"Продажа":"Предложение")+"_"+offer.n;
  if(dl==="save"){
    q.archive=offer.n;q.version=car.updatedAt;q.dirty=false;q.save=false;q.compare=0;
    render();showToast(append?"Сохранено в карточке · № "+offer.n:"Эта версия уже сохранена");jumpTo("quote-form");
    return
  }
  S.clientQuote=null;
  if(dl)downloadPNG(du,name);else shareReceipt(du,name);
  render()
}
function compareQuote(n){
  const q=S.clientQuote;if(!q||!q.archive)return;
  q.compare=Number(n);render();if(q.compare)jumpTo("comparison-preview")
}
function comparisonHTML(car,q){
  if(q.archive<2||car.updatedAt!==q.version)return "";
  const current=car.offers[q.archive-1],prev=q.compare?car.offers[q.compare-1]:null;
  let html=`<label class="quote-select">Сравнить с другой версией
    <select onchange="compareQuote(this.value)"><option value="">Выбрать версию</option>
    ${car.offers.slice(0,q.archive-1).reverse().map(v=>versionOption(v,q.compare)).join("")}</select></label>`;
  if(!prev||prev.n>=current.n)return html;
  try{
    const du=drawOfferComparison(prev,current);
    html+=`<div id="comparison-preview"><p class="quote-preview">Отдельное изображение с обеими ценами. Проверьте, что сметы для одного клиента.</p>
      <img alt="Сравнение двух предложений" src="${du}">
      <button onclick="downloadComparison()">Скачать сравнение</button></div>`
  }catch(_){html+=`<p>${receiptFailure}</p>`}
  return html
}
function downloadComparison(){
  const q=S.clientQuote,car=quoteCar(q);
  if(screenLocked()||!car||car.updatedAt!==q.version||!q.compare||q.compare>=q.archive)return;
  try{
    downloadPNG(drawOfferComparison(car.offers[q.compare-1],car.offers[q.archive-1]),
      "Сравнение_"+q.compare+"_"+q.archive)
  }catch(_){alert(receiptFailure)}
}
function versionOption(offer,n){
  return `<option value="${offer.n}" ${n===offer.n?"selected":""}>№ ${offer.n} · ${offerTime(offer.at)} · ${offerMoney(offer.cents)}${offer.items.length?"":" · кратко"}</option>`
}
function quoteFormHTML(car,q){
  const id=esc(car.id),sold=car.status==="sold",archive=car.offers||[];
  const saved=archive[q.archive-1],detail=q.mode==="detail";
  const recent=archive.slice().reverse().find(o=>o.items.length);
  const title=saved?"Сохранено · № "+saved.n:"Чек клиенту";
  let html=`<section id="quote-form" class="wh-sell-form">
    <div class="bill-head"><h3>${title}</h3><button onclick="closeClientQuote()">Закрыть</button></div>
    ${archive.length?`<label class="quote-select">Версии предложения
      <select onchange="chooseQuoteVersion(this.value)"><option value="0">Текущий расчёт</option>
      ${archive.slice().reverse().map(v=>versionOption(v,q.archive)).join("")}</select></label>`:""}`;
  if(!saved){
    html+=`<div class="offer-modes">
      <button aria-pressed="${detail}" onclick="quoteMode('detail')">Смета по статьям</button>
      <button aria-pressed="${!detail}" onclick="quoteMode('short')">Только цена</button>
      </div>`;
    if(detail){
      if(recent&&!q.base)html+=`<button class="extra-offer" onclick="copyClientOffer(${recent.n})">Заполнить из сметы № ${recent.n}</button>`;
      html+=offerFormHTML(q)
    }else html+=`    ${sold?"":`<label class="sell-rate-lbl" for="cq-price">Цена клиенту, ₽</label>
    <input id="cq-price" type="text" inputmode="decimal" maxlength="32" class="wh-sell-input" placeholder="Укажите цену" data-money value="${esc(amountText(q.price))}" oninput="changeQuoteField('price',readAmount(this,event))">
    <details class="more-actions" ${q.pct||q.add?"open":""}><summary>Рассчитать по наценке</summary>
      <div class="bulk-rate-row">
        <label class="bulk-rate-field">Наценка, %<input id="cq-pct" type="text" inputmode="decimal" maxlength="8" class="edit-input" placeholder="15" value="${esc(q.pct)}" oninput="changeQuoteField('pct',this.value)"></label>
        <label class="bulk-rate-field">Добавить, ₽<input id="cq-add" type="text" inputmode="decimal" maxlength="32" class="edit-input" placeholder="0" data-money value="${esc(amountText(q.add))}" oninput="changeQuoteField('add',readAmount(this,event))"></label>
        <button onclick="calcClientQuote('${id}')">Рассчитать</button>
      </div>
    </details>
    <label class="remember-price"><input type="checkbox" ${q.save?"checked":""} onchange="S.clientQuote.save=this.checked"> Запомнить цену в карточке</label>`}
`
  }else if(saved.items.length)html+=`<button class="extra-offer" onclick="copyClientOffer(${saved.n})">Изменить сумму в новой версии</button>`;
  const preview=quotePreview(car,q),disabled=q.preview?"":"disabled";
  html+=`<div id="cq-pv" aria-live="polite">${preview}</div>
    <div class="tools offer-send">
      ${!saved?`<button class="solid" onclick="sendClientQuote('${id}','save')" ${disabled}>Сохранить</button>`:""}
      <button class="share-file" onclick="sendClientQuote('${id}',false)" ${disabled}>Поделиться</button>
      <button onclick="sendClientQuote('${id}',true)" ${disabled}>Скачать PNG</button></div>
    ${saved?comparisonHTML(car,q):`<p class="quote-preview">При скачивании и передаче копия тоже сохранится в карточке.</p>`}
    </section>`;
  return html
}

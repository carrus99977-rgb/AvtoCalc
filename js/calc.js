// ===== CALC =====
function pasteMoney(){
  const dialog=document.getElementById("amount-dialog");
  dialog.querySelector("form").reset();
  dialog.querySelector("p").textContent="";
  dialog.showModal();
  dialog.querySelector("input").focus()
}
function acceptAmount(form){
  const value=money(form.querySelector("input").value);
  if(!(value>0)){form.querySelector("p").textContent=MONEY_HINT;return}
  document.getElementById("amount-dialog").close();
  S.display=String(value);rDisp()
}
function displayAmount(){
const [whole,fraction]=S.display.split(".");
return fmt(Number(whole))+(fraction==null?"":","+fraction)}
function digit(d){
vibrate(8);
if(d==="."&&S.display.includes("."))return;
const s=S.display==="0"&&d!=="."?String(d):S.display+d;
if(!/^\d{1,13}(?:\.\d{0,2})?$/.test(s)||Number(s)>1e12){showToast(MONEY_HINT);return}
S.display=s;rDisp()}
function clr(){vibrate(8);S.display="0";rDisp()}
function bsp(){vibrate(8);S.display=S.display.length<=1?"0":S.display.slice(0,-1);rDisp()}
function tri(n){if(S.display!=="0")digit(n)}
function curClick(cid){vibrate(14);const a=money(S.display);if(!(a>0)){alert(MONEY_HINT);return}
if(cid!=="RUB"&&!(inputRate(S.rates[cid])>0)){alert("Введите курс "+cid+"/₽ — он зафиксируется за позицией");return}
const cat=CATS[S.curCat];
// фиксируем курс на момент добавления позиции (каноничный, с точкой)
const rate=cid==="RUB"?"":numStr(S.rates[cid]);
S.entries.push({category:cat.id,label:cat.label,icon:cat.icon,amount:a,currency:cid,rate,source:rateSource(cid)});
S.display="0";if(S.curCat<CATS.length-1)S.curCat++;
S.showReceipt=false;saveDraft();render()}
function delEntry(i){const removed=S.entries[i];S.entries.splice(i,1);
S.showReceipt=false;S.editingEntry=null;saveDraft();render();
showToast("Позиция удалена","Отменить",()=>{
S.entries.splice(Math.min(i,S.entries.length),0,removed);S.editingEntry=null;saveDraft();render()})}
function startEdit(i){const e=S.entries[i];S.editingEntry=i;S.editValue=String(e.amount);S.editCurr=e.currency;
S.editRate=e.rate||(e.currency==="RUB"?"":S.rates[e.currency]||"");render()}
function cancelEdit(){S.editingEntry=null;render()}
function saveEdit(i){const v=money(S.editValue)||0;if(v<=0){alert(MONEY_HINT);return}
// не-RUB без курса не сохраняем — иначе позиция молча станет 0 ₽ (как и при добавлении через curClick)
if(S.editCurr!=="RUB"&&!(inputRate(S.editRate)>0)){alert("Введите курс "+S.editCurr+"/₽ — иначе позиция будет 0 ₽");return}
if(S.entries[i].currency!==S.editCurr||numStr(S.entries[i].rate)!==numStr(S.editRate))S.entries[i].source=S.editCurr==="RUB"?"":"Вручную";
S.entries[i].amount=v;S.entries[i].currency=S.editCurr;
S.entries[i].rate=S.editCurr==="RUB"?"":numStr(S.editRate||"");
S.editingEntry=null;S.showReceipt=false;saveDraft();render()}
function printR(){const error=calcReceiptError();if(error){alert(error);return}S.showReceipt=true;render();
setTimeout(()=>document.getElementById("receipt-section")?.scrollIntoView({behavior:"smooth"}),100)}
function rDisp(){saveDraft();if(S.showReceipt)rReceipt();const el=document.getElementById("calc-display");if(!el)return render();
const l=S.display.length;el.style.fontSize=(l>12?24:l>8?30:36)+"px";el.textContent=displayAmount()}
function rProfit(){const t=totR(S.entries,S.rates);
const mobile=document.getElementById("mobile-summary");if(mobile)mobile.innerHTML=compactResult(pCalc(t));
const el=document.getElementById("pr-results");if(el)el.innerHTML=prHTML(pCalc(t))}
// живое обновление открытого HTML-чека (меняешь цену/наценку — чек пересчитывается сразу)
function rReceipt(){const el=document.getElementById("receipt-section");
if(el&&S.showReceipt&&S.entries.length)el.outerHTML=receiptHTML()}
// Эффективная цена продажи: введённая вручную главнее; если поле пусто, но задана целевая
// наценка % — расчётная цена от себестоимости (byMarkup). Ввёл % — прибыль и чек
// пересчитываются СРАЗУ, без кнопки «→ В ПРОДАЖУ»; убрал % — вернулись к «—».
// Кнопка «→ В ПРОДАЖУ» по-прежнему фиксирует расчётную цену в поле (для сохранения в продажу).
function pCalc(cost){
const manual=!!String(S.sellPrice??"").trim(),rawSell=money(S.sellPrice)||0;
const invalid=manual&&!(rawSell>0);
// цена введена в валюте, но курса этой валюты нет → toR даст 0 и цена молча потеряется. Флажок для UI.
const noRate=rawSell>0&&S.sellCurrency!=="RUB"&&!(inputRate(S.rates[S.sellCurrency])>0);
let sell=noRate?0:toR(rawSell,S.sellCurrency,S.rates),byMarkup=false;
if(!manual){const p=tgtPct();if(p!=null&&cost>0){sell=cost*(1+p/100);byMarkup=true}}
const pr=sell-cost;
return{cost,sell,profit:pr,markup:cost>0?(pr/cost)*100:0,margin:sell>0?(pr/sell)*100:0,byMarkup,noRate,invalid}}

// ===== ОБРАТНЫЙ КАЛЬКУЛЯТОР: цена продажи под целевую наценку =====
function tgtPct(){const p=parseNum(S.targetMarkup);return isFinite(p)&&p>-100?p:null}
function targetPrice(cost){const p=tgtPct();
return(p==null||!(cost>0))?null:cost*(1+p/100)}
function targetHTML(cost){
if(tgtPct()==null)return `<span style="color:var(--t5)">введи %</span>`;
if(!(cost>0))return `<span style="color:var(--t5)">нет себестоимости</span>`;
const v=targetPrice(cost);
let s=fmt(v)+" ₽";
if(S.sellCurrency!=="RUB"){const r=inputRate(S.rates[S.sellCurrency]);
if(r>0)s+=` ≈ ${fmt(v/r)} ${curInfo(S.sellCurrency).symbol}`}
return s}
function rTarget(){const el=document.getElementById("tgt-out");
if(el)el.innerHTML=targetHTML(totR(S.entries,S.rates))}
function applyTarget(){
if(tgtPct()==null){alert("Введите целевую наценку в %");return}
const cost=totR(S.entries,S.rates);
if(!(cost>0)){alert("Себестоимость 0 ₽ — проверьте курсы позиций");return}
const v=targetPrice(cost);
let price=v;
if(S.sellCurrency!=="RUB"){const r=inputRate(S.rates[S.sellCurrency]);
if(!(r>0)){alert("Нет курса "+S.sellCurrency+" — введите курс или выберите ₽");return}
price=v/r}
S.sellPrice=String(roundPrice(price));saveDraft();render()}

// Очистить значения курсов активных валют и дату ЦБ (позиции не трогаем — у них курс зафиксирован)
// Курс в «Текущих курсах» поменяли, а уже добавленные позиции держат свой зафиксированный курс —
// раньше итог молча не менялся («меняю курс, а он не меняется»). Теперь спрашиваем один раз.
let _recalcSkip="";
function offerRecalc(){
if(S.confirmAction||!S.entries.length)return;
const sym={USD:"$",EUR:"€"};const ch=[];
Object.keys(S.rates).forEach(c=>{const nr=numStr(S.rates[c]);if(!(inputRate(S.rates[c])>0))return;
const olds=[];S.entries.forEach(e=>{if(e.currency===c&&e.rate&&numStr(e.rate)!==nr&&!olds.includes(numStr(e.rate)))olds.push(numStr(e.rate))});
if(olds.length)ch.push({c,nr,olds})});
if(!ch.length)return;
const sig=ch.map(x=>x.c+":"+x.olds.join(",")+">"+x.nr).join("|");
if(sig===_recalcSkip)return; // на этот же курс уже ответили «оставить» — не переспрашиваем
const txt=ch.map(x=>(sym[x.c]||x.c)+" "+x.olds.map(o=>fmtRate(Number(o))).join(" / ")+" → "+fmtRate(Number(x.nr))).join(", ");
showConfirm("Курс изменился: "+txt+". Пересчитать уже добавленные позиции по новому курсу? «Оставить» — позиции останутся по прежнему курсу, новый будет только у следующих.",
()=>{ch.forEach(x=>{S.entries.forEach(e=>{if(e.currency===x.c){e.rate=x.nr;e.source=rateSource(x.c)}})});
_recalcSkip="";S.showReceipt=false;saveDraft();render()},
()=>{_recalcSkip=sig},{yes:"ПЕРЕСЧИТАТЬ",no:"ОСТАВИТЬ",yesClass:"btn-green"})}
function clearRates(){rateRevision++;S.cbrBusy=false;S.rateSources={};S.activeCur.forEach(c=>S.rates[c]="");
S.cbrDate="";S.cbrInfo="";saveDraft();render()}

// выбор цвета кузова/салона в калькуляторе (свотч или палитра); "" — сброс. После выбора пикер сворачиваем.
function setCalcColor(field,hex){S.carInfo[field]=normColor(hex);S.colorOpen=null;saveDraft();render()}

// Полная очистка расчёта одной кнопкой: прикидка «на посмотреть» не идёт на склад,
// и без этого её приходилось вычищать вручную по позиции. Курсы НЕ трогаем (они про
// текущий день, не про машину; для них свой ✕). С подтверждением и отменой, как delCar.
function clearCalc(){
const snap={carName:S.carName,entries:S.entries,display:S.display,curCat:S.curCat,
sellPrice:S.sellPrice,targetMarkup:S.targetMarkup,sellCurrency:S.sellCurrency,carInfo:{...S.carInfo}};
showConfirm("Очистить расчёт? Название, данные авто, позиции и цена продажи будут стёрты (курсы останутся).",()=>{
rateRevision++;S.cbrBusy=false;S.carName="";S.entries=[];S.display="0";S.curCat=0;
S.sellPrice="";S.targetMarkup="";S.sellCurrency="RUB";S.carInfo=normCarInfo(null);
S.showReceipt=false;S.editingEntry=null;
saveDraft();render();
showToast("Расчёт очищен","Отменить",()=>{
S.carName=snap.carName;S.entries=snap.entries;S.display=snap.display;S.curCat=snap.curCat;
S.sellPrice=snap.sellPrice;S.targetMarkup=snap.targetMarkup;S.sellCurrency=snap.sellCurrency;
S.carInfo=snap.carInfo;
saveDraft();render()})})}

// Включение/выключение валюты в настройках

function chooseSaleCurrency(c){
if(c===S.sellCurrency)return;
const apply=()=>{S.sellCurrency=c;saveDraft();render()};
if(!String(S.sellPrice).trim())return apply();
showConfirm("Оставить число "+amountText(S.sellPrice)+" и заменить "+S.sellCurrency+" на "+c+" без пересчёта?",apply,null,{yes:"СМЕНИТЬ ВАЛЮТУ",yesClass:"btn-green"})}
function togCur(c){const i=S.activeCur.indexOf(c);
if(i>=0){if(S.sellCurrency===c&&String(S.sellPrice).trim()){alert("Цена продажи указана в "+c+". Сначала измените или очистите цену.");return}
if(S.activeCur.length<=1){alert("Оставьте хотя бы одну валюту");return}
S.activeCur.splice(i,1);if(S.sellCurrency===c)S.sellCurrency="RUB"}
else{S.activeCur.push(c);S.activeCur=DEFAULT_ACTIVE.filter(k=>S.activeCur.includes(k))}
saveDraft();render()}

function signedMoney(value){return (value>0?"+":"")+fmt(value)+" ₽"}
function jumpTo(id){
  document.getElementById(id)?.scrollIntoView({behavior:"smooth",block:"start"})
}
function compactResult(pd){
  return `<span>Себестоимость <b>${fmt(pd.cost)} ₽</b></span>
    <span>Прибыль <b class="${pd.sell>0?pd.profit>=0?"gain":"loss":""}">${pd.sell>0&&pd.cost>0?signedMoney(pd.profit):"—"}</b></span>`
}
function prHTML(pd){
  const has=pd.sell>0&&pd.cost>0,profit=has?signedMoney(pd.profit):"—";
  const mk=pd.cost>0?marketRates():null;
  const message=pd.invalid?MONEY_HINT:pd.noRate?"Укажите курс "+S.sellCurrency+" для расчёта цены.":"";
  return `<section class="summary-metrics">
    <div class="summary-total"><span>Себестоимость</span><strong>${fmt(pd.cost)} ₽</strong></div>
    ${mk?`<div class="reference">По рыночному курсу ≈ $${fmt(pd.cost/mk.usd)}${mk.eur?"  ·  €"+fmt(pd.cost/mk.eur):""}</div>`:""}
    ${message?`<p class="price-alert" role="alert">${esc(message)}</p>`:""}
    <div class="summary-pair"><span>${pd.byMarkup?"Цена по наценке":"Цена продажи"}</span><b>${pd.sell>0?fmt(pd.sell)+" ₽":"—"}</b></div>
    <div class="summary-total summary-profit"><span>Плановая прибыль</span><strong class="${!has?"":pd.profit>=0?"gain":"loss"}">${profit}</strong></div>
    <div class="summary-ratios">
      <span>Маржа <b>${has?fmtD(pd.margin,2)+"%":"—"}</b></span>
      <span>Наценка <b>${has?fmtD(pd.markup,2)+"%":"—"}</b></span>
    </div>
  </section>`
}
function headerHTML(){
  return `<header class="mast">
    <a class="wordmark" href="#app" aria-label="AvtoCalc">
      <svg class="logo" width="36" height="36" viewBox="0 0 40 40" fill="currentColor" aria-hidden="true"><path d="M1 33 17 5h6L7 33zm10 0 4-7h11l-6-10 4-7 15 24h-8l-1-2H19l-1 2z"/></svg>
      Avto<span>Calc</span></a>
    <nav><button onclick="jumpTo('inventory')">Склад</button>
    <button onclick="jumpTo('sold-section')">Проданные</button>
    <button onclick="jumpTo('stats-section')">Итоги</button></nav>
    <button class="prefs" aria-label="Настройки и резервные копии" title="Настройки" onclick="togglePreferences()">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3 7h6m4 0h8M3 17h10m4 0h4"/><circle cx="11" cy="7" r="2"/><circle cx="15" cy="17" r="2"/></svg></button>
  </header>${typeof Showroom!=="undefined"?Showroom.mobile():""}`
}
function ratePanel(){
  const sources=[["market","Рынок","fetchMarket"],["cbr","ЦБ РФ","fetchCbr"],["usdt","USDT","fetchUsdt"]];
  return `<section class="rate-panel" aria-label="Курсы валют">
    <div class="rate-presets">
      ${sources.map(([key,label,fn])=>`<button type="button" onclick="${fn}()" class="rate-preset">
      <b>${label}</b><small id="hint-${key}">${sourceHint(key)}</small></button>`).join("")}
      <button class="rate-more" aria-label="Курс на дату и валюты" aria-expanded="${!!S.showSettings}" onclick="S.showSettings=!S.showSettings;render()">
      <svg width="18" height="18" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v5m10-5v5M3 11h18"/></svg>
      <small>Дата</small></button>
    </div>
    ${S.showSettings?`<div class="rate-options">
      <label>Дата ЦБ <input type="date" class="cbr-date" min="1999-01-01" value="${esc(S.cbrDate||rateDay())}" max="${rateDay()}" onchange="chooseRateDate(this.value)"></label>
      <button onclick="fetchCbr()">Загрузить курс</button>
      <div class="rate-currencies">${["USD","EUR"].map(c=>`<button aria-pressed="${S.activeCur.includes(c)}" onclick="togCur('${c}')">${S.activeCur.includes(c)?"✓ ":""}${c}</button>`).join("")}
      <button onclick="clearRates()">Очистить курсы</button></div>
    </div>`:""}
    <div class="fx-fields">${["USD","EUR"].filter(c=>S.activeCur.includes(c)).map(c=>`<label class="fx-field ${curInfo(c).cls}">
      <span>${c} / ₽</span><input aria-label="Рублей за 1 ${c}" type="text" inputmode="decimal" maxlength="24" placeholder="Курс" value="${esc(S.rates[c]||"")}" oninput="manualRate('${c}',this.value)" onchange="offerRecalc()">
      <small id="source-${c}">${S.rates[c]?esc(S.rateSources?.[c]||"Из черновика"):"Курс не задан"}</small></label>`).join("")}
    </div>
    <div role="status" id="cbr-info">${esc(S.cbrInfo)||"Выберите источник или введите свой курс"}</div>
  </section>`
}
function pricingHTML(t){
  return `<section class="profit-box" id="profit-panel">
    <div class="bill-head"><h2>Расчёт сделки</h2><span>${new Set(S.entries.map(e=>e.category)).size} из ${CATS.length} статей</span></div>
    <div id="pr-results" aria-live="polite">${prHTML(pCalc(t))}</div>
    <div class="sell-box">
    <label for="price-input">Цена продажи</label>
    <input id="price-input" type="text" inputmode="decimal" maxlength="32" class="profit-input" placeholder="Укажите цену" data-money value="${esc(amountText(S.sellPrice))}" oninput="S.sellPrice=readAmount(this,event);saveDraft();rProfit();rReceipt()">
    <div class="profit-curr-row">${[...new Set(["RUB",...S.activeCur,S.sellCurrency])].map(c=>`<button class="pcb ${S.sellCurrency===c?"a-"+curInfo(c).cls:""}" aria-pressed="${S.sellCurrency===c}" onclick="chooseSaleCurrency('${esc(c)}')">${curInfo(c).symbol} ${esc(c)}</button>`).join("")}</div>
    <div class="markup-grid">
      <label for="target-markup">Наценка</label>
      <input id="target-markup" aria-label="Целевая наценка в процентах" type="text" inputmode="decimal" maxlength="8" class="profit-input" placeholder="%" value="${esc(S.targetMarkup)}" oninput="S.targetMarkup=this.value;saveDraft();rTarget();rProfit();rReceipt()">
      <button onclick="applyTarget()">В цену ↑</button><output id="tgt-out">${targetHTML(t)}</output>
    </div></div></section>`
}

function calcHTML(rows=""){
  const t=totR(S.entries,S.rates);
  const keys=["7","8","9","back","4","5","6","clear","1","2","3","paste","000","0",".","00"];
  const special={
    back:["bsp()","⌫","Стереть последнюю цифру"],clear:["clr()","C","Очистить сумму"],
    paste:["pasteMoney()","Вставить","Вставить сумму"],"000":["tri('000')","000"],"00":["tri('00')","00"]
  };
  let h=headerHTML()+settingsHTML()+`<dialog id="amount-dialog" aria-label="Вставить сумму">
      <form onsubmit="event.preventDefault();acceptAmount(this)">
        <label>Введите или вставьте сумму
          <input type="text" class="edit-input" inputmode="decimal" maxlength="32" data-money placeholder="16 000 000" oninput="readAmount(this,event);this.form.querySelector('p').textContent=''">
        </label>
        <p role="alert"></p>
        <div class="tools"><button type="button" onclick="document.getElementById('amount-dialog').close()">Отмена</button>
          <button type="submit" class="solid">В калькулятор</button></div>
      </form>
    </dialog><section class="calculator">
    <button class="mobile-summary" id="mobile-summary" onclick="jumpTo('profit-panel')">${compactResult(pCalc(t))}</button>
    <div class="calc-left">
    <div class="vehicle-field">
      <input type="text" class="car-name-input" maxlength="200" aria-label="Автомобиль" placeholder="Марка и модель" value="${esc(S.carName)}" oninput="S.carName=this.value;saveDraft();rReceipt()">
      <button onclick="S.showCarInfo=!S.showCarInfo;render()" aria-expanded="${!!S.showCarInfo}">Данные авто ${S.showCarInfo?"−":"+"}</button>
    </div>
    <div class="vehicle-more">${S.showCarInfo?`<div class="coll-body">
<div class="edit-fields" style="align-items:flex-end;margin-bottom:8px">
<div class="edit-field" style="flex:2"><label class="edit-lbl">VIN — ВНУТРЕННИЙ, В ЧЕК КЛИЕНТУ НЕ ПОПАДАЕТ</label>
<input type="text" maxlength="20" class="edit-input" placeholder="WBA..." value="${esc(S.carInfo.vin)}" oninput="S.carInfo.vin=this.value;saveDraft();rReceipt()"></div>
<div class="bulk-apply" onclick="vinFillCalc()">🔎 ПО VIN</div></div>
<div class="edit-fields" style="margin-bottom:8px">
<div class="edit-field"><label class="edit-lbl">ГОД ВЫПУСКА</label>
<input type="text" inputmode="numeric" maxlength="4" class="edit-input" placeholder="2023" value="${esc(S.carInfo.year)}" oninput="S.carInfo.year=this.value;saveDraft();rReceipt()"></div>
<div class="edit-field"><label class="edit-lbl">ОБЪЁМ ДВИГАТЕЛЯ, Л</label>
<input type="text" inputmode="decimal" maxlength="10" class="edit-input" placeholder="3.5" value="${esc(S.carInfo.vol)}" oninput="S.carInfo.vol=this.value;saveDraft();rReceipt()"></div></div>
<div style="margin-bottom:8px"><label class="edit-lbl">ЦВЕТ КУЗОВА</label>${colorPickerHTML("body",S.carInfo.body,"setCalcColor","calc:body")}</div>
<div style="margin-bottom:8px"><label class="edit-lbl">ЦВЕТ САЛОНА</label>${colorPickerHTML("inter",S.carInfo.inter,"setCalcColor","calc:inter")}</div>
<div class="edit-fields">
<div class="edit-field"><label class="edit-lbl">КОМПЛЕКТАЦИЯ (видит клиент)</label>
<input type="text" maxlength="80" class="edit-input" placeholder="Premium, панорама, HUD" value="${esc(S.carInfo.trim)}" oninput="S.carInfo.trim=this.value;saveDraft();rReceipt()"></div></div>
<div class="rate-hint">Эти данные попадут в чек для клиента (кроме VIN — он только для внутренних задач). «🔎 ПО VIN» заполняет пустые поля из базы NHTSA; заполненное вручную не трогает.</div>
</div>`:""}</div>
    ${rows||ratePanel()}
    ${rows?"":`<section class="calc-body">
    <div class="categories">${CATS.map((c,i)=>`<button class="cat-btn ${S.curCat===i?"active":""}" aria-pressed="${S.curCat===i}" onclick="S.curCat=${i};saveDraft();render()">${["Закупка","Логистика","Таможня","Утильсбор","ЭПТС","Прочие"][i]}</button>`).join("")}</div>
    <div class="display-box">
      <div class="display-cat">${CATS[S.curCat].label}</div>
      <output class="display-num" id="calc-display">${displayAmount()}</output>
    </div>
    <div class="numpad">${keys.map(k=>{
      const [fn,caption,label]=special[k]||["digit('"+k+"')",k==="."?",":k];
      return `<button type="button" class="btn-calc ${special[k]?k:""}" aria-label="${label||caption}" onclick="${fn}">${caption}</button>`
    }).join("")}</div>
    <div class="currency-row">${[...S.activeCur,"RUB"].map(c=>`<button class="btn-currency ${CUR[c].cls}" aria-label="Добавить расход в ${c}" onclick="curClick('${c}')">${CUR[c].symbol} ${c}</button>`).join("")}</div>
    </section>`}
    </div>
    <div class="calc-right">
      ${pricingHTML(t)}
      ${rows?Desk.actions():""}
      ${rows||S.entries.length?"":`<p class="empty-prompt">Наберите сумму и выберите валюту. Приложение запомнит курс оплаты и перейдёт к следующей статье.</p>`}`;
  if(!rows&&S.entries.length){
    h+=`<section class="entries-box">
    <div class="entries-header"><span>Расходы · ${S.entries.length}</span><span>${fmt(t)} ₽</span></div>`;
S.entries.forEach((e,i)=>{const cm=curInfo(e.currency);
if(S.editingEntry===i){
h+=`<div class="entry-edit-form">
<div style="color:var(--t3);font-size:10px;margin-bottom:6px">${esc(e.label)} — редактирование</div>
<label class="edit-lbl">СУММА</label>
<input type="text" inputmode="decimal" maxlength="32" aria-label="Сумма расхода" class="entry-edit-input" data-money value="${esc(amountText(S.editValue))}" oninput="S.editValue=readAmount(this,event)">
<div class="profit-curr-row" style="margin-bottom:8px">
${[...new Set(["RUB",...S.activeCur,S.editCurr])].map(c=>`<div class="pcb ${S.editCurr===c?"a-"+curInfo(c).cls:""}"
onclick="S.editCurr='${esc(c)}';S.editRate=S.rates['${esc(c)}']||'';render()">${curInfo(c).symbol} ${esc(c)}</div>`).join("")}</div>
${S.editCurr!=="RUB"?`<label class="edit-lbl">КУРС ${curInfo(S.editCurr).symbol}/₽ (на дату оплаты)</label>
<input type="text" inputmode="decimal" maxlength="32" class="entry-edit-input" value="${esc(S.editRate)}" oninput="S.editRate=this.value">`:""}
<div style="display:flex;gap:8px">
<div class="btn-action btn-green" style="flex:1;margin:0;padding:10px 0;font-size:11px" onclick="saveEdit(${i})">✅ СОХРАНИТЬ</div>
<div class="btn-action btn-outline" style="flex:0 0 auto;margin:0;padding:10px 16px;font-size:11px" onclick="cancelEdit()">✕</div></div></div>`;
}else{
const r=entryRate(e,S.rates);
h+=`<div class="entry-row"><div style="flex:1"><div class="entry-label">${esc(e.label)}</div>
${e.currency!=="RUB"?`<div class="entry-rate">курс ${r?fmtRate(r):"⚠ нет курса"} ₽${e.source?" · "+esc(e.source):""}</div>`:""}</div>
<div style="text-align:right;display:flex;align-items:center;gap:4px"><div>
<div class="entry-amount ${cm.cls}">${esc(fmt(e.amount))} ${cm.symbol}</div>
${e.currency!=="RUB"?`<div class="entry-rub">≈ ${fmt(entryRub(e,S.rates))} ₽</div>`:""}</div>
<div class="entry-act edit" aria-label="Изменить сумму" onclick="startEdit(${i})">✎</div>
<div class="entry-act del" aria-label="Удалить расход" onclick="delEntry(${i})">✕</div></div></div>`}});

    h+=`</section>
      <div class="record-actions"><button class="solid" onclick="addToWH()">Сохранить на склад</button>
      <button onclick="addEstimate()">В прикидки</button><button onclick="addTransit()">В пути</button></div>
      <div class="aux-actions"><button onclick="printR()">Чек себе</button><button onclick="clearCalc()">Очистить</button></div>`
  }
  if(S.showReceipt&&S.entries.length)h+=receiptHTML();
  return h+"</div></section>"
}

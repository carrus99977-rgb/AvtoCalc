// Wide screens share all storage, financial calculations and actions with the phone.
const Desk=(()=>{
const screen=window.matchMedia?.("(min-width: 960px)");
const active=()=>!!screen?.matches;
let page="home",filter="all",classic=false,rows=[],draft=null;
const names={home:"Обзор продаж",calc:"Расчёт",stock:"Склад и поставки",history:"Продажи",stats:"Аналитика",prices:"Цены для АВТОПИЛОТА"};
const labels={stock:"На складе",transit:"В пути",estimate:"Прикидка",sold:"Продано"};
const compact=["Закупка","Логистика","Таможня","Утильсбор","ЭПТС / СБКТС","Прочие расходы"];
const tabs=[["all","Все"],["stock","Склад"],["transit","В пути"],["estimate","Прикидки"]];
const demo=()=>document.documentElement.hasAttribute("data-demo");
const local=()=>!!document.querySelector(".local-banner");
function layout(){
  const on=active()&&!screenLocked();
  document.body.classList.toggle("wide",on);
  document.body.classList.toggle("d-prices",on&&page==="prices"&&!S.expandedCar);
  if(!on&&screenLocked()){page="home";filter="all";rows=[];draft=null;classic=false}
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content",on?"#191b1e":S.theme==="light"?"#f7f8f9":"#161819")
}
screen?.addEventListener?.("change",()=>{
  if(active()&&(S.display!=="0"||S.editingEntry!=null||S.entries.length)&&!S.expandedCar)page="calc";
  render()
});
function copied(){S.expandedCar=null;page="calc";classic=false;draft=null;S.preferences=false}
function go(next){
 if((S.editingCarId||S.sellingCarId||S.clientQuote?.dirty)&&S.expandedCar){
   showToast("Сохраните или отмените изменения в карточке.");return
 }
 if(S.listBuilder||S.rateApply){
   showConfirm("Закрыть текущий предпросмотр?",()=>{S.listBuilder=null;S.rateApply=null;go(next)});return
 }
 S.preferences=false;S.expandedCar=null;S.clientQuote=null;S.carReceipts={};S.histOpen=false;
 if(next!==page){S.whSearch="";filter="all"}
 page=next;render();window.scrollTo(0,0)
}
function open(index){
 const car=S.warehouse.find(c=>c.id===index);if(!car)return;
 if(S.listBuilder||S.rateApply){showToast("Сначала закройте предпросмотр.");return}
 S.preferences=false;togExp(car.id);window.scrollTo(0,0)
}
function scope(value){S.statScope=value==="all"?"all":Number(value);S.chartCat=null;render()}
function period(){
 return `<select aria-label="Период продаж" class="d-btn" onchange="Desk.scope(this.value)"><option value="all">Всё время</option>`+
 monthsData().map((m,i)=>`<option value="${i}" ${S.statScope===i?"selected":""}>${MONTH_FULL[m.m]} ${m.y}</option>`).reverse().join("")+"</select>"
}
function sidebar(){
 const item=(id,k,title)=>`<button ${page===id&&!S.preferences?'aria-current="page"':""} onclick="Desk.go('${id}')">${icon(k,19)}${title}</button>`;
 return `<aside class="d-side"><div class="d-brand">${emblem()}<span>Avto<b>Calc</b></span></div>
 <span class="d-badge">${demo()?"Демо":local()?"На этом Mac":CL.user?"Облако":"На устройстве"}</span>
 <nav aria-label="Разделы">${item('home','chart','Главная')}${item('calc','calc','Расчёт')}${item('stock','car','Автомобили')}${item('history','history','Продажи')}${item('stats','receipt','Аналитика')}
 ${local()?item('prices','stock','АВТОПИЛОТ'):typeof Showroom!=="undefined"?`<button onclick="Showroom.open()">${icon("stock",19)}АВТОПИЛОТ</button>`:""}</nav>
 <div class="d-bottom"><button onclick="exportData()">${icon("save")}Сохранить копию</button>
 <button ${S.preferences?'aria-current="page"':""} onclick="togglePreferences()">${icon("settings")}Настройки</button></div></aside>`
}
const rub=v=>fmt(roundPrice(v))+" ₽";
const pct=v=>fmtD(v,2)+"%";
function overview(){
 const list=scopedSold(),n=list.length,total=profitSum(list);
 const mean=fn=>list.reduce((s,c)=>s+fn(c),0)/Math.max(1,n);
 const metric=(name,value,cls="")=>`<div><span>${name}</span><b class="${cls}">${n||name==="Продано"?value:"—"}</b></div>`;
 return `<section class="d-card d-metrics">${metric("Прибыль",signedMoney(roundPrice(total)),total<0?"loss":"gain")}
 ${metric("Продано",n)}${metric("Средняя наценка",pct(mean(c=>100*carProfit(c)/carCost(c))))}
 ${metric("До продажи",Math.round(mean(c=>daysBetween(c.date,c.sellDate)))+" дн.")}</section>
 <div class="d-graphs"><section class="d-card"><h2>Прибыль по месяцам<button onclick="Desk.scope('all')">Весь период</button></h2>${bars()}</section>
 <section class="d-card"><h2>Структура расходов<button onclick="Desk.go('history')">Сделки ${icon('next',14)}</button></h2>${donut(list)}</section></div>`
}
function bars(){
 const start=typeof S.statScope==="number"&&S.statScope<6?0:6;
 const data=monthsData().slice(start,start+6);
 const max=Math.max(0,...data.map(m=>m.profit)),min=Math.min(0,...data.map(m=>m.profit)),span=(max-min)||1;
 const line=12+76*(-min/span);
 return `<div class="d-bars" style="--zero:${line}%">${data.map((m,i)=>{
 const height=76*Math.abs(m.profit)/span,base=line-(m.profit<0?height:0);
 return `<button title="${MONTH_FULL[m.m]} ${m.y} · ${rub(m.profit)}" aria-pressed="${S.statScope===i+start}" onclick="Desk.scope(${i+start})">
 <i style="bottom:${base}%;height:${height}%" class="${m.profit<0?"negative":""}"><b>${m.count?fmt(roundPrice(m.profit/1e6)):""}</b></i>
 <span>${MONTH_NAMES[m.m]}</span></button>`}).join("")}</div>
 <p class="d-caption">${data.some(m=>m.count)?"Млн ₽ · Выберите месяц, чтобы обновить сводку":"Здесь появится прибыль после первой продажи за период"}</p>`
}
function donut(list){
 const {sums,total}=categoryData(list);
 const colors=CATS.map(c=>CHART_COLORS[c.id]);
 let pos=0;
 const gradient=CATS.map((c,i)=>{const a=pos;pos+=total?100*(sums[c.id]||0)/total:0;return colors[i]+" "+a+"% "+pos+"%"}).join(",");
 return `<div class="d-breakdown"><div class="d-ring" style="background:${total?"conic-gradient("+gradient+")":"var(--br)"}">
 <div title="${rub(total)}">${total?fmtShort(total)+" ₽":"—"}<small>Всего</small></div></div>
 <div>${CATS.map((c,i)=>`<div class="d-key" title="${rub(sums[c.id]||0)}"><i style="background:${colors[i]}"></i>${compact[i]}<b>${total?pct(100*(sums[c.id]||0)/total):"—"}</b></div>`).join("")}</div></div>`
}
const sold=()=>page==="history";
function cars(){
 const selected=sold()&&S.statScope!=="all"?new Set(scopedSold()):null;
 return S.warehouse.filter(c=>whMatch(c)&&(sold()?c.status==="sold"&&(S.statScope==="all"||selected.has(c)):c.status!=="sold"))
}
function tabHTML(){
 const all=cars();
 return sold()?`<strong>Сделки · ${all.length}</strong>`:tabs.map(([k,name])=>`<button aria-pressed="${filter===k}" onclick="Desk.filter('${k}')">${name} <small>${all.filter(c=>k==="all"||c.status===k).length}</small></button>`).join("")
}
function table(){
 let list=sortStock(cars().filter(c=>sold()||filter==="all"||filter===c.status));
 if(sold()&&["new","old"].includes(S.whSort))list.sort((a,b)=>(String(b.sellDate).localeCompare(String(a.sellDate)))*(S.whSort==="old"?-1:1));
 if(!list.length)return `<div class="d-empty">${S.whSearch?"Ничего не найдено":sold()?"За этот период нет продаж":filter!=="all"?"В этой категории нет машин":'Добавьте автомобиль через расчёт или <button onclick="importData()">импортируйте JSON</button>'}</div>`;
 return `<div class="d-row d-head"><span>Автомобиль</span><span>${sold()?"Дата продажи":"Статус"}</span><span>Себестоимость</span><span>${sold()?"Продажа":"Цена клиенту"}</span><span>${sold()?"Прибыль":"Прибыль · план"}</span></div>`+list.map(c=>{
 const cost=carCost(c),ok=priced(c),price=sold()?carSellRub(c):parseNum(c.askPrice),p=price-cost;
 const meta=[c.info?.year,c.status!=="estimate"?daysBetween(c.date,sold()?c.sellDate:new Date())+" дн.":"",c.info?.vin?"…"+c.info.vin.slice(-4):""].filter(Boolean);
 return `<button class="d-row" onclick="Desk.open(this.dataset.id)" data-id="${esc(c.id)}"><span><strong>${esc(c.name)}</strong><small>${esc(meta.join(" · "))}</small></span>
 <span class="d-status ${c.status}">${sold()?esc(c.sellDate?dShort(c.sellDate):"Без даты"):labels[c.status]}</span><span>${ok?rub(cost):"Проверить"}</span>
 <span>${price>0?rub(price):"—"}</span><span>${ok&&price>0?`<b class="${p>=0?"gain":"loss"}">${signedMoney(roundPrice(p))}</b><small>Маржа ${pct(100*p/price)}</small>`:"—"}</span>${icon('next',15)}</button>`
 }).join("")
}
function refresh(){
 document.getElementById("d-list").innerHTML=table();document.getElementById("d-tabs").innerHTML=tabHTML();
}
function inventory(){
 const any=k=>S.warehouse.some(c=>c.status===k&&priced(c));
 return `<section id="inventory" class="d-inventory">
 ${sold()?"":`<div class="d-section"><h2>Автомобили <span>${S.warehouse.filter(c=>c.status!=="sold").length}</span></h2>
 ${filter==="estimate"&&any("estimate")?'<button onclick="openRateApply(\'estimate\')">Пересчитать по курсу</button>':""}
 ${any("stock")||any("transit")?impactButton():""}
 ${any("stock")?`<button onclick="S.listBuilder?closeListBuilder():openListBuilder()">${icon('receipt',16)} Прайс</button>`:""}</div>`}
 ${listBuilderHTML()}${rateApplyHTML("stock")}${rateApplyHTML("estimate")}
 <div class="d-card d-table"><div class="d-toolbar"><div id="d-tabs">${tabHTML()}</div>
 <label>${icon("search",17)}<input type="search" aria-label="Поиск автомобилей" placeholder="Модель, VIN или заметка" value="${esc(S.whSearch)}" oninput="S.whSearch=this.value;Desk.refresh()"></label>
 <select aria-label="Порядок машин" onchange="S.whSort=this.value;Desk.refresh()">
 ${[["new","Сначала новые"],["old","Сначала старые"],["exp","Дороже"],["cheap","Дешевле"]].map(([k,l])=>`<option value="${k}" ${S.whSort===k?"selected":""}>${l}</option>`).join("")}</select></div>
 <div id="d-list">${table()}</div></div></section>`
}
function icon(k,s=18){
const paths={settings:"M3 6h3m4 0h11M3 12h10m4 0h4M3 18h4m4 0h10M10 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M11 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
home:'M3 9 12 2l9 7v12h-6v-8H9v8H3z',calc:'M6 2h12q2 0 2 2v16q0 2-2 2H6q-2 0-2-2V4q0-2 2-2zM8 6h8M8 11h.3m3.7 0h.3m3.7 0h.3M8 15h.3m3.7 0h.3m3.7 0v3M8 18h.3m3.7 0h.3',
car:'m4 10 2-5h12l2 5M3 18h18v-6l-2-2H5l-2 2zM6 14h2m8 0h2M4 19v1m16-1v1',history:'M3 10a9 9 0 1 1 1 7M3 4v6h6m3-3v6l3 2',
arrow:'M3 12h17m-7-7 7 7-7 7',back:'M21 12H4m7-7-7 7 7 7',next:'m9 6 6 6-6 6',down:'m6 9 6 6 6-6',plus:'M4 12h16M12 4v16',close:'m6 6 12 12M6 18 18 6',
phone:'M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2zM11 18h2',desktop:'M2 4h20v13H2zm10 13v4m-5 0h10',
search:'M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0zm-2 6 5 5',tick:'m4 12 5 5L20 6',
edit:'M15 5l4 4M4 20l5-1L21 7l-4-4L5 15z',fx:'m3 8 4-4M3 8h17m1 8-4 4m4-4H4',chart:'M4 20V9m8 11V4m8 16v-7',
receipt:'M5 3l2 1 2-1 3 1 3-1 2 1 2-1v18l-3-1-2 1-2-1-2 1-2-1-3 1zM9 8h6m-6 4h6m-6 4h3',sort:'M4 6h16M4 12h11M4 18h6',
clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0zM12 6v6l4 2',
stock:'M3 21V8l9-5 9 5v13M7 21V11h10v10M7 15h10m-10 4h10',route:'M4 8h12l-4-4m8 12H8l4 4',
star:'m12 2 3 7 7 .5-5.5 5 1.5 7L12 18l-6 3.5 1.5-7-5.5-5L9 9z',copy:'M8 8h12v13H8zM4 16V3h12',save:'M4 3h13l4 4v14H3V3zm4 0v6h8V3M8 21v-8h8v8',reset:'M4 10a8 8 0 1 1 1 7m-1-13v6h6',zero:'M5 12h14'};
return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`}
function emblem(){return `<svg class="logo" width="36" height="36" viewBox="0 0 40 40" fill="currentColor" aria-hidden="true"><path d="M1 33 17 5h6L7 33zm10 0 4-7h11l-6-10 4-7 15 24h-8l-1-2H19l-1 2z"/></svg>`}
function makeRows(){
 // Match by object identity so multiple payments under one category keep separate rates.
 if(draft===S.entries&&rows.filter(r=>r.item).length===S.entries.length&&S.entries.every(e=>rows.some(r=>r.item===e))){
   for(const r of rows)if(r.item){r.currency=r.item.currency;r.rate=r.item.rate}
   return
 }
 draft=S.entries;rows=[];
 CATS.forEach((cat,k)=>{
   const found=S.entries.filter(e=>e.category===cat.id||k===5&&!CATS.some(c=>c.id===e.category));
   if(!found.length)rows.push({k,currency:"RUB"});
   else found.forEach(item=>rows.push({k,item,currency:item.currency}))
 })
}
function rateSummary(){
 return S.activeCur.filter(c=>inputRate(S.rates[c])>0).map(c=>c+' '+fmtRate(inputRate(S.rates[c]))).join(' · ')||"Курсы валют"
}
function syncRate(c){
 const target=document.getElementById("d-rate-summary");
 if(!target)return;
 target.textContent=rateSummary();
 rows.forEach((r,i)=>{
  if(r.currency!==c||r.item?.rate||r.rate)return;
  const field=document.querySelector('#amount-'+i+' ~ .d-fixed input');
  if(field)field.value=S.rates[c]||"";
 });
}
function fields(){
 makeRows();
 return `<section class="d-costs"><h2>Расходы<button onclick="Desk.rates()">${icon('fx',16)} <span id="d-rate-summary">${rateSummary()}</span></button></h2>
 ${rows.map((r,i)=>{
 const e=r.item,name=e&&!CATS.some(c=>c.id===e.category)?e.label:compact[r.k];
 return `<div class="d-entry"><label for="amount-${i}">${esc(name)}<small aria-hidden="true" id="equiv-${i}">${e&&e.currency!=="RUB"?rub(entryRub(e,S.rates)):""}</small></label>
 <input id="amount-${i}" class="d-value" type="text" inputmode="decimal" data-money maxlength="32" value="${e?esc(amountText(e.amount)):""}" placeholder="0" oninput="Desk.input(${i},this,event)" onblur="Desk.blur(${i},this)" onkeydown="if(event.key==='Enter'){event.preventDefault();(document.getElementById('amount-${i+1}')||document.getElementById('price-input')).select()}">
 <div class="d-curr">${[...new Set([...S.activeCur,r.currency,"RUB"])].map(c=>`<button aria-label="${esc(name)}, ${c}" aria-pressed="${r.currency===c}" onclick="Desk.currency(${i},'${c}')">${c}</button>`).join("")}</div>
 <button class="d-del" title="Удалить расход" aria-label="Удалить расход ${esc(name)}" onclick="Desk.remove(${i})">${icon('close',15)}</button>
 ${r.currency!=="RUB"?`<div class="d-fixed"><label>Курс за 1 ${r.currency} <input aria-label="Курс позиции ${i+1}" value="${esc(e?.rate||r.rate||S.rates[r.currency]||"")}" placeholder="Курс" inputmode="decimal" onchange="Desk.rate(${i},this)"> ₽</label></div>`:""}</div>`
 }).join("")}
 <div class="d-add"><button onclick="Desk.add()">${icon('plus',16)}Добавить расход</button>
 <select id="d-category" aria-label="Статья для добавления">${compact.map((s,i)=>`<option value="${i}" ${i===5?"selected":""}>${s}</option>`).join("")}</select></div></section>
 <div id="d-rates">${ratePanel()}</div>`
}
function actions(){
 return `<div id="d-actions"><div class="record-actions"><button class="solid" onclick="addToWH()">${icon("save",17)} Сохранить на склад</button>
 <button onclick="addEstimate()">В прикидки</button><button onclick="addTransit()">В пути</button></div>
 <div class="aux-actions"><button onclick="printR()">${icon('receipt',16)} Чек себе</button><button onclick="clearCalc()">Очистить</button></div></div>`
}
function update(i){
 const r=rows[i],e=r.item;
 const eq=document.getElementById("equiv-"+i);
 eq.textContent=e&&e.currency!=="RUB"?rub(entryRub(e,S.rates)):"";
 const count=document.querySelector("#profit-panel .bill-head span");
 if(count)count.textContent=new Set(S.entries.map(e=>e.category)).size+" из "+CATS.length+" статей";
 saveDraft();rProfit();rTarget();
 if(!S.entries.length){S.showReceipt=false;document.getElementById('receipt-section')?.remove()}else rReceipt()
}
function restore(i,el){el.value=rows[i].item?amountText(rows[i].item.amount):""}
function input(i,el,event){
 const r=rows[i],raw=readAmount(el,event);
 if(event?.isComposing)return;
 const v=raw===""?0:money(raw.replace(/[.,]$/,""));
 if(!Number.isFinite(v)){restore(i,el);showToast(MONEY_HINT);return}
 if(!v&&r.item){
   const idx=S.entries.indexOf(r.item);
   if(idx<0)return render();
   S.entries.splice(idx,1);r.rate=r.item.rate;r.prior=r.item;r.item=null
 }else if(v>0){
   const c=r.currency,rate=c==="RUB"?"":numStr(r.item?.rate||r.rate||S.rates[c]);
   if(c!=="RUB"&&!(inputRate(rate)>0)){
     restore(i,el);showToast("Сначала укажите курс "+c+" под суммой.");
     el.closest(".d-entry").querySelector(".d-fixed input")?.focus();return
   }
   if(!r.item){
     const cat=CATS[r.k];
     r.item=r.prior||{category:cat.id,label:cat.label,icon:cat.icon};
     Object.assign(r.item,{amount:v,currency:c,rate,source:r.rate?"Вручную":rateSource(c)});
     S.entries.push(r.item);r.prior=null
   }
   r.item.amount=v
 }
 update(i)
}
function currency(i,c){
 const r=rows[i];if(r.currency===c)return;
 if(r.item&&c!=="RUB"&&!(inputRate(S.rates[c])>0)){
   showToast("Сначала укажите курс "+c+" в блоке валют.");
   rates(c);return
 }
 r.currency=c;r.rate="";
 if(r.item)Object.assign(r.item,{currency:c,rate:c==="RUB"?"":numStr(S.rates[c]),source:rateSource(c)});
 saveDraft();render();document.getElementById("amount-"+i)?.select()
}
function rate(i,el){
 const r=rows[i];
 if(!(inputRate(el.value)>0)){el.value=r.item?.rate||r.rate||S.rates[r.currency]||"";showToast("Введите положительный курс");return}
 r.rate=numStr(el.value);
 if(r.item){r.item.rate=r.rate;r.item.source="Вручную";update(i)}
}
function rates(c){
 document.getElementById("d-rates")?.scrollIntoView({block:"center",behavior:"smooth"});
 if(c)document.querySelector('#d-rates .fx-field.'+curInfo(c).cls+' input')?.focus({preventScroll:true})
}
function add(){
 rows.push({k:Number(document.getElementById('d-category').value),currency:'RUB'});render();
 document.getElementById('amount-'+(rows.length-1))?.focus()
}
function remove(i){
 const r=rows[i];
 if(rows.filter(a=>a.k===r.k).length>1)rows.splice(i,1);
 if(r.item){const idx=S.entries.indexOf(r.item);r.item=null;r.prior=null;if(idx>=0)return delEntry(idx)}
 r.currency="RUB";r.rate="";render()
}
function keypad(on){
 if(!on&&(S.display!=="0"||S.editingEntry!=null)){showToast("Завершите ввод позиции на клавиатуре.");return}
 classic=on;draft=null;render()
}
function view(bar){
 _monthsCache=null;
 const car=S.warehouse.find(c=>c.id===S.expandedCar);
 if(!car&&S.expandedCar){S.expandedCar=null;layout()}
 if(car&&page==="calc"){page="stock";filter=car.status==="sold"?"all":car.status;window.scrollTo(0,0)}
 const keys=classic||S.display!=="0"||S.editingEntry!=null;
 const isCalc=!car&&page==="calc",hasDraft=S.carName||S.entries.length||S.display!=="0"||S.sellPrice||S.targetMarkup;
 let title=car?"Карточка автомобиля":names[page];
 let tools=car?`<button class="d-btn" onclick="Desk.go('${page}')">${icon("back",16)} Назад</button>`:
 isCalc?`<button class="d-btn" onclick="Desk.keypad(${!keys})">${icon("calc",16)} ${keys?"Таблица расходов":"Клавиатура"}</button>`:
 (["home","history","stats"].includes(page)?period():"")+
 `<button class="d-btn primary" onclick="Desk.go('calc')">${icon(hasDraft?"edit":"plus",17)} ${hasDraft?"Продолжить расчёт":"Новый расчёт"}</button>`;
 const body=car?`<div class="d-detail">${carCardHTML(car)}</div>`:
 isCalc?calcHTML(keys?"":fields()):
 page==="prices"?"":page==="stats"?`<div class="d-detail">${statsHTML()}</div>`:(page==="home"?overview():"")+inventory();
 return sidebar()+`<main class="d-main ${isCalc&&!keys?"d-form":""}">
 ${bar}${isCalc?"":settingsHTML()}
 <div class="d-title"><div><div class="d-eyebrow">${car?labels[car.status]:page==="home"?"Итоги · "+scopeFull():page==="calc"?"Себестоимость":"AvtoCalc"}</div><h1>${title}</h1></div>${tools}</div>
 ${demo()?'<div class="d-demo">Демонстрационные данные · изменения действуют до перезагрузки</div>':""}
 ${backupNeeded()?'<div class="backup-warn">Давно не было копии склада.<button onclick="exportData()">Сохранить копию</button></div>':""}
 ${body}</main>`
}
return {active,view,layout,scope,syncRate,copied,actions,go,open,refresh,filter:k=>{filter=k;render()},rates,currency,input,rate,add,remove,blur:restore,keypad}
})();

// ===== ЭКСПОРТ В EXCEL (CSV) =====
// Разделитель «;», UTF-8 с BOM, десятичная запятая — Excel-ru открывает сразу.
function csvEsc(v){v=String(v==null?"":v);
// защита от CSV-инъекции формул в Excel (=,@,+,-,таб): префикс-апостроф,
// но не трогаем легитимные отрицательные числа из csvNum ("-123,45")
if(/^[=@\t\r]/.test(v)||(/^[+-]/.test(v)&&!/^-?\d+(,\d+)?$/.test(v)))v="'"+v;
return /[";\n\r]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}
function csvRate(n){return String(n).replace(".",",")}
function csvNum(n){return String(roundPrice(n)).replace(".",",")}

function exportCSV(){
if(S.warehouse.some(c=>!priced(c))){alert("Есть карточки без цены или курса. Проверьте их перед выгрузкой. Резервный JSON доступен.");return}
if(!S.warehouse.length){alert("Склад пуст — нечего экспортировать");return}
const rows=[];
rows.push(["СВОДКА ПО МАШИНАМ"]);
rows.push(["Название","VIN","Дата добавления","Статус","Себестоимость ₽","Дата продажи","Цена продажи ₽","Прибыль ₽","Наценка %","Маржа %","Дней на складе","Сумма продажи","Валюта продажи","Курс продажи","Цена клиенту ₽","План","Валюта плана","Курс плана"]);
S.warehouse.forEach(car=>{
const cost=carCost(car),sold=car.status==="sold";
const sellR=sold?carSellRub(car):0,pr=sellR-cost;
rows.push([car.name,(car.info&&car.info.vin)||"",dShort(car.date),sold?"Продано":car.status==="estimate"?"Прикидка":car.status==="transit"?"В пути":"Склад",csvNum(cost),
sold&&car.sellDate?dShort(car.sellDate):"",
sold?csvNum(sellR):"",sold?csvNum(pr):"",
sold&&cost>0?csvNum(pr/cost*100):"",sold&&sellR>0?csvNum(pr/sellR*100):"",
sold?(car.sellDate?String(daysBetween(car.date,car.sellDate)):""):(car.status==="stock"?String(daysBetween(car.date,new Date())):""),
sold?csvNum(Number(car.sellPrice)):"",sold?car.sellCurrency:"",sold&&car.sellCurrency!=="RUB"?csvRate(carSellRate(car)):"",
car.askPrice?csvNum(Number(car.askPrice)):"",car.quote?csvNum(car.quote.amount):"",car.quote?.currency||"",car.quote?csvRate(car.quote.rate):""]) });
rows.push([]);
rows.push(["ДЕТАЛИЗАЦИЯ РАСХОДОВ"]);
rows.push(["Машина","Статус","Категория","Валюта","Сумма","Курс ₽","Сумма ₽","Источник"]);
S.warehouse.forEach(car=>{
const cr=carRates(car),st=car.status==="sold"?"Продано":car.status==="estimate"?"Прикидка":car.status==="transit"?"В пути":"Склад";
car.entries.forEach(e=>{const r=entryRate(e,cr);
rows.push([car.name,st,e.label,e.currency,csvNum(e.amount),
e.currency==="RUB"?"":(r?csvRate(r):"⚠ нет курса"),
(e.currency==="RUB"||r)?csvNum(entryRub(e,cr)):"⚠ нет курса",e.source||""])})});
const csv="\uFEFF"+rows.map(r=>r.map(csvEsc).join(";")).join("\r\n");
const blob=new Blob([csv],{type:"text/csv;charset=utf-8"});
const a=document.createElement("a");a.href=URL.createObjectURL(blob);
a.download="АвтоСклад_"+new Date().toLocaleDateString("ru-RU").replace(/\./g,"-")+".csv";
document.body.appendChild(a);a.click();document.body.removeChild(a);
// CSV — отчёт, не восстановимый бэкап: НЕ глушим напоминание о сохранении базы
setTimeout(()=>URL.revokeObjectURL(a.href),1000)}

// ===== СПИСОК МАШИН ДЛЯ КЛИЕНТОВ (конструктор цен) =====
// Перед отправкой — панель: накинуть наценку в % и/или суммой на себестоимость сразу всем,
// поправить цену каждой машине отдельно, часть оставить «по запросу». Себестоимость и
// прибыль в текст не попадают никогда — только название и цена для клиента.
function openListBuilder(){
const stk=sortStock(S.warehouse.filter(c=>c.status==="stock"&&whMatch(c)&&priced(c))); // тот же порядок, что на экране
if(!stk.length){alert("На складе нет машин");return}
S.rateApply=null; // не держим две панели открытыми одновременно
S.listBuilder={pct:"",add:"",preview:false,
items:stk.map(c=>{const ap=parseNum(c.askPrice);
// off — машина скрыта из списка этой отправки (галочка снята); каждая новая отправка начинается со всеми
return{id:c.id,version:c.updatedAt,name:c.name,cost:carCost(c),price:ap>0?String(ap):"",onRequest:!(ap>0),off:false}})};
render();
setTimeout(()=>document.getElementById("list-builder")?.scrollIntoView({behavior:"smooth",block:"start"}),100)}
function closeListBuilder(){S.listBuilder=null;render()}
function lbNum(v){return parseNum(String(v??"").trim().replace(/^\+/,"").replace(/%$/,""))}
// наценка ко всем машинам с ценой: себестоимость × (1+%) + добавка, округление до 10 тыс ₽.
// достаточно ЛЮБОГО одного поля: только %, только ₽ сверху — или оба сразу
function lbApply(){const lb=S.listBuilder;if(!lb)return;
const p=lbNum(lb.pct),a=parseRub(lb.add);
if(!validSurcharge(lb))return;
const hasP=isFinite(p)&&p>-100,hasA=isFinite(a)&&a>0;
if(!hasP&&!hasA){alert("Введите процент наценки или сумму в рублях.");return}
if(!lb.items.some(it=>!it.off&&!it.onRequest)){alert("Снимите отметку «По запросу» хотя бы у одной выбранной машины.");return}
lb.items.forEach(it=>{if(it.off||it.onRequest)return;
const v=it.cost*(1+(hasP?p:0)/100)+(hasA?a:0);
it.price=String(Math.max(0,Math.round(v/10000)*10000))});
render()}
function lbToggle(i){const it=S.listBuilder&&S.listBuilder.items[i];if(!it)return;
it.onRequest=!it.onRequest;render()}
function lbInclude(i,on){const it=S.listBuilder&&S.listBuilder.items[i];if(!it)return;
it.off=!on;render()}
function lbPrice(i,v){
  const it=S.listBuilder?.items[i];if(!it)return;
  it.price=v;
  if(it.onRequest&&v){
    it.onRequest=false;
    const box=document.getElementById("request-"+i);if(box)box.checked=false
  }
}
// Предпросмотр и передача используют один текст. Внутренние суммы и заметки в нём не нужны.
function clientListText(lb){
const inc=lb.items.filter(it=>!it.off); // в список идут только отмеченные галочкой
if(!inc.length){alert("Отметьте хотя бы одну машину для списка");return}
let t="Автомобили в наличии · "+new Date().toLocaleDateString("ru-RU")+"\n";
for(const it of inc){
const current=S.warehouse.find(c=>c.id===it.id);
if(!current||current.updatedAt!==it.version||current.status!=="stock"||!whMatch(current)){
alert("Список изменился. Откройте его заново.");return}
const p=parseRub(it.price);
const vehicle=publicVehicle(current.name,current.info);
if(!vehicle.name){alert("Добавьте название машины в карточку.");return}
if(!it.onRequest&&!(p>0)){alert("Укажите цену для «"+vehicle.name+"» или отметьте «По запросу».");return}
t+="\n"+vehicle.name+(it.onRequest?" — цена по запросу":" — "+fmt(p)+" ₽")+"\n";
// характеристики из карточки (если заполнены): год · объём · цвет кузова/салона · комплектация
const ci=vehicle.info;
if(ci){const d=[];const spec=carSpecsStr(ci);if(spec)d.push(spec);
// цвета — только названием; кастомный hex (colorLabel вернул код) клиенту не показываем
if(ci.body){const cl=colorLabel(ci.body);if(cl&&cl[0]!=="#")d.push("кузов "+cl)}
if(ci.inter){const cl=colorLabel(ci.inter);if(cl&&cl[0]!=="#")d.push("салон "+cl)}
if(ci.trim)d.push(ci.trim);
if(d.length)t+="   "+d.join(" · ")+"\n"}}
return t.trim()
}
function lbPreview(){
  const lb=S.listBuilder;if(!lb)return;
  const text=clientListText(lb);if(!text)return;
  lb.preview=text;render();jumpTo("list-builder")
}
function lbSend(){
const lb=S.listBuilder;if(!lb)return;
const t=clientListText(lb);if(!t)return;
if(lb.preview&&t!==lb.preview){lb.preview=t;render();showToast("Список обновился. Проверьте текст.");return}
if(navigator.share){
navigator.share({text:t}).then(()=>{if(S.listBuilder===lb)closeListBuilder()})
.catch(err=>{if(err?.name!=="AbortError"&&!screenLocked()&&S.listBuilder===lb)copyStockList(t)});
return}
copyStockList(t)}
// Отправка и копирование никогда не меняют сохранённые цены.
function saveListPrices(){
const lb=S.listBuilder;if(!lb)return;
const changes=[];
for(const it of lb.items){
if(it.off||it.onRequest)continue;
const car=S.warehouse.find(c=>c.id===it.id);
if(!car||car.status!=="stock"||it.version!==car.updatedAt){alert("Склад изменился. Откройте список заново.");return}
if(!(money(it.price)>0)){alert(MONEY_HINT);return}
const price=String(money(it.price));
if(price!==car.askPrice)changes.push({car,price,it})}
if(!changes.length){showToast("Нет новых цен");return}
showConfirm("Сохранить новые цены в карточках ("+changes.length+")? Позиции по запросу не изменятся.",()=>{
if(S.listBuilder!==lb||changes.some(x=>x.car.updatedAt!==x.it.version||!S.warehouse.includes(x.car)))return;
if(!commitCards(changes.map(x=>x.car),(car,i)=>{
const price=changes[i].price;
addHist(car,"edited","Цена клиенту "+(car.askPrice||"—")+" → "+price+" ₽");
car.askPrice=price;car.quote=null
}))return;
for(const {car,it} of changes)it.version=car.updatedAt;
showToast("Цены сохранены");
render()})}
function listBuilderHTML(){
  const lb=S.listBuilder;if(!lb)return "";
  const count=lb.items.filter(it=>!it.off).length;
  const head=`<div class="bill-head"><h3>Список для клиента</h3><button onclick="closeListBuilder()">Закрыть</button></div>`;
  if(lb.preview)return `<section class="stock-panel" id="list-builder">${head}
    <p>Клиент увидит этот текст</p>
    <div class="list-message">${esc(lb.preview)}</div>
    <div class="tools"><button onclick="S.listBuilder.preview=false;render()">Изменить</button>
    <button class="solid" onclick="lbSend()">${navigator.share?"Поделиться":"Скопировать"}</button></div></section>`;
  return `<section class="stock-panel" id="list-builder">${head}
    <p>Отметьте машины и укажите цены в рублях. Можно выбрать «По запросу». Себестоимость и прибыль в список не попадут.</p>
    <details class="more-actions list-markup" ${lb.pct||lb.add?"open":""}>
      <summary>Рассчитать цены по наценке</summary>
      <p>К себестоимости выбранных машин добавится наценка, затем сумма в рублях. Округление до 10 000 ₽. Машины «По запросу» пропускаются.</p>
      <div class="scenario-fields">
        <label>Наценка, %<input type="text" inputmode="decimal" maxlength="8" class="edit-input" placeholder="15" value="${esc(lb.pct)}" oninput="S.listBuilder.pct=this.value"></label>
        <label>Добавить, ₽<input type="text" inputmode="decimal" maxlength="32" class="edit-input" placeholder="0" data-money value="${esc(amountText(lb.add))}" oninput="S.listBuilder.add=readAmount(this,event)"></label>
        <button onclick="lbApply()">Рассчитать</button>
      </div>
    </details>
    ${lb.items.length>1?`<div class="tools"><button onclick="S.listBuilder.items.forEach(it=>it.off=false);render()">Выбрать все</button><button onclick="S.listBuilder.items.forEach(it=>it.off=true);render()">Снять выбор</button></div>`:""}
    ${lb.items.map((it,i)=>`<div class="list-car">
      <label class="tool-check"><input type="checkbox" ${it.off?"":"checked"} onchange="lbInclude(${i},this.checked)">
        <strong>${esc(it.name)}</strong></label>
      ${it.off?"":`<div class="list-car-price">
        <input aria-label="Цена для клиента · ${esc(it.name)}, ₽" type="text" inputmode="decimal" maxlength="32" class="edit-input" placeholder="${it.onRequest?"По запросу":"Цена, ₽"}" data-money value="${esc(amountText(it.onRequest?"":it.price))}" oninput="lbPrice(${i},readAmount(this,event))">
        <label class="tool-check"><input type="checkbox" id="request-${i}" ${it.onRequest?"checked":""} onchange="lbToggle(${i})">По запросу</label>
      </div>`}
    </div>`).join("")}
    <div class="tools list-buttons">
      <button class="solid" onclick="lbPreview()" ${count?"":"disabled"}>Посмотреть список · ${count}</button>
      <button onclick="saveListPrices()" ${count?"":"disabled"}>Сохранить цены в карточках</button>
    </div>
    <small>Отправка списка не меняет цены на складе.</small>
  </section>`
}
function copyStockList(t){
const done=()=>showToast("Список скопирован — вставьте в чат");
try{navigator.clipboard.writeText(t).then(done,()=>fallbackCopy(t,done))}
catch(e){fallbackCopy(t,done)}}
function fallbackCopy(t,done){
const ta=document.createElement("textarea");ta.value=t;
document.body.appendChild(ta);ta.select();
try{if(!document.execCommand("copy"))throw 0;done()}catch(e){alert(t)}
document.body.removeChild(ta)}

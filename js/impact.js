// Сравнение для владельца. Сценарий существует только в открытой панели.
// Список строим заново при рендере, в том числе после синхронизации и продажи.
function impactCars(){
  return S.warehouse.filter(c=>(c.status==="stock"||c.status==="transit")&&whMatch(c))
}
function impactButton(view="stock"){
  const open=S.rateApply?.scope==="stock"&&S.rateApply.view===view;
  return `<button aria-expanded="${open}" onclick="toggleImpact('${view}')">Влияние курса</button>`
}
function toggleImpact(view){
  const ra=S.rateApply;
  if(ra?.scope!=="stock")return openRateApply(view);
  if(ra.view===view)return closeRateApply();
  ra.view=view;render();
  document.getElementById("rate-apply")?.scrollIntoView({behavior:"smooth",block:"start"})
}

// Долларовые платежи остаются в исходных долларах даже при нескольких курсах.
// Для остальных расходов известен их рублёвый эквивалент по оплатам.
// Единого исторического USD для каждой из таких оплат в карточке нет.
function impactCapital(car){
  const rates=carRates(car),paidRates=new Set();
  let dollars=0,otherRub=0;
  for(const e of car.entries){
    if(e.currency==="USD"){
      dollars+=e.amount;
      paidRates.add(entryRate(e,rates))
    }else otherRub+=entryRub(e,rates)
  }
  const stored=inputRate(rates.USD);
  const base=stored>0?stored:paidRates.size===1?[...paidRates][0]:null;
  const override=S.rateApply.bases.get(car.id);
  const raw=override??(base?numStr(base):"");
  const rate=inputRate(raw);
  const capital=otherRub?(rate>0?dollars+otherRub/rate:null):dollars;
  return {dollars,otherRub,raw,capital,manual:override!==undefined}
}
function impactResult(car,usd){
  const basis=impactCapital(car),sale=parseNum(car.askPrice);
  const proceeds=sale>0&&usd>0?sale/usd:null;
  const profit=proceeds!=null&&basis.capital!=null?roundPrice(proceeds-basis.capital):null;
  return {...basis,sale,proceeds,profit,rubProfit:roundPrice(sale-carCost(car))}
}
function impactUsd(v){
  return fmt(roundPrice(v)||0)+" $"
}
function impactProfitHTML(r){
  if(!(r.sale>0))return `<span>Прибыль в $</span><span>Нет цены для клиента</span>`;
  const placeholder=r.proceeds==null?"Укажите новый курс USD":r.capital==null?"Уточните курс вложения ниже":"";
  const sign=r.profit>0?"+":"",cls=r.profit>0?"gain":r.profit<0?"loss":"";
  return `<span>Цена клиенту <b>${fmt(r.sale)} ₽</b></span>
    <span>Прибыль <b class="${r.rubProfit>0?"gain":r.rubProfit<0?"loss":""}">${signedMoney(r.rubProfit)}</b></span>
    <span>Прибыль в долларах ${placeholder?`<small>${placeholder}</small>`:`<b class="${cls}">${r.otherRub?"≈ ":""}${sign}${impactUsd(r.profit)}</b>`}</span>`
}
function impactBreakdown(r){
  const parts=[];
  if(r.dollars)parts.push("Оплачено в долларах — "+impactUsd(r.dollars)+".");
  if(r.otherRub){
    parts.push(`${r.dollars?"Остальные расходы":"Расходы"} — ${fmt(r.otherRub)} ₽ по оплатам.`);
    if(r.capital!=null)parts.push(`Для оценки используем один курс USD ${r.manual?"из поля ниже":"из карточки"}.`)
  }
  if(r.capital==null)parts.push("Введите курс доллара на момент вложения.");
  else if(r.otherRub)parts.push(`Всего вложено ${impactUsd(r.capital)}.`);
  if(r.proceeds!=null)parts.push(`При продаже получите ${impactUsd(r.proceeds)}.`);
  return parts.join(" ")
}
function impactDetails(car,r){
  if(!(r.sale>0))return "";
  return `<details class="impact-details" ${r.capital==null?"open":""}>
    <summary>${r.otherRub?"Как оценена прибыль в $":"Как рассчитана прибыль в $"}</summary>
    <small id="impact-math-${car.id}">${impactBreakdown(r)}</small>
    ${r.otherRub?`<label>₽ за 1 USD при вложении
      <input class="edit-input" type="text" inputmode="decimal" maxlength="24"
        value="${esc(r.raw)}" placeholder="Уточните курс" oninput="impactBase('${car.id}',this.value)">
      </label><small>Изменение действует до закрытия сравнения.</small>`:""}
    </details>`
}
function impactBase(id,raw){
  if(S.rateApply?.scope!=="stock")return;
  S.rateApply.bases.set(id,raw);
  const car=impactCars().find(c=>c.id===id);
  if(car&&priced(car))updateImpactProfit(car,raPr().USD)
}
function updateImpactProfit(car,usd){
  const r=impactResult(car,usd);
  const line=document.getElementById("impact-profit-"+car.id);
  if(line)line.innerHTML=impactProfitHTML(r);
  const math=document.getElementById("impact-math-"+car.id);
  if(math)math.textContent=impactBreakdown(r)
}

// Итоги складываются в копейках из видимых значений в строках.
function impactData(){
  const cars=impactCars(),pr=raPr(),valid=cars.filter(priced);
  const codes=["USD"];
  if(valid.some(c=>c.entries.some(e=>e.currency==="EUR")))codes.push("EUR");
  const invalid=codes.filter(k=>String(S.rateApply.rates[k]).trim()&&!pr[k]);
  const order=S.rateApply.view==="transit"?["transit","stock"]:["stock","transit"];
  const groups=order.map(status=>{
    const rows=valid.filter(c=>c.status===status).map(car=>{
      const current=Math.round(roundPrice(carCost(car))*100);
      const next=Math.round(roundPrice(raNewCost(car))*100);
      return {car,current,next}
    });
    return {status,rows,...impactSum(rows)}
  }).filter(g=>g.rows.length);
  return {pr,codes,invalid,groups,skipped:cars.length-valid.length,count:valid.length,...impactSum(groups)}
}
function impactSum(rows){
  return rows.reduce((acc,row)=>({current:acc.current+row.current,next:acc.next+row.next}),{current:0,next:0})
}
function impactDelta(row,valid){
  if(!valid)return "<b>—</b>";
  const delta=(row.next-row.current)/100;
  return `<b class="${delta>0?"loss":delta<0?"gain":""}">${signedMoney(delta)}</b>`
}
function impactMoney(row,valid){
  return `<span>По оплатам<b>${fmt(row.current/100)} ₽</b></span>
    <span>По новому курсу<b>${valid?fmt(row.next/100)+" ₽":"—"}</b></span>
    <span>Разница${impactDelta(row,valid)}</span>`
}
function impactSummary(data){
  const ok=!data.invalid.length;
  const title=S.whSearch.trim()?"По результатам поиска":"Склад и в пути";
  const warnings=[];
  if(data.skipped)warnings.push(`Исключено из расчёта — ${data.skipped}. Проверьте суммы и курсы в карточках.`);
  if(!ok)warnings.push("Проверьте курс "+data.invalid.join(", ")+".");
  return `<div class="impact-total">
    <strong>${title} · ${data.count} авто</strong>
    <div class="card-money">${impactMoney(data,ok)}</div>
    ${data.groups.map(g=>`<div class="impact-group"><span>${g.status==="stock"?"На складе":"В пути"} · ${g.rows.length}</span>${impactDelta(g,ok)}</div>`).join("")}
    </div>${warnings.length?`<p class="loss">${warnings.join(" ")}</p>`:""}`
}
function impactRows(data){
  return data.groups.map(group=>group.rows.map(row=>{
    const car=row.car,r=impactResult(car,data.pr.USD);
    const identity=[group.status==="stock"?"На складе":"В пути",car.info?.year,
      car.info?.vin?"VIN · "+car.info.vin.slice(-6):dShort(car.date)].filter(Boolean).join(" · ");
    const original=carRateChipHTML(car);
    return `<div class="scenario-row impact-row">
      <div class="impact-head"><strong>${esc(car.name)}</strong><span>${esc(identity)}</span></div>
      ${original?`<div class="impact-old">Курсы оплат · ${original}</div>`:""}
      <div class="card-money" id="ra-cost-${car.id}">${impactMoney(row,!data.invalid.length)}</div>
      <div class="card-money impact-profit" id="impact-profit-${car.id}">${impactProfitHTML(r)}</div>
      ${impactDetails(car,r)}
    </div>`
  }).join("")).join("")
}
function updateImpact(){
  const data=impactData(),summary=document.getElementById("impact-summary");
  if(summary)summary.innerHTML=impactSummary(data);
  for(const group of data.groups)for(const row of group.rows){
    const moneyLine=document.getElementById("ra-cost-"+row.car.id);
    if(moneyLine)moneyLine.innerHTML=impactMoney(row,!data.invalid.length);
    updateImpactProfit(row.car,data.pr.USD)
  }
}
function impactHTML(){
  const data=impactData();
  return `<section class="stock-panel impact" id="rate-apply">
    <div class="bill-head"><h3>Влияние курса</h3><button onclick="closeRateApply()">Закрыть</button></div>
    <p>Сколько стоило бы повторить закупку. В карточках ничего не изменится.</p>
    ${rateFieldsHTML(data.codes)}
    <div id="impact-summary" aria-live="polite">${impactSummary(data)}</div>
    <p>Прибыль в $ — это цена для клиента по новому курсу USD за вычетом вложений в долларах. Знак ≈ означает оценку.</p>
    ${impactRows(data)}
  </section>`
}

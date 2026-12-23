function statsHTML(){
_monthsCache=null;
const sld=scopedSold();
let h=`<div class="group-title" id="stats-section"><h2>Итоги</h2><span>${esc(scopeFull())} · Продано ${sld.length}</span></div>`;
if(!sld.length&&S.statScope==="all")return h+`<p class="empty-prompt">Итоги появятся после первой продажи.</p>`;
const tp=sld.reduce((s,c)=>s+carProfit(c),0);
const avgMargin=sld.reduce((s,c)=>{const cost=carCost(c);return s+(cost>0?(carProfit(c)/cost)*100:0)},0)/Math.max(1,sld.length);
const avgDays=sld.reduce((s,c)=>s+daysBetween(c.date,c.sellDate),0)/Math.max(1,sld.length);
h+=`<div class="stats-bar">
<div class="stat-card"><div class="stat-num ${tp>=0?"green":"red"}">${tp>=0?"+":""}${fmt(tp)}</div><div class="stat-lbl">ОБЩАЯ ПРИБЫЛЬ ₽</div></div>
<div class="stat-card"><div class="stat-num ${avgMargin>=0?"green":"red"}">${avgMargin>=0?"+":""}${fmtD(avgMargin,1)}%</div><div class="stat-lbl">СРЕДНЯЯ НАЦЕНКА</div></div>
<div class="stat-card"><div class="stat-num blue">${Math.round(avgDays)}</div><div class="stat-lbl">СР. ДНЕЙ ДО ПРОДАЖИ</div></div></div>`;
h+=`<div id="charts-wrap">${chartsInnerHTML()}</div>`;
return `<section id="stats-all">${h}</section>`}

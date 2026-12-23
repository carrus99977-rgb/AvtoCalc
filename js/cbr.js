// Источники загружаются отдельно. Ввод пользователя всегда старше
// начатого ранее запроса. Для уже добавленных оплат требуется подтверждение.
const _API_BASE="";
const MARKET_API=_API_BASE+"/api/market",USDT_API=_API_BASE+"/api/usdt";
// Защищённое превью требует сессию для собственных API. Внешним
// поставщикам и зеркалу не передаём ни cookie, ни адрес страницы.
function requestQuoteData(url,timeout){
  return fetch(url,{signal:AbortSignal.timeout(timeout),referrerPolicy:"no-referrer",
    credentials:url.startsWith("/api/")?"same-origin":"omit"})
}
const RATES_TTL=600000;
let _mkCache=null,_usdtCache=null,_cbrCache=null,rateRevision=0;
const ratePromises=new Map();
function todayStr(){const d=new Date();const p=n=>String(n).padStart(2,"0");return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate())}
function rateDay(){return new Date(Date.now()+10800000).toISOString().slice(0,10)}
function cbrUrl(day){
  if(day===rateDay())return "https://www.cbr-xml-daily.ru/daily_json.js";
  return "https://www.cbr-xml-daily.ru/archive/"+day.replace(/-/g,"/")+"/daily_json.js";
}
function rateTime(t){
  return new Date(t).toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Moscow"})+" МСК"
}
function rateStamp(t){
  const d=new Date(t);
  return d.toLocaleDateString("ru-RU",{timeZone:"Europe/Moscow"})+" "+rateTime(t)
}
function renderCbrInfo(){
  const el=document.getElementById("cbr-info");
  if(el)el.textContent=S.cbrInfo||"Выберите источник или введите свой курс";
}
function manualRate(c,value){
  rateRevision++;S.cbrBusy=false;S.rates[c]=value;S.rateSources??={};S.rateSources[c]="Вручную";
  S.cbrInfo=value&&!inputRate(value)?"Проверьте курс "+c:"Курс "+c+" изменён вручную";
  const label=document.getElementById("source-"+c);if(label)label.textContent=value?"Вручную":"Курс не задан";
  renderCbrInfo();saveDraft();rTarget();rProfit();rReceipt();
  if(typeof Desk!=="undefined"&&Desk.active())Desk.syncRate(c)
}
function sharedRate(key,loader){
  if(!ratePromises.has(key))ratePromises.set(key,loader().finally(()=>ratePromises.delete(key)));
  return ratePromises.get(key)
}
function cbrNumber(data,c){
  const v=data.Valute?.[c];
  if(!v||!(v.Nominal===undefined||Number(v.Nominal)>0))return 0;
  const n=Number(v.Value)/Number(v.Nominal??1);
  return Number.isFinite(n)&&n>0?Math.round(n*1e6)/1e6:0
}
async function loadCbr(day){
  if(!validDay(day)||day>rateDay())throw Error("date");
  if(_cbrCache?.day===day&&Date.now()-_cbrCache.fetchedAt<RATES_TTL)return _cbrCache.data;
  return sharedRate("cbr"+day,async()=>{
    const sources=[[_API_BASE+"/api/cbr?date="+day,"Банк России",7200],[cbrUrl(day),"Зеркало ЦБ",4800]];
    for(const [url,source,timeout] of sources){
      try{
        const r=await requestQuoteData(url,timeout);
        if(!r.ok)continue;
        const data=await r.json(),actual=String(data.Date||"").slice(0,10);
        if(!validDay(actual)||actual>day||Date.parse(day)-Date.parse(actual)>14*86400000)continue;
        if(!cbrNumber(data,"USD")||!cbrNumber(data,"EUR"))continue;
        data.source=source;
        _cbrCache={day,data,fetchedAt:Date.now()};
        return data
      }catch(_){}
    }
    throw Error("unavailable")
  })
}
function applyCbrData(data,showDate){
  const actual=String(data.Date||"").slice(0,10);
  const origin=(data.source||"ЦБ")+" · "+(validDay(actual)?actual:"дата не указана");
  S.rateSources??={};let n=0;
  for(const c of ["USD","EUR"]){
    const value=cbrNumber(data,c);
    if(value>0){S.rates[c]=String(value);S.rateSources[c]=origin;n++}
  }
  if(!n)return false;
  S.cbrInfo=origin+(showDate&&actual!==showDate?" · запрошено "+showDate:"");
  saveDraft();render();offerRecalc();return true
}
function marketRates(){
  if(!_mkCache||Date.now()-_mkCache.fetchedAt>RATES_TTL)return null;
  return {usd:_mkCache.usd,eur:_mkCache.eur||0,ts:_mkCache.ts}
}
function loadMarketShared(){
  return sharedRate("market",async()=>{
    const d=await loadMarketData();
    return _mkCache={...d,fetchedAt:Date.now()}
  })
}
function loadUsdtShared(){
  return sharedRate("usdt",async()=>{
    const d=await loadUsdtData();
    return _usdtCache={...d,fetchedAt:Date.now()}
  })
}
async function loadMarketData(){
const r=await requestQuoteData(MARKET_API,10000);
if(!r.ok)throw new Error("market http "+r.status);
const d=await r.json();
const v=Number(d&&d.usd);
// Принимаем только свежий ответ (защита от промежуточного кэша). Свежесть меряем по часам
// СЕРВЕРА (заголовок Date, если CORS его отдал) — сбитые часы телефона не должны глушить
// кнопку; без заголовка — часы устройства с допуском 6 ч на сбитое время (легитимная
// давность CDN-кэша ≤ 40 мин, так что и щедрый порог отсекает по-настоящему тухлое)
const srv=Date.parse(r.headers.get("date")||"");
if(!(inputRate(v)>0)||(d.ts&&(srv||Date.now())-d.ts>=(srv?36e5:216e5)))throw new Error("банк недоступен");
const e=Number(d&&d.eur);
return{usd:v,eur:inputRate(e)>0?e:0,ts:d.ts||Date.now(),src:d.src||"Камкомбанк (продажа)"}}

function applyMarket(d){
S.rateSources??={};S.rateSources.USD="Рынок · "+rateStamp(d.ts||Date.now());
if(d.eur>0)S.rateSources.EUR=S.rateSources.USD;
S.rates.USD=String(Math.round(d.usd*1e4)/1e4);
if(d.eur>0)S.rates.EUR=String(Math.round(d.eur*1e4)/1e4); // евро тоже рыночный (продажа); если нет — не трогаем
S.cbrDate=""; // рыночный курс — только текущий момент
const t=rateTime(d.ts||Date.now());
// евро в ответе банка нет: не молчим — если EUR активна, её курс остался прежним (возможно, устаревшим)
const eurTxt=d.eur>0?` · € ${fmtRate(d.eur)}`:(S.activeCur.includes("EUR")?" · € не обновлён (нет в ответе банка)":"");
S.cbrInfo=`✓ ${d.src||"Камкомбанк (продажа)"} ${t} · $ ${fmtRate(d.usd)}${eurTxt} ₽`;
saveDraft();render();offerRecalc()}

async function loadUsdtData(){
const r=await requestQuoteData(USDT_API,10000);
if(!r.ok)throw new Error("usdt http "+r.status);
const d=await r.json();const v=Number(d&&d.usdt);
if(!(inputRate(v)>0))throw new Error("нет курса USDT");
return{usdt:v,src:d.src||"ABCEX (USDT/₽)",tradeAt:d.tradeAt||null,ts:d.ts||Date.now()}}
function applyUsdt(d){
if(!S.activeCur.includes('USD'))S.activeCur.unshift('USD');
S.rateSources??={};S.rateSources.USD="USDT · "+rateStamp(d.tradeAt||d.ts||Date.now());
S.rates.USD=String(Math.round(d.usdt*1e4)/1e4); // курс USDT → в поле USD (как просил)
S.cbrDate="";
const t=rateTime(d.ts||Date.now());
// цена = последняя сделка; на тонком рынке она может быть несвежей — предупреждаем, если старше 30 мин
let warn="";const ta=d.tradeAt?Date.parse(d.tradeAt):NaN;
if(isFinite(ta)&&Date.now()-ta>18e5){const tt=new Date(ta).toLocaleString("ru-RU",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});warn=` ⚠ последняя сделка ${tt}`}
S.cbrInfo=`✓ ${d.src||"ABCEX (USDT/₽)"} ${t} · $ ${fmtRate(d.usdt)} ₽ (в поле USD)${warn}`;
saveDraft();render();offerRecalc()}

function sourceHint(key){
  if(key==="cbr"&&_cbrCache?.day===(S.cbrDate||rateDay())&&Date.now()-_cbrCache.fetchedAt<RATES_TTL)
    return "$ "+fmtRate(cbrNumber(_cbrCache.data,"USD"));
  if(key==="market"&&marketRates())return "$ "+fmtRate(_mkCache.usd);
  if(key==="usdt"&&_usdtCache&&Date.now()-_usdtCache.fetchedAt<RATES_TTL)return fmtRate(_usdtCache.usdt)+" ₽";
  return key==="usdt"?"в USD":"USD и EUR"
}
function drawRateHints(){
  for(const key of ["cbr","market","usdt"]){
    const el=document.getElementById("hint-"+key);if(el)el.textContent=sourceHint(key)
  }
}
async function requestRates(key){
  const day=S.cbrDate||rateDay(),revision=++rateRevision;
  if(key==="cbr"&&(!validDay(day)||day>rateDay())){S.cbrInfo="Проверьте дату запроса ЦБ";renderCbrInfo();return}
  S.cbrBusy=true;S.cbrInfo="Получаем курс…";renderCbrInfo();
  try{
    if(navigator.onLine===false)throw Error("offline");
    const result=await (key==="cbr"?loadCbr(day):key==="market"?
      (marketRates()?_mkCache:loadMarketShared()):loadUsdtShared());
    if(revision!==rateRevision||screenLocked())return;
    S.cbrBusy=false;
    if(key==="cbr")applyCbrData(result,day);
    else if(key==="market")applyMarket(result);
    else applyUsdt(result)
  }catch(_){
    if(revision!==rateRevision||screenLocked())return;
    S.cbrInfo=(key==="cbr"?"ЦБ":key==="market"?"Рынок":"USDT")+" недоступен. Курсы не изменены.";
    renderCbrInfo()
  }finally{
    if(revision===rateRevision)S.cbrBusy=false;
    drawRateHints()
  }
}
function fetchCbr(){return requestRates("cbr")}
function fetchMarket(){return requestRates("market")}
function fetchUsdt(){return requestRates("usdt")}
function chooseRateDate(day){
  rateRevision++;S.cbrBusy=false;S.cbrDate=day;
  S.cbrInfo=day?"Для загрузки на "+day+" нажмите «ЦБ РФ»":"ЦБ РФ · дата по Москве";
  renderCbrInfo();drawRateHints()
}
function prefetchRates(){
  if(navigator.onLine===false||screenLocked())return;
  for(const p of [loadMarketShared(),loadCbr(S.cbrDate||rateDay()),loadUsdtShared()])p.then(drawRateHints).catch(()=>{});
}

// Публичные котировки USD и EUR, без адресов и параметров от клиента,
// кроме календарного дня. XML_daily, https://www.cbr.ru/development/SXML/
function moscowDay(){
  return new Date(Date.now()+10800000).toISOString().slice(0,10);
}
function isDay(day){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;
  const d=new Date(day+"T00:00:00Z");
  return Number.isFinite(+d)&&d.toISOString().slice(0,10)===day;
}
function ratesFromXML(xml,day){
  const found=/<ValCurs\b[^>]*\bDate=["'](\d\d)\.(\d\d)\.(\d{4})["']/i.exec(xml);
  if(!found||!/<\/ValCurs>/.test(xml))throw Error("format");
  const actual=[found[3],found[2],found[1]].join("-");
  if(!isDay(actual)||actual>day||Date.parse(day)-Date.parse(actual)>14*86400000)throw Error("date");
  const Valute={};
  for(const [block] of xml.matchAll(/<Valute\b[^>]*>[\s\S]*?<\/Valute>/g)){
    const code=/<CharCode>\s*(USD|EUR)\s*<\/CharCode>/.exec(block)?.[1];
    if(!code)continue;
    const Nominal=Number(/<Nominal>\s*(\d+)\s*<\/Nominal>/.exec(block)?.[1]);
    const Value=Number(/<Value>\s*(\d+(?:[.,]\d+)?)\s*<\/Value>/.exec(block)?.[1]?.replace(",","."));
    if(!(Nominal>0&&Value>0&&Number.isFinite(Value/Nominal))||Valute[code])throw Error("rate");
    Valute[code]={Nominal,Value};
  }
  if(!Valute.USD||!Valute.EUR)throw Error("missing");
  return {Date:actual,Valute};
}
module.exports=async function cbr(req,res){
  if(req.method!=="GET"){res.setHeader("Allow","GET");return res.status(405).end()}
  const params=new URL(req.url,"https://localhost").searchParams;
  const today=moscowDay(),day=params.get("date")??today;
  if(!isDay(day)||day>today||day<"1999-01-01"||[...params].length>1||[...params.keys()].some(k=>k!=="date")){
    return res.status(400).json({error:"date"});
  }
  try{
    const url="https://www.cbr.ru/scripts/XML_daily.asp?date_req="+day.split("-").reverse().join("/");
    const r=await fetch(url,{signal:AbortSignal.timeout(6000),redirect:"error"});
    if(!r.ok||Number(r.headers.get("content-length"))>512000)throw Error("upstream");
    // У выбранных полей только ASCII. Остальные подписи не используются.
    const xml=await r.text();
    if(xml.length>512000)throw Error("size");
    const data=ratesFromXML(xml,day);
    res.setHeader("Cache-Control",day===today?"s-maxage=600":"s-maxage=86400");
    res.status(200).json(data);
  }catch(_){
    res.setHeader("Cache-Control","s-maxage=30");
    res.status(502).json({error:"cbr_unavailable"});
  }
};

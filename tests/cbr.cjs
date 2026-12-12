const assert=require("node:assert/strict");
const handler=require("../api/cbr.js");
const original=global.fetch;
let seen=[];
const fixture='<ValCurs Date="03.01.2020">'+
  '<Valute ID="a"><CharCode>USD</CharCode><Nominal>10</Nominal><Value>833,533</Value></Valute>'+
  '<Valute ID="b"><CharCode>EUR</CharCode><Nominal>1</Nominal><Value>99,56</Value></Valute></ValCurs>';
async function call(day,xml=fixture,method="GET"){
  const req={url:"/api/cbr?date="+day,method};
  const res={headers:{},setHeader(k,v){this.headers[k]=v},status(v){this.code=v;return this},end(){},json(v){this.data=v}};
  global.fetch=async (url,options)=>{
    seen.push(url);assert.equal(options.redirect,"error");
    if(xml===null)throw Error("timeout");
    return {ok:true,headers:{get:()=>null},text:async()=>xml}
  };
  try{await handler(req,res)}finally{global.fetch=original}
  return res
}
(async()=>{
  for(const day of ["2024-02-31","9999-12-31","2020-01-04&date=2020-01-04","2020-01-04&extra=1",""])
    assert.equal((await call(day)).code,400);
  assert.equal((await call("2020-01-04",fixture,"POST")).code,405);
  assert.equal(seen.length,0);
  const a=await call("2020-01-04");
  assert.equal(a.code,200);assert.equal(a.data.Date,"2020-01-03");
  assert.equal(a.data.Valute.USD.Nominal,10);assert.equal(a.data.Valute.USD.Value,833.533);
  assert.equal(a.data.Valute.EUR.Value,99.56);
  assert.equal(seen[0],"https://www.cbr.ru/scripts/XML_daily.asp?date_req=04/01/2020");
  for(const xml of [null,"",fixture.replace("03.01","05.01"),fixture.replace("03.01.2020","01.12.2019"),
    fixture.replace("EUR","GBP"),fixture.replace("10</Nominal>","0</Nominal>"),fixture.replace("99,56","0"),
    fixture.replace("EUR","USD"),fixture.slice(0,-2)]){
    assert.equal((await call("2020-01-04",xml)).code,502)
  }
  console.log("Источник ЦБ проверен на образце XML, включая неверную дату, номинал, неполные данные и отказ сети");
})().catch(err=>{console.error(err);process.exitCode=1});

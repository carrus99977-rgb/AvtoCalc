// Оба документа сразу показываем в формате PNG. В клиентский макет передаём
// только публичные характеристики автомобиля и одну итоговую сумму.
function receiptCanvas(layout){
  const w=460,pad=26,right=w-pad,width=w-pad*2;
  const cv=document.createElement("canvas"),cx=cv.getContext("2d");
  if(!cx)throw Error("canvas");
  const ink="#1e252a",muted="#575f68",bronze="#865721",line="#dcdedc";
  let y=24;
  const ops=[];
  function font(size,bold){return (bold?"bold ":"")+size+"px 'Helvetica Neue', 'Segoe UI', 'Roboto', Arial, sans-serif"}
  function measure(text,size=14,bold=false){cx.font=font(size,bold);return cx.measureText(text).width}
  function put(text,x,size,bold=false,color=ink,align="left",max=width){
    const top=y;
    ops.push(()=>{
      cx.textAlign=align;cx.font=font(size,bold);cx.fillStyle=color;
      cx.fillText(String(text),x,top,max)
    })
  }
  function block(text,size=14,bold=false,color=ink){
    let part="";
    for(const word of String(text).trim().split(/\s+/)){
      const next=part?part+" "+word:word;
      if(measure(next,size,bold)<=width){part=next;continue}
      if(part){put(part,pad,size,bold,color);y+=size+6;part=""}
      for(const ch of word){
        if(measure(part+ch,size,bold)>width){put(part,pad,size,bold,color);y+=size+6;part=""}
        part+=ch
      }
    }
    if(part){put(part,pad,size,bold,color);y+=size+6}
  }
  function gap(n){y+=n}
  function rule(){
    const top=y+6;
    ops.push(()=>{cx.fillStyle=line;cx.fillRect(pad,top,width,1)});
    y+=22
  }
  function pair(label,value,size=14,color=ink){
    if(measure(label,14)+18+measure(value,size,true)>width)block(label,14,false,muted);
    else put(label,pad,14,false,muted);
    put(value,right,size,true,color,"right");y+=size+11
  }
  function vehicle(name,info){
    block(name||"Автомобиль",23,true);
    block(carSpecsStr(info),15,false,muted);
    if(info.trim)block(info.trim,15,false,muted);
    const colors=[["Кузов",normColor(info.body)],["Салон",normColor(info.inter)]].filter(([,hex])=>hex);
    if(colors.length){
      gap(4);const top=y;
      colors.forEach(([label,hex],i)=>{
        const x=pad+width/2*i,cl=colorLabel(hex);
        ops.push(()=>{
          cx.beginPath();cx.arc(x+7,top+7,6,0,Math.PI*2);cx.fillStyle=hex;cx.fill();
          cx.lineWidth=1;cx.strokeStyle="#b9bbbc";cx.stroke()
        });
        put(label+(cl[0]==="#"?"":" · "+cl),x+20,13,false,muted,"left",width/2-24)
      });
      gap(22)
    }
  }
  const total=value=>{put(value,pad,30,true);gap(36)};
  layout({block,vehicle,pair,gap,rule,ink,muted,bronze,total});
  rule();pair("AvtoCalc",ds(),13,muted);
  // Ограничиваем память при большом числе оплат. Неполное изображение не выдаём.
  const height=Math.ceil(y+10),scale=Math.min(2,8192/height);
  if(scale<1)throw Error("size");
  cv.width=Math.ceil(w*scale);cv.height=Math.ceil(height*scale);
  cx.scale(scale,scale);cx.fillStyle="#fcfbf8";cx.fillRect(0,0,w,height);
  cx.fillStyle=bronze;cx.fillRect(pad,0,54,4);
  cx.textBaseline="top";
  for(const draw of ops)draw();
  const data=cv.toDataURL("image/png");
  if(!data||data==="data:,")throw Error("PNG");
  return data
}
function drawReceiptPNG({name,info,entries,rates,sale,soldOn}){
  const cost=totR(entries,rates);
  if(!entries.length||entries.some(e=>!(entryRub(e,rates)>0)))throw Error("cost");
  return receiptCanvas(({block,vehicle,pair,gap,rule,bronze,muted})=>{
    block("ВНУТРЕННИЙ РАСЧЁТ   /   "+(soldOn?"ПРОДАЖА":"ПЛАН"),13,true,bronze);
    gap(10);vehicle(name,info);
    if(info.vin)block("VIN   "+info.vin,13,false,muted);
    if(soldOn)block("Дата продажи   "+soldOn,13,false,muted);
    rule();
    for(const e of entries){
      const amount=fmt(e.amount)+" "+curInfo(e.currency).symbol;
      if(e.currency!=="RUB"){
        block(e.label,14,true);
        pair(amount+" × "+fmtRate(entryRate(e,rates)),fmt(entryRub(e,rates))+" ₽");
        if(e.source)block(e.source,12,false,muted);
        gap(5)
      }else pair(e.label,amount)
    }
    rule();pair("Себестоимость",fmt(cost)+" ₽",19);
    const roundedRows=entries.reduce((s,e)=>s+roundPrice(entryRub(e,rates)),0);
    if(roundPrice(roundedRows)!==roundPrice(cost)||(sale&&roundPrice(roundPrice(sale.rub)-roundPrice(cost))!==roundPrice(sale.rub-cost)))
      block("Итоги рассчитаны до округления отдельных сумм до копеек.",12,false,muted);
    if(!sale)return;
    const profit=sale.rub-cost;
    if(sale.currency!=="RUB"){
      pair(soldOn?"Продажа":"Плановая цена",fmt(sale.amount)+" "+curInfo(sale.currency).symbol);
      pair("Курс "+sale.currency,fmtRate(sale.rate)+" ₽")
    }
    pair(soldOn?"Цена продажи":sale.byMarkup?"Цена по наценке":"Цена клиенту",fmt(sale.rub)+" ₽",17);
    rule();pair(profit<0?soldOn?"Убыток":"Плановый убыток":soldOn?"Прибыль":"Плановая прибыль",signedMoney(profit),20,profit<0?"#a63428":"#176244");
    pair("Маржа",fmtD(profit/sale.rub*100,2)+"%");pair("Наценка",fmtD(profit/cost*100,2)+"%")
  })
}
function calcReceiptError(){
  if(S.display!=="0"||S.editingEntry!==null)return "Завершите ввод расхода или очистите поле суммы.";
  if(!S.entries.length||S.entries.some(e=>!(entryRub(e,S.rates)>0)))return "Проверьте суммы и курсы расходов.";
  const pd=pCalc(totR(S.entries,S.rates));
  if(pd.invalid||pd.noRate||(!pd.sell&&String(S.targetMarkup).trim())||(pd.sell>0&&!(roundPrice(pd.sell)>0)))
    return "Проверьте цену, курс продажи и наценку.";
  return ""
}
function buildCalcReceiptPNG(){
  if(calcReceiptError())throw Error("input");
  const pd=pCalc(totR(S.entries,S.rates));
  return drawReceiptPNG({name:S.carName.trim(),info:S.carInfo,entries:S.entries,rates:S.rates,
    sale:pd.sell>0?{rub:pd.sell,currency:pd.byMarkup?"RUB":S.sellCurrency,byMarkup:pd.byMarkup,
      amount:money(S.sellPrice),rate:inputRate(S.rates[S.sellCurrency])}:null})
}
function buildCarReceiptPNG(car){
  if(!priced(car))throw Error("price");
  const sold=car.status==="sold",rub=sold?carSellRub(car):parseNum(car.askPrice);
  const quote=sold?{amount:parseNum(car.sellPrice),currency:car.sellCurrency,rate:carSellRate(car)}:car.quote;
  const matches=quote&&roundPrice(quote.amount*quote.rate)===roundPrice(rub);
  return drawReceiptPNG({name:car.name,info:car.info||{},entries:car.entries,rates:carRates(car),
    soldOn:sold?(car.sellDate?dShort(car.sellDate):"не указана"):"",
    sale:rub>0?{...(matches?quote:{currency:"RUB"}),rub}:null})
}
function drawClientReceiptPNG(car){
  const sold=car.status==="sold",rub=sold?carSellRub(car):money(car.askPrice);
  if(!(roundPrice(rub)>0))throw Error("price");
  const {vin,year,vol,trim,body,inter}=car.info||{};
  // Убираем также дублирование известного VIN в названии или комплектации.
  const token=normVin(vin);
  const clean=value=>token.length>=6?String(value||"").replace(new RegExp(token,"gi"),"").trim():String(value||"");
  const info={year:clean(year),vol:clean(vol),trim:clean(trim),body,inter};
  return receiptCanvas(({block,vehicle,rule,gap,bronze,muted,total})=>{
    block(sold?"СТОИМОСТЬ АВТОМОБИЛЯ":"ПРЕДЛОЖЕНИЕ",13,true,bronze);
    gap(18);vehicle(clean(car.name),info);gap(10);rule();
    block(sold?"Цена продажи":"Цена для вас",15,false,muted);
    gap(2);total(fmt(rub)+" ₽");gap(4)
  })
}
const receiptFailure="Не удалось сформировать изображение. Проверьте данные и повторите попытку.";
function receiptHTML(id){
  const car=id?S.warehouse.find(c=>c.id===id):null;
  const error=id?(!car||!priced(car)?"Проверьте суммы и курсы.":""):calcReceiptError();
  const arg=id?"'"+esc(id)+"'":"null";
  let du="";
  if(!error)try{du=id?buildCarReceiptPNG(car):buildCalcReceiptPNG()}catch(_){}
  return `<section class="receipt-wrap" id="${id?"car-receipt":"receipt-section"}">
    <div class="bill-head"><h3>Чек себе</h3><button onclick="closeReceipt(${arg})">Закрыть</button></div>
    ${du?`<img alt="Чек себе с расходами" src="${du}">
    <div class="tools"><button onclick="saveCalcReceipt(${arg})">Скачать PNG</button>
    <button class="share-file" onclick="shareCalcReceipt(${arg})">Поделиться</button></div>`:
    `<p class="price-alert">${error||receiptFailure}</p>`}</section>`
}
function closeReceipt(id){
  if(id)delete S.carReceipts[id];else S.showReceipt=false;
  render()
}
function carReceipt(id){
  S.clientQuote=null;S.carReceipts={[id]:true};S.expandedCar=id;render();jumpTo("car-receipt")
}
function internalFile(id,share){
  if(screenLocked())return;
  const car=id?S.warehouse.find(c=>c.id===id):null;
  if(id&&!car)return;
  if(!id&&calcReceiptError()){alert(calcReceiptError());return}
  let du;
  try{du=id?buildCarReceiptPNG(car):buildCalcReceiptPNG()}catch(_){alert(receiptFailure);return}
  const name="Себе_"+(id?car.name:S.carName.trim());
  if(!share)return downloadPNG(du,name);
  showConfirm("Внутренний чек содержит расходы, прибыль и данные автомобиля. Поделиться чеком для себя?",
    ()=>{if(!screenLocked())shareReceipt(du,name)})
}
function saveCalcReceipt(id){internalFile(id,false)}
function shareCalcReceipt(id){internalFile(id,true)}
function receiptName(name){
  return String(name).replace(/[^a-zA-Zа-яА-ЯёЁ0-9_\s-]/g,"").trim().replace(/\s+/g,"_").slice(0,70)
    +"_"+todayStr()+"_"+new Date().toTimeString().slice(0,8).replace(/:/g,"-")+".png"
}
function downloadPNG(dataUrl,name){
  try{
    const a=document.createElement("a");
    a.download=receiptName(name);a.href=dataUrl;document.body.appendChild(a);
    try{a.click()}finally{document.body.removeChild(a)}
  }catch(_){alert("Не удалось скачать чек. Сохраните изображение из предпросмотра.")}
}
function dataUrlToBlob(du){
  const bin=atob(du.split(",")[1]),bytes=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
  return new Blob([bytes],{type:"image/png"})
}
function shareReceipt(dataUrl,name){
  try{
    const file=new File([dataUrlToBlob(dataUrl)],receiptName(name),{type:"image/png"});
    if(navigator.canShare?.({files:[file]})&&navigator.share){
      navigator.share({files:[file]}).catch(err=>{
        if(err?.name!=="AbortError"&&!screenLocked())downloadPNG(dataUrl,name)
      });
      return
    }
  }catch(_){}
  downloadPNG(dataUrl,name)
}

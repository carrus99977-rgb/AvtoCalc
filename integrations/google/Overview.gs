/** @OnlyCurrentDoc */
// Дополнительные листы. Рабочие данные и их прежний таймер не изменяются.
function setupAvtoView() {
  var ss=SpreadsheetApp.getActiveSpreadsheet();
  if (!ss || !ss.getSheetByName('Vehicles') || !ss.getSheetByName('Expenses')) throw Error('Нужен Автосклад');
  avRun_(true);
  if (!ScriptApp.getProjectTriggers().some(function(t){return t.getHandlerFunction()==='refreshAvtoView'}))
    ScriptApp.newTrigger('refreshAvtoView').timeBased().everyMinutes(5).create();
  ss.setActiveSheet(ss.getSheetByName('Обзор'));
  ss.moveActiveSheet(1);
  console.log('Обзор и Прикидки проверены. Обновление включено.');
}
function refreshAvtoView(){ avRun_(false) }
function avBridge_(body) {
  var key=PropertiesService.getScriptProperties().getProperty('AC_TOKEN');
  var url=AC.URL.replace(/\/sheets-export\/?$/,'/avtocalc-copy');
  if (!key || url===AC.URL || !/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/avtocalc-copy$/.test(url)) throw Error('Нет подключения');
  var response=UrlFetchApp.fetch(url,{method:'post',contentType:'application/json',followRedirects:false,
      headers:{Authorization:'Bearer '+key},payload:JSON.stringify(body),muteHttpExceptions:true});
  if (response.getResponseCode()!==200) throw Error('Нет подтверждения от сервера. Код '+response.getResponseCode());
  return JSON.parse(response.getContentText());
}
function avName_(v,duplicates){
  var name=String(v.name||'Без названия').replace(/[\x00-\x1f]/g,' ').trim();
  if (/^[=+@-]/.test(name)) name='· '+name;
  if (duplicates) name+='  ·  '+v.id.slice(-6).toUpperCase();
  return name;
}
function avBuild_(cards,estimate) {
  var data=cards.filter(function(v){return (v.status==='estimate')===estimate});
  var names=new Map(), ids=new Set(), state={stock:'Склад',transit:'В пути',sold:'Продано',estimate:'Прикидка'};
  data.forEach(function(v){
    if (!v.id || ids.has(v.id)||!Object.prototype.hasOwnProperty.call(state,v.status)) throw Error('Проверьте карточки');
    ids.add(v.id); names.set(v.name,1+(names.get(v.name)||0));
  });
  return data.map(function(v){
    var valid=Number.isFinite(v.cost)&&v.cost>0, parts=valid?v.parts:['','','','',''];
    if(valid&&(!Array.isArray(parts)||parts.length!==5||parts.some(function(x){return x!==null&&!Number.isFinite(x)})||
      Math.abs(parts.reduce(function(s,a){return s+(a||0)},0)-v.cost)>0.005)) throw Error('Не сходится разбивка расходов');
    var price=Number.isFinite(v.price)&&v.price>0?v.price:'';
    return [avName_(v,names.get(v.name)>1),valid?state[v.status]:'Проверьте курс',valid?v.cost:'',price,
      valid&&price?price-v.cost:''].concat(parts.map(function(x){return x===null?'':x}));
  });
}
function avRun_(force) {
  var lock=LockService.getDocumentLock();
  if (!lock.tryLock(15000)) throw Error('Обновление уже выполняется');
  try {
    var ss=SpreadsheetApp.getActiveSpreadsheet(), p=PropertiesService.getScriptProperties();
    var packet=avBridge_({action:'overview'});
    if (!Array.isArray(packet.rows)||!packet.rows.length||!/^[a-f0-9]{64}$/.test(packet.version)) throw Error('Неполные данные');
    var plans=[avBuild_(packet.rows,false),avBuild_(packet.rows,true)];
    var titles=['Обзор','Прикидки'], prev=JSON.parse(p.getProperty('AV_VIEW_COUNTS')||'[]');
    var sheets=titles.map(function(title,i){
      var s=ss.getSheetByName(title), known=p.getProperty('AV_VIEW_'+i);
      if (s && String(s.getSheetId())!==known) throw Error('Лист «'+title+'» уже занят');
      if(!force && prev[i]>0 && (!plans[i].length || (prev[i]-plans[i].length>=5&&2*plans[i].length<prev[i])))
        throw Error('Состав машин резко изменился. Проверьте базу.');
      return s;
    });
    var written=false;
    plans.forEach(function(plan,i) {
      var s=sheets[i];
      if (!s){
        s=ss.insertSheet(titles[i],i);
        p.setProperty('AV_VIEW_'+i,String(s.getSheetId()));
        s.protect().setWarningOnly(true).setDescription('Автоматическая сводка AvtoCalc');
      }
      var changed=force || !avCheck_(s,plan);
      if (changed) {
        avDraw_(s,plan,i===1,Math.max(prev[i]||0,plan.length));
        written=true;
      }
    });
    if(written) SpreadsheetApp.flush();
    plans.forEach(function(plan,i){if(!avCheck_(ss.getSheetByName(titles[i]),plan))throw Error('Не удалось сверить лист '+titles[i])});
    if(!avBridge_({action:'confirm_view',digest:packet.version,written:written}).ok) throw Error('Во время сверки база изменилась');
    if(written) p.setProperties({AV_VIEW_COUNTS:JSON.stringify(plans.map(function(a){return a.length})),AV_VIEW_SIGN:packet.version});
  } finally {lock.releaseLock()}
}
function avCheck_(s,plan) {
  if(s.getLastRow()!==6+plan.length || s.getRange('B3').getValue()!==s.getName()) return false;
  if(plan.length && s.getName()==='Обзор' && !plan.some(function(x){return x[1]==='Проверьте курс'})) {
    var expected=plan.reduce(function(t,x){return t+(x[1]==='Продано'?0:x[2])},0);
    var actual=s.getRange('C4').getValue();
    if (!Number.isFinite(actual)||Math.abs(expected-actual)>0.005) return false;
  }
  var values=s.getRange(6,2,plan.length+1,10).getValues();
  if(values[0][0]!=='Автомобиль'||values[0][2]!=='Себестоимость')return false;
  return plan.every(function(row,i){return row.every(function(x,j){
    var val=values[i+1][j];
    return typeof x==='number'?typeof val==='number'&&Math.abs(val-x)<0.00001:val===x;
  })});
}
function avDraw_(s,rows,draft,oldSize){
  var width=[10,212,88,132,111,108,112,96,101,99,96], ink='#192B33',accent='#176B60',muted='#506570', pale='#E7F1EF', red='#A23E36';
  var n=rows.length, h=Math.max(1,oldSize);
  if(s.getMaxRows()<h+7)s.insertRowsAfter(s.getMaxRows(),h+7-s.getMaxRows());
  s.setHiddenGridlines(true).setTabColor(draft?'#9B8252':accent);
  width.forEach(function(w,i){s.setColumnWidth(i+1,w)});
  s.setFrozenColumns(2);s.setFrozenRows(6);
  var all=s.getRange(2,2,h+5,10);
  all.setFontFamily('Montserrat').setFontSize(10).setFontColor(ink).setVerticalAlignment('middle');
  s.setRowHeight(1,10);s.setRowHeight(2,42);s.setRowHeight(3,30);s.setRowHeight(4,29);s.setRowHeight(5,9);s.setRowHeight(6,34);
  s.getRange('B2:K2').setBackground(ink).setFontColor('#FFFFFF').setFontWeight('bold').setBorder(null,null,true,null,null,null,accent,SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  s.getRange('B2').setValue(draft?'Плановые расчёты':'Автомобили').setFontSize(14);
  s.getRange('C2:F2').merge().setValue(draft?'Вне склада   /   Все суммы в ₽':'Склад и продажи   /   Все суммы в ₽').setHorizontalAlignment('right');
  s.getRange('G2:K2').merge().setValue('Состав себестоимости   /   ₽').setHorizontalAlignment('center');
  s.getRange('B3:K4').setBackground('#F0F4F4').setFontColor(muted);
  s.getRange('B3').setValue(s.getName()).setFontWeight('bold');
  s.getRange('B4').setValue(draft?'Плановые суммы':'На складе и в пути');
  s.getRange('C3:F3').merge().setValue(draft?'Прикидок  '+n:
    ['Склад','В пути','Продано'].map(function(stage){return stage+'  '+rows.filter(function(row){return row[1]===stage}).length}).join('      '));
  s.getRange('C4:D4').merge().setFontWeight('bold').setFontColor(accent).setHorizontalAlignment('left').setNumberFormat('#,##0.00" ₽"');
  var sumCell=s.getRange('C4'),priced=rows.filter(function(row){return row[1]!=='Продано'});
  if(rows.some(function(row){return row[1]==='Проверьте курс'}))sumCell.setValue('Проверьте курсы');
  else if(!draft&&priced.length)sumCell.setFormula('=SUMIF(C7:C'+(6+n)+';"<>Продано";D7:D'+(6+n)+')');
  else if(!draft)sumCell.setValue(0);
  else sumCell.setValue('Вне итогов склада');
  s.getRange('E4:F4').merge().setValue('Изменено  '+Utilities.formatDate(new Date(),'Europe/Moscow','dd.MM  HH:mm')+' МСК').setHorizontalAlignment('center');
  s.getRange('G3:K3').merge().setValue(draft?'Расходы по введённым курсам':'Продано — фактические цена и прибыль');
  s.getRange('G4:K4').merge().setValue(draft?'Плановая прибыль появится после ввода цены':'До продажи — плановые цена и прибыль');
  s.getRange('B6:K6').setValues([['Автомобиль','Статус','Себестоимость','Цена','Прибыль','Закупка','Логистика','Таможня','Утильсбор','Прочие']])
    .setBackground('#DCE6E8').setFontColor(ink).setFontWeight('bold');
  s.getRange('D6:F6').setBackground('#C9E3DF');s.getRange('D6:K6').setHorizontalAlignment('right');
  if(oldSize>n)s.getRange(7+n,2,oldSize-n,10).clearContent().setBackground('#FFFFFF');
  if(!n)return;
  s.setRowHeights(7,n,37);
  s.getRange(7,2,n,2).setNumberFormat('@');
  s.getRange(7,4,n,8).setNumberFormat('#,##0.00;[Red]-#,##0.00;0.00').setHorizontalAlignment('right');
  var target=s.getRange(7,2,n,10);
  target.setValues(rows).setWrap(true);
  target.setBackgrounds(rows.map(function(row,i){
    var bg=Array(10).fill(i%2?'#F3F6F7':'#FFFFFF');
    bg[2]=i%2?'#E2F0EE':'#ECF6F4';
    bg[1]=({'Склад':'#DDEFE8','В пути':'#E3EDF9','Продано':'#EBE9E4','Прикидка':'#F5EDD9'})[row[1]]||'#FBE5DA';
    return bg;
  }));
  s.getRange(7,2,n,1).setFontWeight('bold');
  s.getRange(7,4,n,1).setFontWeight('bold').setFontColor('#104E48');
  s.getRange(7,6,n,1).setFontWeight('bold').setFontColors(rows.map(function(row){return [row[4]===''?muted:row[4]<0?red:row[4]===0?ink:accent]}));
}

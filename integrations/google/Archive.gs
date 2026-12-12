// Отдельный проект Apps Script. Вписать публичный адрес функции при установке.
// Только drive.file • отдельные ежедневные JSON • нет прав на прочие файлы пользователя.
const AV_ENDPOINT='SUPABASE_COPY_URL';
function avHash_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8)
    .map(function(b){return ('0'+(b&255).toString(16)).slice(-2)}).join('');
}
function prepareArchive() {
  const box=PropertiesService.getUserProperties();
  if(!box.getProperty('ARCHIVE_KEY'))box.setProperty('ARCHIVE_KEY',Utilities.getUuid()+Utilities.getUuid()+Utilities.getUuid());
  console.log('Отпечаток для привязки '+avHash_(box.getProperty('ARCHIVE_KEY')));
}
function avRequest_(action,digest) {
  const key=PropertiesService.getUserProperties().getProperty('ARCHIVE_KEY');
  if(!key||!/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/avtocalc-copy$/.test(AV_ENDPOINT))throw Error('Проверьте привязку');
  const r=UrlFetchApp.fetch(AV_ENDPOINT,{method:'post',headers:{Authorization:'Bearer '+key},contentType:'application/json',
    muteHttpExceptions:true,followRedirects:false,payload:JSON.stringify({action:action,digest:digest})});
  if(r.getResponseCode()!==200)throw Error('Ошибка подключения к архиву '+r.getResponseCode());
  return JSON.parse(r.getContentText());
}
function avDrive_(url,opts) {
  if(!/^https:\/\/www\.googleapis\.com\/(upload\/)?drive\/v3\/files/.test(url))throw Error('Адрес Google Диска');
  const r=UrlFetchApp.fetch(url,Object.assign({},opts,{muteHttpExceptions:true,followRedirects:false,
      headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()}}));
  if(r.getResponseCode()!==200)throw Error('Google Диск '+r.getResponseCode());
  return r.getContentText('UTF-8');
}
function backupAvtoDay(){
  const lock=LockService.getUserLock();
  if(!lock.tryLock(15000))return;
  try {
    const d=avRequest_('archive');
    if(d.done===true)return;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(d.day)||!d.content||avHash_(d.content)!==d.digest)throw Error('Ошибка целостности');
    const data=JSON.parse(d.content);
    if(data.version!==2||data.day!==d.day||!Array.isArray(data.warehouse)||!Array.isArray(data.changes)||
      !Array.isArray(data.removed)||data.warehouse.some(function(c){return !c.id||c.deletedAt||!Array.isArray(c.entries)})||
      new Set(data.warehouse.map(function(c){return c.id})).size!==data.warehouse.length)throw Error('Проверьте комплектность');
    const name='AvtoCalc_'+d.day+'.json', boundary='av'+Utilities.getUuid();
    const meta={name:name,mimeType:'application/json',appProperties:{avtoDay:d.day,sha256:d.digest}};
    const payload='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(meta)+
      '\r\n--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+d.content+'\r\n--'+boundary+'--';
    const file=JSON.parse(avDrive_('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,shared,ownedByMe',
      {method:'post',contentType:'multipart/related; boundary='+boundary,payload:Utilities.newBlob(payload).getBytes()}));
    if(!file.id||file.shared!==false||file.ownedByMe!==true)throw Error('Не подтверждён закрытый доступ к файлу');
    const read=avDrive_('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(file.id)+'?alt=media',{method:'get'});
    if(avHash_(read)!==d.digest)throw Error('Файл на Диске не прошёл сверку');
    if(!avRequest_('confirm_archive',d.digest).ok)throw Error('Нет подтверждения записи');
    console.log('Закрытая копия проверена. Карточек '+data.warehouse.length+' • изменений '+data.changes.length);
  } finally {lock.releaseLock()}
}
function enableAvtoArchive(){
  backupAvtoDay();
  if(!ScriptApp.getProjectTriggers().some(function(t){return t.getHandlerFunction()==='backupAvtoDay'}))
    ScriptApp.newTrigger('backupAvtoDay').timeBased().everyHours(3).create();
  console.log('Ежедневный архив включён.');
}

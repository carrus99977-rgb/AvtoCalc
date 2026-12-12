// Состояние входа отделено от сохранённой сессии. До проверки владельца
// приложение показывает только форму входа и не рисует локальные сделки.
const CL={url:"",key:"",sb:null,user:null,email:"",verified:false,owner:"",epoch:0,
  queue:[],bases:new Map(),conflicts:new Map(),localRev:0,synced:false,
  syncing:false,pendingFullSync:false,showSetup:false,status:"",authBusy:false,remembered:false,restoring:false};
const IDLE_MS=10*60*1000;
let idleTimer,lastActivity=0;
function loadCloud(){
  try{
    CL.owner=localStorage.getItem("autoCalc_owner")||"";
    const cfg=JSON.parse(localStorage.getItem("autoCalc_cloud")||"{}");
    CL.url=cfg.url||"";CL.key=cfg.key||"";
    const a=JSON.parse(localStorage.getItem("autoCalc_queue")||"[]");
    if(!Array.isArray(a)||a.some(op=>!op||!safeId(opId(op))||!["d","u"].includes(op.t)))throw Error();
    CL.queue=a;
    const b=JSON.parse(localStorage.getItem("autoCalc_bases")||"{}");
    if(CL.owner&&b.owner===CL.owner)CL.bases=new Map(b.rows);
  }catch(_){CL.storageBlocked=true;CL.status="Не удалось прочитать настройки или очередь. Данные не перезаписаны."}
}
function saveQueue(){
  if(CL.storageBlocked)return false;
  try{
    localStorage.setItem("autoCalc_queue",JSON.stringify(CL.queue));
    localStorage.setItem("autoCalc_bases",JSON.stringify({owner:CL.owner,rows:[...CL.bases]}));
    return storageState("очередь синхронизации",true);
  }catch(_){return storageState("очередь синхронизации",false)}
}
function publicConfig(url,key){
  const host=/^https:\/\/([a-z0-9-]+)\.supabase\.co$/.exec(url);
  if(!host)return false;
  if(/^sb_publishable_[a-zA-Z0-9_-]{16,}$/.test(key))return true;
  try{
    const parts=key.split(".");
    const info=JSON.parse(atob(parts[1].replace(/-/g,"+").replace(/_/g,"/")));
    return parts.length===3&&info.role==="anon"&&(!info.ref||info.ref===host[1]);
  }catch(_){return false}
}
loadCloud();
const SB_URL_DEFAULT="";
const SB_KEY_DEFAULT="";
if(!CL.url)CL.url=SB_URL_DEFAULT;
if(!CL.key)CL.key=SB_KEY_DEFAULT;

// Версия зафиксирована + SRI-хэш: ни CDN, ни автор пакета не смогут незаметно подменить
// код, у которого есть доступ ко всем данным. При обновлении версии пересчитать хэш:
//   curl -s <URL> | openssl dgst -sha384 -binary | openssl base64 -A
// Пиновать только оригинальный файл пакета (dist/umd/supabase.js — он уже минифицирован):
// .min.js у jsdelivr автогенерируется и байтово нестабилен, SRI с ним однажды сломается.
const SB_LIB_URL="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.110.0/dist/umd/supabase.js";
const SB_LIB_SRI="sha384-3wY11tldQ5+yWqAvmTN4XtQvnjoTva0cV15O/O/O5NTtp0ivVopSzLOzsVXWZse9";
function loadSbLib(cb){
if(window.supabase)return cb();
const s=document.createElement("script");
s.src=SB_LIB_URL;s.integrity=SB_LIB_SRI;s.crossOrigin="anonymous";
s.onload=cb;s.onerror=()=>{
  CL.restoring=false;setStatus("Нет связи. Проверьте интернет и повторите вход.");render()
};
document.head.appendChild(s)}

function screenLocked(){
  return !!(CL.storageBlocked||((CL.url||CL.key||CL.owner)&&(!CL.verified||!CL.user||CL.owner!==CL.user.id)));
}
function setStatus(t){
  CL.status=t;
  for(const id of ["cloud-status","sync-head"]){
    const el=document.getElementById(id);if(el)el.textContent=t;
  }
}
// Этот флаг разрешает только попытку восстановления. Владелец всегда проверяется
// через auth.getUser(). Без галочки сохраняем прежний формат метки активности.
const ACTIVE_KEY="autoCalc_active";
function deviceMark(owner=CL.owner){return "remember-v1|"+CL.url+"|"+owner}
function resumeMode(){
  if(!CL.owner||!CL.url||CL.storageBlocked)return "";
  try{
    if(localStorage.getItem("autoCalc_owner")!==CL.owner)return "";
    const mark=localStorage.getItem(ACTIVE_KEY);
    if(mark===deviceMark())return "remember";
    const age=Date.now()-Number(mark);
    return mark&&age>=0&&age<IDLE_MS?"recent":""
  }catch(_){return ""}
}
function resumeCloud(){
  if(!CL.sb||CL.user||CL.authBusy||CL.loggingOut||CL.restoring||CL.storageBlocked)return;
  const mode=resumeMode();
  if(!mode){setStatus("Войдите, чтобы открыть склад");return}
  CL.restoring=true;CL.status="Проверяем вход…";render();
  return verifyOwner(CL.sb,++CL.epoch,false,mode==="remember")
}
function retryCloud(){
  if(CL.restoring||CL.authBusy||CL.loggingOut||CL.user)return;
  if(CL.sb)return resumeCloud();
  initCloud();render()
}
function activity(){
  if(!CL.user||screenLocked())return;
  const now=Date.now();
  if(CL.remembered){
    if(resumeMode()!=="remember"){lockScreen("Вход на устройстве изменился. Войдите снова.",false);return}
    lastActivity=now;return
  }
  if(lastActivity&&now-lastActivity>=IDLE_MS){lockScreen();return}
  lastActivity=now;
  clearTimeout(idleTimer);
  idleTimer=setTimeout(()=>{if(!CL.remembered&&CL.user)lockScreen()},IDLE_MS);
  try{localStorage.setItem(ACTIVE_KEY,String(now))}catch(_){}
}
function lockScreen(message="Заблокировано. Войдите для продолжения.",persist=true){
  if(!CL.url&&!CL.owner)return;
  rateRevision++;S.cbrBusy=false;S.preferences=false;
  copyInfo=null;copyRequest++;CL.epoch++;CL.user=null;CL.verified=false;CL.email="";CL.synced=false;
  CL.remembered=false;CL.restoring=false;lastActivity=0;clearTimeout(idleTimer);
  S.confirmAction=null;S.toast=null;S.carReceipts={};S.showReceipt=false;S.clientQuote=null;S.rateApply=null;
  if(persist)try{localStorage.removeItem(ACTIVE_KEY)}catch(_){
    message="Память устройства недоступна. Закройте доступ к устройству до повторного входа."
  }
  CL.status=message;render();
}
function hasDraft(){
  return !!(S.carName||S.entries.length||S.sellPrice||S.targetMarkup||S.display!=="0"||
    Object.values(S.carInfo||{}).some(Boolean)||S.editingCarId||S.sellingCarId);
}
function sessionUnavailable(error,remember){
  const temporary=error&&(error.name==="AuthRetryableFetchError"||error.status===0||
    error.status>=500||error.status===429||/fetch|timeout|network|load failed/i.test(error.message||""));
  if(temporary&&remember){
    lockScreen("Не удалось проверить вход. Проверьте интернет и повторите попытку.",false);
  }else lockScreen("Сессия не подтверждена. Войдите снова.")
}
async function verifyOwner(sb,epoch,explicit,remember=false){
  if(sb!==CL.sb||epoch!==CL.epoch)return;
  try{
    let response;
    try{response=await sb.auth.getUser()}
    catch(error){if(sb===CL.sb&&epoch===CL.epoch)sessionUnavailable(error,remember);return}
    const {data,error}=response;
    if(sb!==CL.sb||epoch!==CL.epoch)return;
    const user=data?.user;
    if(error||!user?.id){sessionUnavailable(error,remember);return}
    // Повторная проверка после сети нужна, если в другой вкладке успели нажать «Заблокировать».
    if(!explicit&&resumeMode()!==(remember?"remember":"recent")){
      lockScreen("Вход изменился. Войдите снова.",false);return
    }
    const owner=localStorage.getItem("autoCalc_owner");
    if((owner&&owner!==user.id)||(CL.owner&&CL.owner!==user.id)||CL.queue.some(op=>op.owner&&op.owner!==user.id)){
      lockScreen("Здесь есть данные другого владельца. Войдите под его учётной записью или откройте отдельный профиль браузера.");return
    }
    if(!owner&&(S.warehouse.length||hasDraft()||CL.queue.length)){
      if(!explicit){lockScreen("Войдите для привязки локальных данных.");return}
      if(!window.confirm("Привязать локальные данные к "+(user.email||"этому аккаунту")+" и синхронизировать склад?")){
        lockScreen("Привязка отменена. Данные сохранены на устройстве.");return
      }
    }
    localStorage.setItem("autoCalc_owner",user.id);
    if(explicit){
      // Доверие включается только после подтверждённого входа с отметкой на этом устройстве.
      localStorage.setItem(ACTIVE_KEY,remember?deviceMark(user.id):String(Date.now()))
    }
    clearTimeout(idleTimer);lastActivity=0;CL.restoring=false;CL.remembered=remember;
    CL.owner=user.id;CL.user=user;CL.verified=true;CL.epoch++;CL.email="";
    setStatus("Вход подтверждён");activity();render();fullSync();prefetchRates();
  }catch(_){if(epoch===CL.epoch)lockScreen("Не удалось проверить вход. Проверьте сеть и доступ к памяти устройства.")}
}
function initCloud(){
  if(CL.storageBlocked||!CL.url||!CL.key)return;
  CL.url=CL.url.replace(/\/+$/,"");
  if(!publicConfig(CL.url,CL.key)){
    CL.showSetup=true;setStatus("Проверьте адрес проекта и публичный ключ.");return
  }
  CL.restoring=!!resumeMode();
  if(CL.restoring)CL.status="Проверяем вход…";
  loadSbLib(()=>{
    try{
      const checking=CL.restoring;
      CL.restoring=false;
      const sb=CL.sb=window.supabase.createClient(CL.url,CL.key);
      sb.auth.onAuthStateChange((event,session)=>{
        if(sb!==CL.sb)return;
        if(event==="SIGNED_OUT"||((CL.user||CL.restoring)&&session?.user&&session.user.id!==CL.owner)){
          lockScreen("Сессия завершена. Войдите снова.");
        }
      });
      resumeCloud();
      if(checking&&!CL.restoring)render()
    }catch(_){CL.restoring=false;setStatus("Проверьте настройки проекта");render()}
  })
}
function cloudSaveCfg(){
  const url=document.getElementById("cl-url").value.trim().replace(/\/+$/,"");
  const key=document.getElementById("cl-key").value.trim();
  if(!publicConfig(url,key)){alert("Укажите HTTPS-адрес проекта Supabase и публичный ключ anon или publishable.");return}
  if(CL.owner&&CL.url&&CL.url!==url){alert("Проект уже привязан. Войдите в исходный проект.");return}
  try{localStorage.setItem("autoCalc_cloud",JSON.stringify({url,key}))}
  catch(_){alert("Не удалось записать настройки. Проверьте память устройства.");return}
  CL.url=url;CL.key=key;CL.showSetup=false;CL.epoch++;CL.verified=false;CL.user=null;
  initCloud();render()
}
function humanAuthError(m){m=String(m||"");
if(/load failed|failed to fetch|network|timeout|fetch/i.test(m))
return "нет связи с облаком. Проверь интернет (попробуй сменить Wi-Fi/LTE, выключить VPN) и нажми ещё раз — сервер мог «спать» и уже проснулся";
if(/invalid login credentials/i.test(m))return "неверная почта или пароль";
if(/email not confirmed/i.test(m))return "почта не подтверждена — найди письмо и перейди по ссылке";
if(/already registered/i.test(m))return "такая почта уже зарегистрирована — жми ВОЙТИ";
if(/at least 6 characters/i.test(m))return "пароль минимум 6 символов";
if(/rate limit|too many/i.test(m))return "слишком много попыток — подожди минуту";
return m||"проверь данные"}

async function cloudLogin(reg){
  const e=document.getElementById("cl-email"),p=document.getElementById("cl-pass");
  if(!e?.value.trim()||!p?.value){alert("Введите почту и пароль");return}
  if(!CL.sb){setStatus("Не удалось подключиться. Проверьте сеть и перезагрузите страницу.");return}
  if(CL.authBusy||CL.loggingOut||CL.restoring)return;
  const remember=document.getElementById("cl-remember")?.checked===true;
  const sb=CL.sb,epoch=++CL.epoch;
  CL.authBusy=true;setStatus("Проверяем вход…");
  try{
    const cred={email:e.value.trim(),password:p.value};p.value="";
    const {data,error}=await (reg?sb.auth.signUp(cred):sb.auth.signInWithPassword(cred));
    if(epoch!==CL.epoch)return;
    if(error)throw error;
    if(!data?.session){setStatus("Подтвердите почту и войдите");return}
    await verifyOwner(sb,epoch,true,remember);
  }catch(err){if(epoch===CL.epoch)setStatus(humanAuthError(err?.message))}
  finally{CL.authBusy=false}
}
async function diagCloud(){
setStatus("проверка связи...");
const t0=Date.now();
try{
const r=await fetch(CL.url+"/auth/v1/health",{headers:{apikey:CL.key},signal:AbortSignal.timeout(15000)});
const ms=Date.now()-t0;
if(r.ok){setStatus("связь ок");
alert("✅ Связь с облаком есть (ответ за "+(ms/1000).toFixed(1)+" сек).\nЕсли вход не проходит — дело в почте или пароле, а не в сети.")}
else{setStatus("ошибка "+r.status);
alert("⚠️ Сервер отвечает, но с ошибкой "+r.status+". Подожди пару минут и попробуй снова.")}
}catch(e){const ms=Date.now()-t0;setStatus("нет связи");
alert("❌ Запрос до облака не дошёл"+(ms>14000?" (ждали 15 сек — не дождались)":"")+".\nСкорее всего, сеть блокирует доступ: попробуй переключить Wi-Fi ↔ мобильный интернет или выключить VPN, затем нажми проверку ещё раз.")}}

// Выход: СНАЧАЛА сливаем накопленную очередь в облако текущего аккаунта (пока ещё авторизованы),
// иначе afterAuth при входе другого аккаунта сотрёт несинхронизированные правки → потеря данных.
function cancelCloudSetup(){
  if(CL.owner||CL.authBusy||CL.loggingOut||CL.storageBlocked)return;
  try{localStorage.removeItem("autoCalc_cloud")}catch(_){return}
  CL.epoch++;CL.url="";CL.key="";CL.sb=null;CL.user=null;CL.verified=false;CL.showSetup=false;
  render()
}
function cloudLogout(){
  if(screenLocked())return;
  if(CL.queue.length||CL.syncing||!CL.synced||storageErrors.size||hasDraft()){
    showConfirm("Есть черновик, открытая правка или неподтверждённые изменения. Заблокировать экран с сохранением данных на этом устройстве?",()=>lockScreen(),null,{yes:"ЗАБЛОКИРОВАТЬ"});
    return
  }
  showConfirm("Выйти и убрать подтверждённую копию склада с устройства? В облаке она останется.",async()=>{
    if(CL.queue.length||!CL.synced||CL.syncing||hasDraft()||storageErrors.size)return;
    CL.loggingOut=true;lockScreen("Выходим…");
    try{
      const {error}=await CL.sb.auth.signOut({scope:"local"});
      if(error)throw error;
      // Другая вкладка могла создать черновик или очередь во время выхода.
      const saved=JSON.parse(localStorage.getItem("autoCalc_draft")||"{}");
      if(JSON.parse(localStorage.getItem("autoCalc_queue")||"[]").length||
         JSON.stringify(S.warehouse)!==localStorage.getItem("autoCalc_wh")||
         saved.entries?.length||saved.sellPrice||saved.targetMarkup||saved.carName||
         (saved.display&&saved.display!=="0")||Object.values(saved.carInfo||{}).some(Boolean)||
         CL.owner!==localStorage.getItem("autoCalc_owner")){
        setStatus("Данные на устройстве изменились. Копия сохранена для владельца.");return
      }
      for(const key of ["wh","draft","queue","bases","owner"])localStorage.removeItem("autoCalc_"+key);
      window.location.reload();
    }catch(_){setStatus("Выход не подтверждён. Экран заблокирован.")}
    finally{CL.loggingOut=false}
  });
}

// При записи сравниваем ровно ту версию, которую клиент видел при чтении.
// Очередь старых клиентов без известной версии не получает права на замену.
function tsKey(s){return s&&isFinite(Date.parse(s))?new Date(s).toISOString():""}
function nextTime(previous){return new Date(Math.max(Date.now(),(Date.parse(previous)||0)+1)).toISOString()}
function touch(car){if(car)car.updatedAt=nextTime(car.updatedAt)}
function opId(op){return op?.t==="u"?op.car?.id:op?.id}
function opFor(id){return CL.queue.find(op=>opId(op)===id)}
function qOp(op){
  if(!CL.url||screenLocked())return;
  const id=opId(op),old=opFor(id);
  op.base=old?old.base:CL.bases.get(id)?.rev;
  op.owner=CL.owner;
  CL.localRev++;CL.synced=false;
  CL.queue=CL.queue.filter(q=>opId(q)!==id);
  CL.queue.push(op);CL.conflicts.delete(id);
  saveQueue();setStatus(navigator.onLine?"Ожидает подтверждения":"Нет сети · изменения в очереди");
  if(CL.syncing)CL.pendingFullSync=true;
  else if(!CL.scheduled){
    CL.scheduled=true;queueMicrotask(()=>{CL.scheduled=false;fullSync()})
  }
}
function cloudUpsert(car){qOp({t:"u",car:JSON.parse(JSON.stringify(car))})}
function cloudDelete(id){qOp({t:"d",id,ts:new Date().toISOString()})}
function asCard(row){
  if(!row||row.data.deletedAt)return null;
  const car=normalizeCar(row.data);
  if(!car||car.entries.length!==row.data.entries.length)throw Error("bad-row");
  return car
}
function equivalent(a,b){
  if(!a||!b)return !a&&!b;
  return JSON.stringify(normalizeCar(a))===JSON.stringify(normalizeCar(b))
}
function rememberRow(id,row){
  if(row)CL.bases.set(id,{rev:row.updated_at,stamp:tsKey(row.data.updatedAt||row.data.deletedAt||row.data.date)});
  else CL.bases.delete(id);
}
function setLocal(id,car){
  const i=S.warehouse.findIndex(c=>c.id===id);
  if(i>=0){if(car)S.warehouse[i]=car;else S.warehouse.splice(i,1)}
  else if(car)S.warehouse.push(car);
  // Не оставлять устаревшие подтверждения и отмену поверх загруженной версии.
  if(S.confirmAction){S.confirmAction=null;renderConfirm()}
  hideToast();delete S.carReceipts[id]
}
async function readRows(sb,owner){
  const {data,error,count}=await sb.from("cars").select("id,data,updated_at",{count:"exact"}).eq("user_id",owner);
  if(error)throw error;
  if(!Array.isArray(data)||count!==data.length)throw Error("partial");
  const rows=new Map();
  for(const row of data){
    if(!row?.data||!safeId(row.id)||row.id!==row.data.id||!tsKey(row.updated_at)||rows.has(row.id))throw Error("bad-row");
    asCard(row);rows.set(row.id,row)
  }
  return rows
}
async function writeRow(sb,owner,op){
  const id=opId(op),stamp=nextTime(op.base);
  const updated_at=stamp.replace("Z",String(Math.floor(Math.random()*1000)).padStart(3,"0")+"Z");
  const data=op.t==="u"?op.car:{id,deletedAt:op.ts,updatedAt:op.ts};
  const table=sb.from("cars");
  const write=op.base?
    table.update({data,updated_at}).eq("user_id",owner).eq("id",id).eq("updated_at",op.base):
    table.insert({id,user_id:owner,data,updated_at});
  const result=await write.select("id,updated_at,data");
  if(result.error)throw result.error;
  const row=result.data?.[0];
  if(result.data?.length!==1||!row||row.id!==id||!tsKey(row.updated_at)||!row.data||
    row.data.id!==id||!!row.data.deletedAt!==(op.t==="d")||!equivalent(asCard(row),op.car))throw Error("changed");
  return row
}
function syncError(err){
  if(err?.code==="23505"||err?.message==="changed")return "Версия изменилась во время записи. Повторите сверку.";
  if(err?.code==="42501"||err?.status===403)return "Нет прав на запись. Проверьте владельца и доступ.";
  if(err?.message==="partial")return "Получена только часть склада. Запись остановлена.";
  if(err?.message==="bad-row")return "Повреждённая карточка. Запись остановлена.";
  if(err?.message==="store")return "Не удалось записать на устройство.";
  return "Нет подтверждения от сервера. Повторите синхронизацию."
}
// Старый клиент мог сохранить карточку, не зная об архиве смет.
// При потере или расхождении версий оставляем выбор владельцу.
function keepsOffers(before,after){
  return !before?.offers?.length||before.offers.every((o,i)=>
    JSON.stringify(o)===JSON.stringify(after?.offers?.[i]))
}
async function fullSync(){
  if(!CL.sb||!CL.user||screenLocked())return;
  if(_whBlockOverwrite){setStatus("Склад не прочитан. Синхронизация остановлена.");return}
  if(!navigator.onLine){setStatus("Нет сети · данные на устройстве");return}
  if(CL.syncing){CL.pendingFullSync=true;return}
  CL.syncing=true;CL.synced=false;CL.pendingFullSync=false;
  const sb=CL.sb,owner=CL.user.id,epoch=CL.epoch,rev=CL.localRev;
  const active=()=>CL.sb===sb&&CL.epoch===epoch&&CL.user?.id===owner&&!screenLocked();
  setStatus("Сверяем склад…");
  try{
    const rows=await readRows(sb,owner);
    if(!active()||rev!==CL.localRev)return;
    const local=new Map(S.warehouse.map(c=>[c.id,c]));
    const all=new Set([...local.keys(),...rows.keys(),...CL.queue.map(opId)]);
    const writes=[];
    CL.conflicts.clear();
    for(const id of all){
      const row=rows.get(id),remote=asCard(row),card=local.get(id),base=CL.bases.get(id);
      let op=opFor(id);
      if(op?.owner&&op.owner!==owner)throw Error("bad-row");
      // Сбой между сохранением карточки и записью очереди. Ничего не отправляем вслепую.
      if(op&&(!equivalent(card,op.car)||(op.t==="d"&&card))){
        CL.conflicts.set(id,{row,card,op});continue
      }
      if(equivalent(remote,card)){
        rememberRow(id,row);
        CL.queue=CL.queue.filter(q=>opId(q)!==id);
        continue
      }
      if(!op&&card&&row&&!keepsOffers(card,remote)){
        CL.conflicts.set(id,{row,card,op});continue
      }
      if(!op&&(!card||(base&&base.stamp===tsKey(card.updatedAt)&&row))){
        setLocal(id,remote);rememberRow(id,row);continue
      }
      if(!op){
        op={t:"u",owner,car:JSON.parse(JSON.stringify(card)),base:base?.rev};
        CL.queue.push(op)
      }
      if((op.base||null)!==(row?.updated_at||null)){
        CL.conflicts.set(id,{row,card,op});continue
      }
      writes.push(op)
    }
    S.warehouse.sort((a,b)=>b.date.localeCompare(a.date));
    if(!saveWH()||!saveQueue())throw Error("store");
    for(const op of writes){
      if(!active()||rev!==CL.localRev)return;
      const id=opId(op),confirmed=await writeRow(sb,owner,op);
      if(!active())return;
      rememberRow(id,confirmed);
      const current=opFor(id);
      if(current===op)CL.queue=CL.queue.filter(q=>q!==op);
      else if(current)current.base=confirmed.updated_at;
      if(!saveQueue())throw Error("store");
      if(rev!==CL.localRev)return
    }
    CL.synced=!CL.queue.length&&!CL.conflicts.size&&!storageErrors.size;
    setStatus(CL.conflicts.size?"Требуется выбор версии · "+CL.conflicts.size:
      CL.synced?"Синхронизировано ✓":"Есть неподтверждённые изменения");
  }catch(err){
    if(active()){
      if(err?.status===401||err?.code==="PGRST301")lockScreen("Войдите снова");
      else setStatus(syncError(err))
    }
  }finally{
    CL.syncing=false;
    if(active()){
      if(CL.conflicts.size)S.preferences=true;
      if(CL.synced)checkCopies(true);
      // Не сбрасывать фокус во время набора.
      if(!/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)||CL.conflicts.size)render();
      else document.activeElement.addEventListener("blur",()=>setTimeout(()=>{if(!/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName))render()},100),{once:true});
    }
    if(CL.pendingFullSync)fullSync();
  }
}
function versionLabel(car){
  if(!car)return "удалено или отсутствует";
  const states={stock:"склад",sold:"продано",estimate:"прикидка",transit:"в пути"};
  return car.name+" · "+states[car.status]+" · "+(priced(car)?fmt(carCost(car))+" ₽":"проверьте курсы")+
    (car.status==="sold"?" · продажа "+fmt(carSellRub(car))+" ₽":car.askPrice?" · цена "+fmt(Number(car.askPrice))+" ₽":"")+
    (car.offers?.length?" · предложений "+car.offers.length+" · последнее "+offerMoney(car.offers.at(-1).cents):" · без предложений")+
    " · "+histDate(car.updatedAt)
}
function resolveVersion(id,useLocal){
  const conflict=CL.conflicts.get(id);
  if(!conflict||CL.syncing||screenLocked())return;
  const {row,card,op}=conflict;
  const remote=asCard(row);
  const warning=(useLocal?keepsOffers(remote,card):keepsOffers(card,remote))?"":" В выбранной версии отсутствуют сохранённые предложения. При замене они будут потеряны.";
  showConfirm((useLocal?"Заменить версию в облаке локальной? Перед записью проверим версию ещё раз.":"Принять версию облака и отменить локальные изменения этой карточки?")+warning,()=>{
    if(CL.syncing||CL.conflicts.get(id)!==conflict||screenLocked()||opFor(id)!==op)return;
    CL.localRev++;
    if(useLocal){
      const retry=card?{t:"u",car:JSON.parse(JSON.stringify(card))}:{t:"d",id,ts:new Date().toISOString()};
      retry.owner=CL.owner;retry.base=row?.updated_at;
      CL.queue=CL.queue.filter(q=>opId(q)!==id);CL.queue.push(retry);
    }else{
      setLocal(id,asCard(row));
      if(!saveWH()){setLocal(id,card);return}
      rememberRow(id,row);CL.queue=CL.queue.filter(q=>opId(q)!==id);
    }
    CL.conflicts.delete(id);saveQueue();render();fullSync()
  })
}
function conflictHTML(){
  return [...CL.conflicts].map(([id,x])=>`<div class="sync-choice">
    <strong>Две версии карточки</strong>
    <p>На устройстве · ${esc(versionLabel(x.card))}</p>
    <p>В облаке · ${esc(versionLabel(asCard(x.row)))}</p>
    <div class="backup-row">
    <button class="backup-btn" onclick="resolveVersion('${esc(id)}',true)">Оставить местную</button>
    <button class="backup-btn" onclick="resolveVersion('${esc(id)}',false)">Принять облачную</button></div></div>`).join("")
}
window.addEventListener("online",()=>{
  if(!CL.user&&resumeMode()==="remember")retryCloud();
  else fullSync()
});
window.addEventListener("offline",()=>{if(CL.user){setStatus("Нет сети · данные на устройстве");drawCopyStatus()}});
window.addEventListener("storage",e=>{
  if(!CL.user&&!CL.restoring&&!CL.authBusy)return;
  if(e.key===null||(e.key==="autoCalc_owner"&&e.newValue!==CL.owner)||
    (e.key===ACTIVE_KEY&&(!e.newValue||(CL.user&&CL.remembered!==(e.newValue===deviceMark()))))){
    lockScreen("Сессия изменена на другом экране.",false)
  }
});

// Последнее подтверждение от каждого получателя. В браузере не храним ключи Google или данные копий.
let copyInfo=null,copyRequest=0;
function copyRows(d){
  const now=Date.parse(d?.now), age=t=>(now-Date.parse(t))/60000;
  const valid=t=>Number.isFinite(age(t))&&age(t)>=-1;
  const date=t=>new Date(t).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
  const out=[],add=(label,value,level="ok")=>out.push({label,value,level});
  if(!Number.isFinite(now)){add("Статус копий","Не удалось проверить","bad");return out}
  const sheets="Google Sheets";
  if(!d.connected)add(sheets,"Нет подключения","bad");
  else if(d.ok===false)add(sheets,"Ошибка выгрузки","bad");
  else if(!valid(d.verified)||!valid(d.written))add(sheets,"Ждём первую сверку","wait");
  else if(age(d.verified)>20)add(sheets,"Нет связи с "+date(d.verified),"bad");
  else if(!valid(d.exported)||age(d.exported)>1560)add(sheets,"Проверьте журнал выгрузки","bad");
  else if(d.pending)add(sheets,"Есть изменения в очереди","wait");
  else add(sheets,"Сверено "+date(d.verified));
  const day=d.snapshot+"T00:10:00Z";
  if(!valid(day)||age(day)>26*60)add("Снимок базы","Нет свежего снимка","bad");
  else add("Снимок базы",String(d.snapshot).split("-").reverse().join("."));
  if(!d.configured)add("Архив на Диске","Не подключён","wait");
  else if(!valid(d.backup))add("Архив на Диске","Ещё не подтверждён","bad");
  else if(age(d.backup)>28*60)add("Архив на Диске","Устарел · "+date(d.backup),"bad");
  else add("Архив на Диске",date(d.backup));
  return out
}
function copyState(){
  if(!CL.user||screenLocked())return [];
  if(!navigator.onLine)return [{label:"Статус копий",value:"Нет сети",level:"wait"}];
  if(!copyInfo||copyInfo.user!==CL.user.id||copyInfo.epoch!==CL.epoch)return [{label:"Статус копий",value:"Проверяем…",level:"wait"}];
  if(Date.now()-copyInfo.time>12*60000)return [{label:"Статус копий",value:"Сведения устарели",level:"bad"}];
  return copyRows(copyInfo.data)
}
function copyAlert(){
  return copyState().some(x=>x.level==="bad")?"Проверить копии":""
}
function copyHTML(){
  const rows=copyState();
  if(!rows.length)return "";
  return '<div class="copy-times">Резервные копии · МСК</div>'+
    rows.map(r=>'<div class="copy-line '+r.level+'"><span>'+esc(r.label)+'</span><strong>'+esc(r.value)+'</strong></div>').join("")+
    (!CL.synced||CL.queue.length||CL.conflicts.size?'<p>Изменения на устройстве ещё не подтверждены облаком.</p>':'')
}
function drawCopyStatus(){
  if(!CL.user||screenLocked())return;
  const panel=document.getElementById("copy-status"),warning=document.getElementById("copy-warning");
  if(panel)panel.innerHTML=copyHTML();
  if(warning){warning.textContent=copyAlert();warning.hidden=!warning.textContent}
}
async function checkCopies(force=false){
  if(!CL.user||screenLocked()||document.hidden||typeof CL.sb?.rpc!=="function")return;
  if(!navigator.onLine){drawCopyStatus();return}
  const epoch=CL.epoch,user=CL.user.id,sb=CL.sb;
  if(!force&&copyInfo?.user===user&&copyInfo.epoch===epoch&&Date.now()-copyInfo.time<60000)return;
  const request=++copyRequest;
  let data=null,timer;
  try{
    const reply=await Promise.race([sb.rpc("avtocalc_copy_status"),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("timeout")),12000)})]);
    if(!reply.error&&reply.data)data=reply.data
  }catch{}finally{clearTimeout(timer)}
  if(request!==copyRequest||sb!==CL.sb||epoch!==CL.epoch||CL.user?.id!==user||screenLocked())return;
  copyInfo={epoch,user,data,time:Date.now()};drawCopyStatus()
}
window.setInterval?.(()=>checkCopies(),5*60*1000);
function cloudBoxHTML(){
const configured=!!(CL.url&&CL.key);
let inner="";
if(!configured||CL.showSetup){
inner=`<div style="color:var(--t3);font-size:10px;line-height:1.5;margin-bottom:10px">Вставь два значения из Supabase (Settings → API):</div>
<label class="edit-lbl">PROJECT URL</label>
<input type="text" class="wh-sell-input" id="cl-url" placeholder="https://xxxx.supabase.co" value="${esc(CL.url)}">
<label class="edit-lbl">ANON PUBLIC KEY</label>
<input type="text" class="wh-sell-input" id="cl-key" placeholder="sb_publishable_… или eyJ…" autocomplete="off">
<div style="display:flex;gap:8px">
<div class="btn-action btn-blue" style="flex:1;margin:0;font-size:11px;padding:10px 0" onclick="cloudSaveCfg()">💾 СОХРАНИТЬ</div>
${configured?`<div class="btn-action btn-outline" style="flex:0 0 auto;margin:0;padding:10px 14px;font-size:11px" onclick="CL.showSetup=false;render()">✕</div>`:""}
</div>`;
}else if(!CL.user&&CL.restoring){
inner=`<button type="button" class="auth-retry" onclick="lockScreen('Введите почту и пароль.')">Войти вручную</button>`
}else if(!CL.user){
inner=`${resumeMode()==="remember"?`<button type="button" class="auth-retry" onclick="retryCloud()">Повторить проверку входа</button>`:""}
<form class="login-form" onsubmit="event.preventDefault();cloudLogin(false)">
<input type="email" class="wh-sell-input" autocomplete="username" autocapitalize="none" spellcheck="false" aria-label="Почта" id="cl-email" placeholder="Почта" value="${esc(CL.email)}" oninput="CL.email=this.value">
<input type="password" class="wh-sell-input" id="cl-pass" placeholder="Пароль" aria-label="Пароль" autocomplete="current-password">
<label class="remember-device"><input type="checkbox" id="cl-remember" autocomplete="off" aria-describedby="remember-hint">
  <span>Запомнить меня на этом устройстве</span></label>
<small id="remember-hint">Только для личного устройства. Любой, кто его разблокирует, сможет открыть склад.</small>
<div class="login-actions">
  <button type="submit" class="solid">Войти</button>
  <button type="button" onclick="cloudLogin(true)">Регистрация</button>
</div></form>
<div class="backup-btn" onclick="diagCloud()">🩺 ПРОВЕРИТЬ СВЯЗЬ С ОБЛАКОМ</div>
${!CL.owner?`<button class="backup-btn" onclick="CL.showSetup=true;render()">Проверить настройки</button><button class="backup-btn" onclick="cancelCloudSetup()">Отменить подключение</button>`:""}`;
}else{
inner=`<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
<div><div style="color:var(--ok2);font-size:11px;font-weight:600">✓ ${esc((CL.user.email||""))}</div>
<div style="color:var(--t4);font-size:9px;margin-top:2px" id="cloud-status">${esc(CL.status)}</div></div>
<div class="backup-btn" style="flex:0 0 auto;padding:8px 12px" onclick="cloudLogout()">ВЫЙТИ</div></div>
${CL.remembered?`<p class="remember-info">Вход на этом устройстве запомнен. Чтобы снова запрашивать пароль, нажмите «Заблокировать» или «Выйти».</p>`:""}
<div id="copy-status" class="copy-status" role="status">${copyHTML()}</div>
${conflictHTML()}<div class="backup-btn" onclick="fullSync()">🔄 СИНХРОНИЗИРОВАТЬ СЕЙЧАС</div>`;
}
return `<div class="coll-box"><div class="coll-header" style="cursor:default"><span>☁️ Облако ${CL.user?"— подключено":configured?"— войди":"— не настроено"}</span></div>
<div class="coll-body" id="cloud-box">${!CL.user?`<p class="lock-status" role="status" id="cloud-status">${esc(CL.status)}</p>`:""}${inner}</div></div>`}
function renderCloudBox(){render()}

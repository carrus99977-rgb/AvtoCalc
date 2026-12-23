// ===== РЕНДЕР И ЗАПУСК =====
function render(){if(typeof Showroom!=="undefined")Showroom.guard();renderConfirm();renderToast();
const app=document.getElementById("app");
if(typeof Desk!=="undefined") Desk.layout();
if(screenLocked()){
  app.innerHTML=`<section class="lock-panel"><h1>AvtoCalc</h1>
    <p>Финансовые данные скрыты</p>${CL.storageBlocked?esc(CL.status):cloudBoxHTML()}</section>`;
  return
}
const bar=CL.user?`<div class="sync-head">
<button id="sync-head" onclick="togglePreferences(true)">${esc(CL.status)}</button>
<button id="copy-warning" onclick="togglePreferences(true)" ${copyAlert()?"":"hidden"}>${esc(copyAlert())}</button>
<button onclick="lockScreen()">Заблокировать</button></div>`:"";
app.innerHTML=typeof Desk!=="undefined"&&Desk.active()?Desk.view(bar):bar+calcHTML()+inventoryHTML()+statsHTML();
for(const el of app.querySelectorAll?.('div[onclick],span[onclick]')||[]){
  if(!el.getAttribute("onclick")||el.getAttribute("onclick").startsWith("event.stopPropagation()")||el.querySelector("input,button,select"))continue;
  el.setAttribute("role","button");el.tabIndex=0;
}
}

// Физическая клавиатура на десктопе для калькулятора
window.addEventListener("keydown",e=>{
if(document.querySelector?.("dialog.ap-cloud[open]"))return;
if(screenLocked()||S.confirmAction)return;
const t=e.target;
if(t&&(t.tagName==="INPUT"||t.tagName==="TEXTAREA"||t.tagName==="SELECT"||t.isContentEditable))return;
if(e.metaKey||e.ctrlKey||e.altKey)return;
if((e.key==="Enter"||e.key===" ")&&t?.getAttribute?.("role")==="button"){e.preventDefault();t.click();return}
if(typeof Desk!=="undefined"&&Desk.active()&&!document.getElementById("calc-display"))return;
if(e.key>="0"&&e.key<="9"){digit(e.key);e.preventDefault()}
else if(e.key==="."||e.key===","){digit(".");e.preventDefault()}
else if(e.key==="Backspace"){bsp();e.preventDefault()}
else if(e.key==="Escape"){clr();e.preventDefault()}});

for(const event of ["pointerdown","keydown","input","touchstart"])window.addEventListener(event,activity,{capture:true,passive:true});
function onVisibility(){
  document.body.classList.toggle("private-screen",!!(CL.url&&document.hidden));
  if(document.hidden)return;
  if(CL.user&&CL.remembered&&resumeMode()!=="remember"){
    lockScreen("Вход изменился. Войдите снова.",false);return
  }
  if(CL.user&&Date.now()-lastActivity>=IDLE_MS){
    if(!CL.remembered){lockScreen();return}
    // После долгого отсутствия проверяем владельца до показа данных.
    // Черновик и открытые формы остаются в памяти при успешном возврате.
    CL.user=null;CL.verified=false;CL.remembered=false;CL.synced=false;
    resumeCloud();
    if(!CL.restoring)lockScreen("Войдите снова.",false);
    return
  }
  checkCopies()
}
window.addEventListener("pageshow",event=>{
  if(event.persisted&&!CL.user&&resumeMode()==="remember")retryCloud();
  onVisibility()
});
window.addEventListener("pagehide",()=>{
  // В кэш навигации уходит закрытый экран. Доверенный вход проверяем заново при возврате.
  if(CL.user||CL.restoring||CL.authBusy)lockScreen("Финансовые данные скрыты.",resumeMode()!=="remember")
});
document.addEventListener("visibilitychange",onVisibility);
window.addEventListener("online",()=>{prefetchRates()});
window.addEventListener("focus",()=>{drawRateHints()});
loadAll();
initCloud();
render();
// напоминание при открытии: машины «в пути» старше недели — спросить «пришла?» (задержка, чтоб UI успел)
setTimeout(()=>{try{if(!screenLocked())checkTransitReminders()}catch(e){}},600);
// тихий прогрев курсов (ЦБ + рынок): кнопки будут срабатывать мгновенно
setTimeout(()=>{try{prefetchRates()}catch(e){}},1200);

if("serviceWorker" in navigator){
  window.addEventListener("load",()=>{
    navigator.serviceWorker.register("sw.js").catch(()=>{});
  });
}

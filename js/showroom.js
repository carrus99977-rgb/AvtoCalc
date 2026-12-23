// No inventory export. Display settings live separately from warehouse records.
const Showroom=(()=>{
 const site="https://avto-calc.vercel.app/showroom/";
 const statuses=["В наличии","В пути","В резерве","Под заказ"];
 const columns="id,model,cabin,vin_end,linked,listed,manual_price,manual_status,revision,position";
 let dialog,session,rows=[],revision=0,pending=false;
 const money=n=>n==null?"По запросу":Number(n).toLocaleString("ru-RU")+" ₽";
 const describe=r=>[r.model,r.cabin&&("салон • "+r.cabin.toLowerCase()),r.vin_end&&"…"+r.vin_end].filter(Boolean).join(" · ");
 const siteLinks=()=>`<a href="/showroom/" onclick="Showroom.visit(event)">Каталог</a><a href="/showroom/#hall" onclick="Showroom.visit(event)">Зал</a>`;
 let opening=false,invitations=[],tab="cars",created=null;
 async function manage(action,params={}){
   if(!authenticated())throw Error("login");
   const epoch=CL.epoch;
   const {data,error}=await CL.sb.rpc("ap_invites",{p_action:action,...params});
   if(error||!data||epoch!==CL.epoch||!authenticated())throw Error("access");
   return data
 }
 async function visit(event){
   if(event.defaultPrevented||event.button>0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
   event.preventDefault();
   if(!authenticated()){open();return}
   if(opening)return;
   const link=event.currentTarget,hash=link.hash;
   opening=true;link.setAttribute("aria-busy","true");
   try{
     const {code}=await manage("preview");
     if(!/^[0-9a-f]{64}$/.test(code))throw Error("preview");
     sessionStorage.setItem("ap-visit",JSON.stringify({time:Date.now(),hash,code}));
     location.assign("/showroom/"+hash)
   }catch{
     if(authenticated())window.alert("Не удалось открыть зал. Проверьте подключение, вход владельца и доступ к памяти браузера.")
   }finally{opening=false;link.removeAttribute("aria-busy")}
 }
 const authenticated=()=>CL.sb&&CL.user&&CL.verified&&!screenLocked();
 function guard(){
   if(dialog?.open&&(screenLocked()||session!==CL.epoch))end()
 }
 function end(){
   revision++;rows=[];invitations=[];created=null;tab='cars';pending=false;session=null;
   if(dialog){dialog.close();dialog.remove();dialog=null}
 }
 const inside=id=>dialog.querySelector("#ap-"+id);
 const current=n=>!!dialog?.open&&revision===n&&session===CL.epoch&&!screenLocked();
 function open(){
   if(screenLocked()||dialog?.open)return;
   session=CL.epoch;
   dialog=document.createElement("dialog");dialog.className="ap-cloud";dialog.setAttribute("aria-labelledby","ap-title");
   dialog.innerHTML=`<div class="ap-top"><div><small>Виртуальный шоурум</small><h2 id="ap-title">АВТОПИЛОТ</h2></div>
    <button data-ap="close" aria-label="Закрыть" autofocus>×</button></div>
    <div class="ap-content"><div class="ap-actions">${siteLinks()}<button data-ap="invite" id="ap-invite" hidden>Пригласить клиента</button></div>
    <div class="ap-tabs" id="ap-tabs" hidden><button data-ap="cars">Автомобили</button><button data-ap="history">Приглашения</button></div>
    <p id="ap-note" role="status"></p><div id="ap-rows"></div></div>`;
   document.body.append(dialog);
   dialog.addEventListener("close",e=>{if(dialog===e.target)end()});
   dialog.addEventListener("click",click);
   dialog.addEventListener("submit",save);
   dialog.showModal();refresh()
 }
 function markTab(name){
   tab=name;
   dialog.querySelectorAll?.("#ap-tabs button").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.ap===name)));
 }
 function list(){
   markTab("cars");
   const renderRow=(r,i)=>{
     const c=r.publicCard;
     const state=!r.listed?"Скрыт":c?c.status:r.linked?"Нет на витрине":r.manual_status;
     const amount=c?money(c.price):r.linked?"":money(r.manual_price);
     return `<article class="ap-unit" data-i="${i}"><div class="ap-auto"><strong>${esc(r.model)}</strong>
     <small>${esc([r.cabin&&"Салон • "+r.cabin,r.vin_end&&"…"+r.vin_end].filter(Boolean).join(" · "))}</small>
     <div><b>${esc(state)}</b> ${esc(amount)}</div>
     ${r.linked?'<small>Цена и статус из AvtoCalc</small>':""}</div>
     <div class="ap-options">${r.linked?"":'<button data-ap="edit">Изменить</button>'}
     <button data-ap="toggle">${r.listed?"Скрыть":"Вернуть"}</button></div></article>`
   };
   inside("rows").innerHTML=rows.map(renderRow).join("");
 }
 async function refresh(message=""){
   const stamp=++revision;
   const n=inside("note");
   if(!authenticated()){
     n.textContent="Войдите в облако AvtoCalc под учётной записью владельца, чтобы просматривать зал и выдавать приглашения.";
     return
   }
   pending=true;n.textContent="Проверяем витрину…";inside("rows").replaceChildren();
   try{
    const [result,online]=await Promise.all([
      CL.sb.from("ap_listings").select(columns).order("position"),
      manage("overview")
    ]);
    if(!current(stamp))return;
    if(result.error||!Array.isArray(result.data)||!Array.isArray(online.cars)||!Array.isArray(online.invites))throw Error();
    rows=result.data.map(row=>({...row,publicCard:online.cars.find(c=>c.id===row.id)}));
    invitations=online.invites;
    inside("invite").hidden=inside("tabs").hidden=!rows.length;
    if(tab==="history"){historyList(message);return}
    const count=rows.filter(r=>r.publicCard).length;
    n.textContent=rows.length?[message,"На витрине "+count+" из "+rows.length].filter(Boolean).join(" · "):"Управление доступно только владельцу шоурума.";
    list()
   }catch{
    if(current(stamp)){n.innerHTML='Не удалось проверить витрину. <button data-ap="again">Обновить</button>'}
   }finally{if(current(stamp))pending=false}
 }
 function edit(i){
   const r=rows[i];
   if(!r||r.linked)return;
   const box=inside("rows");
   box.innerHTML=`<form data-i="${i}"><h3>${esc(describe(r))}</h3>
    <label>Статус<select name="status">${statuses.map(s=>`<option ${s===r.manual_status?"selected":""}>${s}</option>`).join("")}</select></label>
    <label>Цена для клиента, ₽<input name="price" inputmode="numeric" value="${r.manual_price??""}" placeholder="По запросу" maxlength="16"></label>
    <small>Оставьте поле пустым для цены по запросу. Меняется только карточка на витрине.</small>
    <div class="ap-options"><button type="button" data-ap="cancel">Отмена</button><button type="submit" class="ap-primary">Сохранить</button></div></form>`;
   inside("note").textContent="Редактирование карточки"
 }
 async function save(event){
   if(event.target.id==="ap-generate"){
     event.preventDefault();return generate(event.target)
   }
   event.preventDefault();
   const form=event.target,r=rows[+form.dataset.i];
   if(!r||r.linked||pending)return;
   const amount=form.elements.price.value.replace(/\s/g,""),status=form.elements.status.value;
   if((amount&&!/^[1-9]\d{0,11}$/.test(amount))||!statuses.includes(status)){
     inside("note").textContent="Введите целую цену в рублях или оставьте поле пустым.";return
   }
   await update(r,{manual_price:amount?Number(amount):null,manual_status:status},"Карточка сохранена")
 }
 async function update(row,change,message){
   const stamp=revision;
   if(!current(stamp)||!authenticated()||pending)return;
   pending=true;
   inside("note").textContent="Сохраняем…";
   try{
     const result=await CL.sb.from("ap_listings").update({...change,revision:row.revision+1}).eq("id",row.id)
       .eq("revision",row.revision).select("id");
     if(!current(stamp))return;
     if(result.error)throw Error();
     await refresh(result.data?.length===1?message:"Запись изменилась на другом устройстве. Проверьте её ещё раз")
   }catch{
     if(current(stamp)){
        inside("note").innerHTML='Не удалось подтвердить запись. <button data-ap="again">Проверить</button>';
        pending=false
     }
   }
 }
 const fmt=value=>value?new Date(value).toLocaleString('ru-RU',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}):'';
 function formInvite(){
   markTab("new");created=null;
   const cars=rows.filter(r=>r.publicCard);
   inside("note").textContent="Ссылка закрепится за первым браузером после входа клиента.";
   inside("rows").innerHTML=`<form id="ap-generate">
    <h3>Пригласить клиента</h3>
    <label>Пометка для себя<input maxlength="60" name="label" placeholder="Например, встреча в пятницу" autocomplete="off"></label>
    <label>Срок с момента создания<select name="hours">
     <option value="3">3 часа</option><option value="24" selected>24 часа</option>
     <option value="72">3 дня</option><option value="168">7 дней</option><option value="0">Бессрочно</option>
    </select></label>
    <fieldset><legend>Что показывать</legend>
     <label><input type="radio" name="scope" value="all" checked>Весь шоурум</label>
     <small>Включая автомобили, которые появятся позже.</small>
     <label><input type="radio" name="scope" value="selected">Только выбранные машины</label>
     <div class="ap-selection">${cars.map(r=>`<label><input type="checkbox" name="car" value="${esc(r.id)}">${esc(describe(r))}</label>`).join("")}</div>
    </fieldset>
    <div class="ap-options"><button type="button" data-ap="cars">Отмена</button><button type="submit" class="ap-primary" ${cars.length?"":"disabled"}>Создать ссылку</button></div>
    <small role="status" id="ap-form-error">${cars.length?"":"На витрине пока нет автомобилей."}</small>
   </form>`;
   dialog.scrollTop=0
 }
 async function generate(form){
   if(!authenticated()||pending)return;
   const stamp=revision,fields=form.elements;
   const ids=fields.scope.value==="selected"?[...form.querySelectorAll('input[name="car"]:checked')].map(input=>input.value):null;
   if(ids&&!ids.length){inside("form-error").textContent="Выберите хотя бы один автомобиль.";return}
   pending=true;
   const submit=form.querySelector('[type="submit"]');submit.disabled=true;submit.textContent="Создаём…";
   try{
     const data=await manage("create",{p_hours:Number(fields.hours.value),p_ids:ids,p_label:fields.label.value.trim()});
     if(!current(stamp))return;
     if(!/^[a-f0-9]{64}$/.test(data.code))throw Error();
     created=site+"#invite="+data.code;
     const until=data.expires?"Действует до "+fmt(data.expires):"Без ограничения срока";
     const msg="Приглашаю вас в виртуальный шоурум АВТОПИЛОТ. Откройте ссылку на своём устройстве. "+created;
     inside("note").textContent=until+" · "+(ids?"Выбрано машин — "+ids.length:"Весь шоурум");
     inside("rows").innerHTML=`<div class="ap-created"><h3>Приглашение готово</h3>
       <label>Ссылка для клиента<input readonly id="ap-link" value="${esc(created)}"></label>
       <div class="ap-actions"><button data-ap="copy">Скопировать ссылку</button>
       <a href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener noreferrer">Открыть WhatsApp ↗</a></div>
       <p>Скопируйте ссылку сейчас. В истории она не сохраняется. Не открывайте её за клиента.</p>
       <button data-ap="history">К приглашениям</button></div>`;
     dialog.scrollTop=0
   }catch{if(current(stamp)){
     inside("form-error").textContent="Не удалось подтвердить создание. Проверьте список приглашений перед повтором.";
     submit.disabled=false;submit.textContent="Повторить";
   }}finally{if(current(stamp))pending=false}
 }
 function historyList(message){
   markTab("history");created=null;
   inside("note").textContent=message||"Учитываем входы в шоурум. Чтобы увидеть свежие данные, нажмите «Обновить».";
   const items=invitations.map(i=>{
     const active=i.status==="active";
     const state=i.revoked?"Отозвано":!active?"Срок истёк":i.opens?"Активировано":"Ожидает входа";
     const scope=i.ids?i.ids.map(id=>{const r=rows.find(r=>r.id===id);return r?describe(r):"Автомобиль снят"}).join(", "):"Весь шоурум";
     return `<article class="ap-unit"><div class="ap-auto"><strong>${esc(i.label||("Приглашение · "+fmt(i.created)))}</strong>
      <small>${esc(scope)}</small>
      <div><b>${state}</b>${i.revoked?fmt(i.revoked):i.expires?"До "+fmt(i.expires):"Бессрочно"}</div>
      <small>Открытий — ${Number(i.opens)}${i.last?" · Последнее — "+fmt(i.last):""}</small></div>
      ${active?`<button data-ap="revoke" data-ref="${esc(i.ref)}">Закрыть доступ</button>`:""}</article>`
   });
   inside("rows").innerHTML='<button data-ap="history">Обновить</button>'+ (items.join("")||"<p>Вы пока не выдавали приглашения.</p>");
   dialog.scrollTop=0
 }
 async function revoke(ref){
   const i=invitations.find(i=>i.ref===ref);
   if(!i||!authenticated()||!window.confirm("Закрыть доступ по приглашению «"+(i.label||fmt(i.created))+"»? Повторно открыть его нельзя."))return;
   const stamp=revision;pending=true;
   try{await manage("revoke",{p_ref:ref});if(current(stamp))await refresh("Доступ закрыт")}
   catch{if(current(stamp))inside("note").textContent="Не удалось подтвердить отзыв. Обновите список."}
   finally{if(current(stamp))pending=false}
 }
 async function click(e){
   const b=e.target.closest("[data-ap]");if(!b)return;
   const action=b.dataset.ap,i=Number(b.closest("[data-i]")?.dataset.i),r=rows[i];
   if(action==="close"){end();return}
   if(action==="copy"&&created){
     const field=inside("link");
     try{await navigator.clipboard.writeText(created);b.textContent="Ссылка скопирована"}
     catch{field.focus();field.select();b.textContent="Скопируйте выделенную ссылку"}
     return
   }
   if(pending)return;
   if(action==="invite"&&authenticated()){formInvite();return}
   if(action==="history"||action==="cars"){markTab(action);return refresh()}
   if(action==="revoke")return revoke(b.dataset.ref);
   if(action==="again")return refresh();
   if(action==="cancel"){list();inside("note").textContent="Автомобили";return}
   if(action==="edit")return edit(i);
   if(action==="toggle"&&r){
     const title=r.listed?"Скрыть с витрины?":"Вернуть на витрину?";
     if(!window.confirm(title+"\n"+describe(r)+"\nСтатус в учёте и фотографии сохранятся."))return;
     await update(r,{listed:!r.listed},r.listed?"Машина скрыта":"Показ разрешён")
   }
 }
 function mobile(){return `<div class="ap-mobile"><button onclick="Showroom.open()">АВТОПИЛОТ</button>${siteLinks()}</div>`}
 return {open,guard,mobile,visit}
})();

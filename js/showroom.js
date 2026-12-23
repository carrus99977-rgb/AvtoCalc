// No inventory export. Display settings live separately from warehouse records.
const Showroom=(()=>{
 const site="https://avto-calc.vercel.app/showroom/";
 const feed="https://sqgqydgtgugwzdsvsvnc.supabase.co/functions/v1/autopilot-catalog?catalog=wKyWy34F2Z_s-mq4wyV0zWkJT9x9NG6Y";
 const statuses=["В наличии","В пути","В резерве","Под заказ"];
 const columns="id,model,cabin,vin_end,linked,listed,manual_price,manual_status,revision,position";
 let dialog,session,rows=[],revision=0,pending=false;
 const money=n=>n==null?"По запросу":Number(n).toLocaleString("ru-RU")+" ₽";
 const describe=r=>[r.model,r.cabin&&("салон • "+r.cabin.toLowerCase()),r.vin_end&&"…"+r.vin_end].filter(Boolean).join(" · ");
 const siteLinks=()=>`<a href="/showroom/" onclick="Showroom.visit(event)">Каталог</a><a href="/showroom/#hall" onclick="Showroom.visit(event)">Зал</a>`;
 function visit(event){
   if(event.defaultPrevented||event.button>0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
   const link=event.currentTarget;
   // Only this tab's next navigation gets a return button. Copied URLs stay public.
   try{
     sessionStorage.setItem("ap-visit",JSON.stringify({time:Date.now(),hash:link.hash}));
   }catch{
     // Storage can be blocked in private browsing. The showroom consumes this fragment.
     event.preventDefault();
     location.assign("/showroom/#avtocalc"+(link.hash==="#hall"?"-hall":""));
   }
 }
 const authenticated=()=>CL.sb&&CL.user&&CL.verified&&!screenLocked();
 function guard(){
   if(dialog?.open&&(screenLocked()||session!==CL.epoch))end()
 }
 function end(){
   revision++;rows=[];pending=false;session=null;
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
    <div class="ap-content"><div class="ap-actions">${siteLinks()}<button data-ap="copy">Скопировать ссылку</button></div>
    <div class="ap-url" id="ap-url" hidden><input type="text" value="${site}" readonly aria-label="Ссылка на каталог"></div>
    <p id="ap-note" role="status"></p><div id="ap-rows"></div></div>`;
   document.body.append(dialog);
   dialog.addEventListener("close",e=>{if(dialog===e.target)end()});
   dialog.addEventListener("click",click);
   dialog.addEventListener("submit",save);
   dialog.showModal();refresh()
 }
 function list(){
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
     n.textContent="Ссылку можно отправить клиенту. Для управления войдите в облако AvtoCalc под учётной записью владельца.";
     return
   }
   pending=true;n.textContent="Проверяем витрину…";inside("rows").replaceChildren();
   try{
    const [result,online]=await Promise.all([
      CL.sb.from("ap_listings").select(columns).order("position"),
      fetch(feed,{cache:"no-store",credentials:"omit"}).then(r=>r.ok?r.json():null)
    ]);
    if(!current(stamp))return;
    if(result.error||!Array.isArray(result.data)||!online?.stock?.cars)throw Error();
    rows=result.data.map(row=>({...row,publicCard:online.stock.cars.find(c=>c.id===row.id)}));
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
 async function click(e){
   const b=e.target.closest("[data-ap]");if(!b)return;
   const action=b.dataset.ap,i=Number(b.closest("[data-i]")?.dataset.i),r=rows[i];
   if(action==="close"){end();return}
   if(action==="copy"){
     try{await navigator.clipboard.writeText(site);b.textContent="Ссылка скопирована"}
     catch{if(dialog){inside("url").hidden=false;inside("url").querySelector("input").select()}}
     return
   }
   if(pending)return;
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

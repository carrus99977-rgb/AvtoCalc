// Изолированные запуски приложения с общим хранилищем одного тестового устройства.
// Загрузка скриптов совпадает с index.html. SDK, время и сеть заменены макетами.
const vm=require("node:vm"),fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8");
const modules=Array.from(read("index.html").matchAll(/<script src="(js\/\w+\.js)\?v=\d+"/g),m=>m[1]);
const pause=()=>new Promise(done=>setImmediate(done));
const marker="autoCalc_active",owner="test-owner",user={id:owner,email:"owner@example.invalid"};
const valid=()=>({data:{user}});
function device(){
  return new Map([
    ["autoCalc_cloud",JSON.stringify({url:"https://fixture.supabase.co",key:"sb_publishable_"+"x".repeat(18)})],
    ["autoCalc_owner",owner],
    ["autoCalc_wh",JSON.stringify([{id:"a",name:"Только для владельца",status:"stock",date:"2026-10-12",
      entries:[{currency:"RUB",amount:100}]}])]
  ])
}
function start(data,{verify=valid,loginError=false,denyWrite=false}={}){
  const events={},nodes={},state={checks:0,syncs:0,logouts:0};
  const listen=(name,cb)=>(events[name]??=[]).push(cb);
  const el=id=>nodes[id]??={value:"",innerHTML:"",addEventListener(){},style:{}};
  const auth={
    onAuthStateChange(cb){state.notify=cb},
    async getUser(){state.checks++;return verify()},
    async signInWithPassword(){return loginError?{error:{message:"invalid login credentials"}}:{data:{user,session:{user}}}},
    async signOut({scope}){assert.equal(scope,"local");state.logouts++;state.notify("SIGNED_OUT",null);return {}}
  };
  const ctx=vm.createContext({
    localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>{
      if(denyWrite&&k===marker)throw Error("storage");data.set(k,String(v))
    },removeItem:k=>data.delete(k)},
    document:{addEventListener:listen,getElementById:el,querySelector:()=>null,querySelectorAll:()=>[],
      body:{classList:{toggle(){}}},hidden:false},
    window:{supabase:{createClient:()=>({auth})},location:{reload(){}},addEventListener:listen,confirm:()=>true},
    setTimeout:()=>0,clearTimeout(){},navigator:{onLine:false},structuredClone,console,state,
    fetch(){throw Error("Из теста нельзя делать сетевые запросы")},alert(){},atob
  });
  const run=code=>vm.runInContext(code,ctx);
  for(const name of modules){
    if(name==="js/main.js")run("prefetchRates=()=>{};fullSync=()=>{state.syncs++};checkCopies=()=>{}");
    vm.runInContext(read(name),ctx,{filename:name})
  }
  const fire=(name,event={})=>{for(const cb of (events[name]||[]))cb(event)};
  async function login(remember){
    el("cl-email").value=user.email;el("cl-pass").value="demo-only";el("cl-remember").checked=remember;
    await run("cloudLogin(false)");
    assert.equal(el("cl-pass").value,"");
    assert(![...data.values()].some(value=>value.includes("demo-only")||value.includes(user.email)))
  }
  function expectOpen(expected){
    assert.equal(run("!screenLocked()"),expected);
    assert.equal(el("app").innerHTML.includes("Только для владельца"),expected)
  }
  return {run,fire,el,state,login,expectOpen}
}
(async()=>{
  assert(modules.includes("js/main.js"));
  const data=device(),car=data.get("autoCalc_wh");
  let a=start(data);a.expectOpen(false);
  assert.match(a.el("app").innerHTML,/Запомнить меня на этом устройстве/);
  assert.doesNotMatch(a.el("app").innerHTML,/id="cl-remember"[^>]*checked/);
  await a.login(true);a.expectOpen(true);
  assert.equal(a.run("resumeMode()"),"remember");
  a.run("lastActivity=Date.now()-3*IDLE_MS;document.hidden=true");a.fire("visibilitychange");
  a.run("document.hidden=false");a.fire("visibilitychange");a.expectOpen(false);
  await pause();a.expectOpen(true);assert.equal(a.state.checks,2);
  a.run("lastActivity=Date.now()-2*IDLE_MS;activity()");a.expectOpen(true);
  a.fire("pagehide");a.expectOpen(false);
  assert.equal(a.state.logouts,0);
  // Новый процесс, старое хранилище. На другом устройстве разрешения нет.
  let b=start(data);b.expectOpen(false);assert(!b.el("app").innerHTML.includes("cl-pass"));
  await pause();b.expectOpen(true);assert.equal(b.state.checks,1);
  const phone=start(device());await pause();phone.expectOpen(false);assert.equal(phone.state.checks,0);
  b.fire("pagehide",{persisted:true});b.expectOpen(false);
  b.fire("pageshow",{persisted:true});await pause();b.expectOpen(true);
  assert.equal(b.state.checks,2);assert.equal(data.get("autoCalc_wh"),car);
  const remembered=new Map(data);
  let expiringChecks=0;
  const expiring=start(new Map(data),{verify:()=>expiringChecks++?{error:{status:401}}:valid()});
  await pause();expiring.expectOpen(true);
  expiring.run("lastActivity-=2*IDLE_MS");expiring.fire("visibilitychange");await pause();
  expiring.expectOpen(false);assert.equal(expiring.run("resumeMode()"),"");
  // Закрытие процесса без события pagehide.
  const killed=start(new Map(data));await pause();killed.expectOpen(true);
  b.run("lockScreen()");b.expectOpen(false);assert(!data.has(marker));
  a.fire("pageshow",{persisted:true});await pause();a.expectOpen(false);
  const locked=start(data);await pause();locked.expectOpen(false);assert.equal(locked.state.checks,0);
  await locked.login(false);locked.expectOpen(true);
  locked.fire("pagehide");assert(!data.has(marker));start(data).expectOpen(false);
  await locked.login(false);locked.run("lastActivity-=IDLE_MS+1;activity()");locked.expectOpen(false);
  const bad=start(device(),{loginError:true});await bad.login(true);bad.expectOpen(false);
  assert.equal(bad.run("resumeMode()"),"");
  const denied=start(device(),{denyWrite:true});await denied.login(true);denied.expectOpen(false);
  // Устаревший ответ не должен открыть экран после ручной блокировки или смены устройства.
  for(const cancel of ["local","storage","missed"]){
    const store=new Map(remembered);
    let resolve;
    const pending=start(store,{verify:()=>new Promise(r=>{resolve=r})});
    pending.expectOpen(false);
    if(cancel==="local")pending.run("lockScreen()");
    else {store.delete(marker);if(cancel==="storage")pending.fire("storage",{key:marker,newValue:null})}
    resolve(valid());await pause();pending.expectOpen(false);assert.equal(pending.state.syncs,0)
  }
  for(const verify of [()=>({data:{user:{id:"another"}}}),()=>({error:{status:401}}),()=>({data:{user:null}})]){
    const store=new Map(remembered),wrong=start(store,{verify});
    await pause();wrong.expectOpen(false);assert(!store.has(marker));
    assert.equal(store.get("autoCalc_wh"),car);assert.equal(wrong.state.syncs,0)
  }
  const switched=new Map(remembered);switched.set("autoCalc_owner","other");
  const other=start(switched);await pause();other.expectOpen(false);assert.equal(other.state.checks,0);
  const service=new Map(remembered);service.set("autoCalc_cloud",service.get("autoCalc_cloud").replace("fixture","another"));
  const foreign=start(service);await pause();foreign.expectOpen(false);assert.equal(foreign.state.checks,0);
  let online=false;
  const waiting=start(new Map(remembered),{verify:()=>online?valid():{error:{status:0,message:"offline"}}});
  await pause();waiting.expectOpen(false);assert.equal(waiting.run("resumeMode()"),"remember");
  online=true;waiting.fire("online");await pause();waiting.expectOpen(true);
  waiting.state.notify("SIGNED_OUT",null);waiting.expectOpen(false);assert.equal(waiting.run("resumeMode()"),"");
  const outData=new Map(remembered),out=start(outData);await pause();out.expectOpen(true);
  out.run("CL.synced=true;saveWH();cloudLogout();confirmYes()");await pause();
  assert.equal(out.state.logouts,1);out.expectOpen(false);assert(!outData.has(marker));
  console.log("Вход · перезапуск, возврат из кэша, фоновый режим, второе устройство, сеть, выход, смена владельца и запоздалый ответ — OK")
})().catch(error=>{console.error(error);process.exitCode=1})

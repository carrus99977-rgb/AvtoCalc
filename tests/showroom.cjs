// Public listing and owner controls. The fixtures never connect to a real project.
const vm=require("node:vm"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const read=f=>fs.readFileSync(path.join(__dirname,"..",f),"utf8");
const html=read("showroom/index.html");
// The WebGL sign samples the remote room image for its reflections.
const roomTag=html.match(/<img class="scene-bg"[^>]*>/)?.[0]||"";
assert.match(roomTag,/\bcrossorigin="anonymous"[^>]*\bsrc=/i,"Load the hall as a CORS-enabled WebGL texture");
assert(!/sellPrice|autopilotPrice|askPrice|\bentries\b\s*:|owner_id|source_hash|vin_hash|service_role|sb_secret_|\/Users\//.test(html));
for(const s of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(s[1]);
const db=[{id:"one",model:"Example 1",linked:true,listed:true,revision:1},{id:"two",model:"Example 2",linked:false,manual_status:"В пути",listed:true,revision:2}];
let calls=0,locked=false,answer=false;
const passes=[];
const sb={async rpc(name,args){
 assert.equal(name,"ap_invites");
 if(args.p_action==="overview")return {data:{cars:db.filter(r=>r.listed),invites:passes.slice()}};
 if(args.p_action==="preview")return {data:{code:"f".repeat(64)}};
 if(args.p_action==="create"){passes.push({ref:"safe-id",label:args.p_label,ids:args.p_ids,hours:args.p_hours,status:"active",opens:0});return {data:{code:"a".repeat(64)}}}
 if(args.p_action==="revoke"){passes.find(i=>i.ref===args.p_ref).status="revoked";return {data:{revoked:true}}}
 throw Error("unexpected call")
},from(table){
  assert.equal(table,"ap_listings");calls++;
  return {select:()=>({order:async()=>({data:structuredClone(db)})}),update(payload){
    const where={};
    return {eq(k,v){where[k]=v;return this},async select(){
      assert(!Object.keys(payload).some(k=>!["listed","revision","manual_price","manual_status"].includes(k)));
      const t=db.find(x=>x.id===where.id&&x.revision===where.revision);
      if(t)Object.assign(t,payload);
      return {data:t?[{id:t.id}]:[]}
    }}
  }}
}};
const events={},els={};
const dialog={setAttribute(){},showModal(){this.open=true},close(){this.open=false},remove(){},addEventListener:(k,fn)=>events[k]=fn,
 querySelector:k=>els[k]??={innerHTML:"",replaceChildren(){this.innerHTML=""}}};
const env={CL:{epoch:1,sb,user:null,verified:false},screenLocked:()=>locked,
  document:{createElement:()=>dialog,body:{append(){} }},window:{confirm:()=>answer},esc:s=>String(s||""),
  location:{assign(url){this.url=url}}};
vm.runInNewContext(read("js/showroom.js")+";this.ui=Showroom",env);
// Use the actual app links and the showroom's startup code before inventory arrives.
assert(!html.includes("autopilot-catalog"));assert(!read("js/showroom.js").includes("?catalog="));
const navScript=html.slice(html.indexOf("function initCalcReturn()"),html.indexOf("const endpoint="));
const navLinks=env.ui.mobile();
assert.match(navLinks,/href="\/showroom\/"/);
assert.match(navLinks,/href="\/showroom\/#hall"/);
assert.doesNotMatch(navLinks,/target="_blank"/);
assert.match(html,/<a href="\/index.html" id="calc-back">/);
assert.match(html,/--ap-top:env\(safe-area-inset-top/);
assert.match(html,/#showroom-top\{[^}]*padding-top:var\(--ap-top\)/);
const tab=new Map();
const storage={getItem:k=>tab.get(k)??null,setItem:(k,v)=>tab.set(k,v),removeItem:k=>tab.delete(k)};
env.sessionStorage=storage;
function enter(hash="",state=null,length=2){
 const nav={hidden:true,addEventListener(_,fn){this.tap=fn}};
 const location={hash,pathname:"/showroom/",search:""};
 const history={state,length,back(){nav.wentBack=true},replaceState(s,_,url){this.state=s;nav.url=url}};
 const document={getElementById:()=>nav,documentElement:{classList:{add(){}}}};
 vm.runInNewContext(navScript,{history,location,document,sessionStorage:env.sessionStorage});
 return {...nav,state:history.state,click(){nav.tap({preventDefault(){}});return nav.wentBack}};
}
const visit=hash=>env.ui.visit({currentTarget:{hash,setAttribute(){},removeAttribute(){}},preventDefault(){}});
async function navigation(){
assert(enter().hidden);
for(const hash of ["","#hall"]){
 await visit(hash);
 assert.equal(env.location.url,"/showroom/"+hash);
 const first=enter(hash);
 assert(!first.hidden&&first.click());
 assert.equal(first.url,"/showroom/"+hash);
 assert(!enter(hash,first.state).hidden);
 assert(enter(hash).hidden);
 assert(enter("#pick=one",first.state).hidden);
 assert(!enter(hash,first.state,1).tap);
}
env.ui.visit({currentTarget:{hash:""},metaKey:true});
assert(enter().hidden);
tab.set("ap-visit",JSON.stringify({time:Date.now()-90000,hash:""}));
assert(enter().hidden);
env.sessionStorage=null;
env.location.url=null;env.window.alert=()=>{};
await visit("#hall");
assert.equal(env.location.url,null);assert(enter("#hall").hidden);
env.sessionStorage=storage;
console.log("Showroom • owner preview, reload, guest, expired visit and blocked storage OK");
}
const click=(ap,i)=>events.click({target:{closest:()=>({dataset:{ap},closest:()=>({dataset:{i}})})}});
const wait=()=>new Promise(done=>setImmediate(done));
(async()=>{
 env.ui.open();await wait();assert.equal(calls,0);assert(!dialog.innerHTML.includes("Example"));
 await click("close");env.CL.user={id:"fixture"};env.CL.verified=true;
 await navigation();
 env.ui.open();await wait();assert.equal(calls,1);assert.match(els["#ap-rows"].innerHTML,/Example 2/);
 await click("toggle",0);assert(db[0].listed);answer=true;
 await click("toggle",0);assert(!db[0].listed);assert.equal(db[0].revision,2);
 await click("toggle",0);assert(db[0].listed);
 await click("invite");
 assert.match(els["#ap-rows"].innerHTML,/value="24" selected/);
 const issue=ids=>events.submit({preventDefault(){},target:{id:"ap-generate",elements:{scope:{value:"selected"},hours:{value:"24"},label:{value:"Test"}},
  querySelectorAll:()=>ids.map(value=>({value})),querySelector:()=>({})}});
 await issue([]);assert.equal(passes.length,0);
 await issue(["two"]);assert.equal(passes[0].hours,24);assert.equal(passes[0].ids.join(),"two");
 assert.match(els["#ap-rows"].innerHTML,/#invite=[a-f0-9]{64}/);
 await click("history");assert.match(els["#ap-rows"].innerHTML,/Закрыть доступ/);
 await events.click({target:{closest:()=>({dataset:{ap:"revoke",ref:"safe-id"},closest:()=>null})}});
 assert.equal(passes[0].status,"revoked");await click("cars");
 const submit=(i,price)=>events.submit({preventDefault(){},target:{dataset:{i},elements:{price:{value:price},status:{value:"В резерве"}}}});
 await submit(0,"300");assert(!db[0].manual_price);
 await submit(1,"-7");assert(!db[1].manual_price);
 await submit(1,"1 000");assert.equal(db[1].manual_price,1000);assert.equal(db[1].manual_status,"В резерве");
 db[1].revision++;await submit(1,"400");assert.equal(db[1].manual_price,1000);
 await submit(1,"");assert.equal(db[1].manual_price,null);
 locked=true;env.ui.guard();assert(!dialog.open);console.log("Showroom • guest, owner, visibility, conflict, manual price and lock OK");
})().catch(e=>{console.error(e);process.exitCode=1})

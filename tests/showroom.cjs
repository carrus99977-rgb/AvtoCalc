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
const sb={from(table){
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
  fetch:async()=>({ok:true,json:async()=>({stock:{cars:db.filter(r=>r.listed)}})})};
vm.runInNewContext(read("js/showroom.js")+";this.ui=Showroom",env);
const click=(ap,i)=>events.click({target:{closest:()=>({dataset:{ap},closest:()=>({dataset:{i}})})}});
const wait=()=>new Promise(done=>setImmediate(done));
(async()=>{
 env.ui.open();await wait();assert.equal(calls,0);assert(!dialog.innerHTML.includes("Example"));
 await click("close");env.CL.user={id:"fixture"};env.CL.verified=true;
 env.ui.open();await wait();assert.equal(calls,1);assert.match(els["#ap-rows"].innerHTML,/Example 2/);
 await click("toggle",0);assert(db[0].listed);answer=true;
 await click("toggle",0);assert(!db[0].listed);assert.equal(db[0].revision,2);
 await click("toggle",0);assert(db[0].listed);
 const submit=(i,price)=>events.submit({preventDefault(){},target:{dataset:{i},elements:{price:{value:price},status:{value:"В резерве"}}}});
 await submit(0,"300");assert(!db[0].manual_price);
 await submit(1,"-7");assert(!db[1].manual_price);
 await submit(1,"1 000");assert.equal(db[1].manual_price,1000);assert.equal(db[1].manual_status,"В резерве");
 db[1].revision++;await submit(1,"400");assert.equal(db[1].manual_price,1000);
 await submit(1,"");assert.equal(db[1].manual_price,null);
 locked=true;env.ui.guard();assert(!dialog.open);console.log("Showroom • guest, owner, visibility, conflict, manual price and lock OK");
})().catch(e=>{console.error(e);process.exitCode=1})

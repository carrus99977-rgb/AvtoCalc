// No browser data, remote requests, downloads or real warehouse.
const vm=require("node:vm"),fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const read=f=>fs.readFileSync(path.join(__dirname,"..",f),"utf8");
const nodes={},store=new Map(),fields=new Map();
const el=id=>nodes[id]??={innerHTML:"",value:"",addEventListener(){},scrollIntoView(){},select(){},focus(){},setSelectionRange(){},style:{}};
const wide={matches:true,addEventListener(k,fn){this.resize=fn}};
const ctx=vm.createContext({console,structuredClone,assert,nodes,el,wide,store,
  navigator:{onLine:false},localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
  document:{documentElement:{hasAttribute:()=>false},querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){},getElementById:el,body:{classList:{toggle(){}}}},
  window:{addEventListener(){},scrollTo(){},matchMedia:q=>q.includes("width")?wide:{matches:false}},
  crypto:require("node:crypto").webcrypto,TextEncoder,atob,
  setTimeout:()=>0,clearTimeout(){},alert:m=>{throw Error(m)},fetch:()=>{throw Error("offline")}
});
for(const [,name] of read("index.html").matchAll(/<script src="(js\/\w+\.js)\?v=\d+"/g))
 vm.runInContext(read(name),ctx,{filename:name});
vm.runInContext(`
const html=()=>nodes.app.innerHTML;
assert(html().includes("Обзор продаж"));
Desk.go("calc");assert(html().includes("d-costs"));assert(!html().includes("numpad"));
S.rates={USD:"90",EUR:"100"};S.carName="Пример";
const type=(i,text)=>{let field=el("amount-"+i);field.value=text;Desk.input(i,field,{inputType:"insertFromPaste"})};
Desk.currency(0,"EUR");type(0,"102000");
Desk.currency(1,"USD");type(1,"4000");
type(2,"1 650 000");type(3,"2200000");type(4,"35000");type(5,"55000");
S.sellPrice="16000000";const cost=()=>totR(S.entries,S.rates);
assert.equal(cost(),14500000);assert.equal(pCalc(cost()).profit,1500000);
el("d-category").value="0";Desk.add();Desk.currency(6,"EUR");type(6,"125,50");Desk.rate(6,{value:"110,5"});
assert.equal(cost(),14500000+125.5*110.5);
assert.equal(S.entries[0].rate,"100");assert.equal(S.entries[6].rate,"110.5");
Desk.go("home");Desk.go("calc");assert.equal(S.entries.length,7);assert(html().includes("110.5"));
Desk.remove(6);assert.equal(cost(),14500000);
type(2,"bad");assert.equal(cost(),14500000);
wide.matches=false;wide.resize();assert(html().includes("numpad"));assert.equal(S.entries.length,6);
wide.matches=true;wide.resize();assert(html().includes("d-costs"));
addToWH();assert.equal(S.warehouse.length,1);assert.equal(S.warehouse[0].askPrice,"16000000");
assert(html().includes("Карточка автомобиля"));const id=S.warehouse[0].id;
Desk.go("stock");assert(html().includes("data-id="));Desk.open(id);startCarEdit(id);
Desk.go("home");assert.equal(S.editingCarId,id);cancelCarEdit();cpToCalc(id);
assert(html().includes("d-costs"));assert.equal(cost(),14500000);
type(1,"");assert.equal(cost(),14140000);assert.equal(carCost(S.warehouse[0]),14500000);
Desk.go("home");CL.url="https://example.invalid";CL.owner="test";render();
assert(!html().includes("Пример")&&!html().includes("14500000")&&html().includes("Финансовые данные скрыты"));
console.log("Desktop • Расходы, курсы по позициям, склад, копирование, смена ширины и блокировка — OK")
`,ctx)

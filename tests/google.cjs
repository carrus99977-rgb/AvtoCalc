const assert=require('node:assert/strict'), vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');
const source=name=>fs.readFileSync(__dirname+'/../integrations/google/'+name+'.gs','utf8');
const x=vm.createContext({console:{log(){}},Utilities:{getUuid:crypto.randomUUID,DigestAlgorithm:{},Charset:{},computeDigest:(_,s)=>Array.from(crypto.createHash('sha256').update(s).digest()),newBlob:v=>({getBytes:()=>Buffer.from(v)})},LockService:{getUserLock:()=>({tryLock:()=>true,releaseLock(){}})}});
vm.runInContext(source('Overview'),x);vm.runInContext(source('Archive'),x);
const card={id:'a17',name:'Lexus LM',status:'stock',cost:12000000.65,price:16000000,parts:[10000000,500000,1200000,300000.65,null]};
const demo=[card,{...card,id:'b830',status:'sold',price:10000000},{...card,id:'c',status:'estimate',price:null},{...card,id:'d',status:'transit',name:'=NOW()',cost:null,parts:null}];
let rows=x.avBuild_(demo,false), estimates=x.avBuild_(demo,true);
assert.equal(rows.length,3);assert.notEqual(rows[0][0],rows[1][0]);assert.equal(rows[0][4],card.price-card.cost);
assert(rows[1][4]<0);assert(!rows[2][0].startsWith('='));assert.equal(rows[2][2],'');assert.equal(rows[2][4],'');
assert.equal(estimates.length,1);assert.equal(estimates[0][4],'');assert.equal(estimates[0][9],'');
assert.throws(()=>x.avBuild_([card,card],false));assert.throws(()=>x.avBuild_([{...card,cost:1}],false));
const day='2026-12-12', data={day,version:2,warehouse:[{id:'one',name:'Авто',entries:[],offers:[{}]}],changes:[],removed:[]};
let content=JSON.stringify(data),ack=0,uploaded=0,shared=false,corrupt=false;
let payload={content,day,digest:x.avHash_(content)};
x.avRequest_=(action,digest)=>{if(action==='archive')return payload;assert.equal(action,'confirm_archive');assert.equal(digest,payload.digest);ack++;return {ok:true}};
x.avDrive_=(url,options)=>{if(options.method==='get')return corrupt?'truncated':content;uploaded++;assert(options.payload.toString().includes(content));return JSON.stringify({id:'demo',ownedByMe:true,shared})};
x.backupAvtoDay();assert.equal(ack,1);
shared=true;assert.throws(()=>x.backupAvtoDay());shared=false;corrupt=true;assert.throws(()=>x.backupAvtoDay());assert.equal(ack,1);
payload={done:true};x.backupAvtoDay();assert.equal(uploaded,3);
console.log('Обзор, прикидки, дубли, суммы, пропуски курсов, закрытый архив и контроль чтения — OK');

const c=vm.createContext({localStorage:{getItem(){return null}},window:{addEventListener(){}},navigator:{onLine:true},document:{hidden:false,getElementById(){return null}},esc:s=>s,console,setTimeout,clearTimeout});
vm.runInContext(fs.readFileSync(__dirname+'/../js/cloud.js','utf8'),c);
const good={now:'2026-12-12T18:14Z',connected:true,configured:true,snapshot:'2026-12-12',backup:'2026-12-12T02:05Z',exported:'2026-12-12T12:53Z',verified:'2026-12-12T18:10Z',written:'2026-12-12T12:54Z',ok:true};
assert(c.copyRows(good).every(row=>row.level==='ok'));
for(const patch of [{ok:false},{connected:false},{snapshot:'2026-12-05'},{backup:null},{verified:'2026-12-12T16:00Z'},{exported:null}]){
  assert(c.copyRows({...good,...patch}).some(row=>row.level==='bad'))
}
assert(!c.copyRows({...good,configured:false}).at(-1).value.includes('05:05'));
assert(c.copyRows({...good,pending:true})[0].level==='wait');
async function isolation(){
  let resolve;
  c.bridge={rpc:()=>new Promise(r=>{resolve=r})};
  vm.runInContext('Object.assign(CL,{user:{id:"a"},owner:"a",verified:true,sb:bridge,synced:true})',c);
  let old=c.checkCopies(true);
  vm.runInContext('CL.epoch++;CL.user={id:"b"};CL.owner="b"',c);
  resolve({data:good});await old;
  assert(!c.copyHTML().includes('Сверено'));
  c.bridge.rpc=async()=>({data:good});await c.checkCopies(true);assert(c.copyHTML().includes('Сверено'));
  c.navigator.onLine=false;assert(c.copyHTML().includes('Нет сети'));
  console.log('Недоступная выгрузка, задержка, офлайн, неподключённый Диск и смена владельца — OK')
}
isolation().catch(e=>{console.error(e);process.exitCode=1});

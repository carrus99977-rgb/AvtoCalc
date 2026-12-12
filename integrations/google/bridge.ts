// Отдельный обработчик. Каждую операцию авторизует БД по ключу конкретного получателя.
const origin = Deno.env.get("SUPABASE_URL")!;
const role = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const reply=(status:number,body:unknown)=>Response.json(body,{status,headers:{
  "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff"
}});
Deno.serve(async req=>{
  if(req.method!=="POST")return reply(405,{ok:false});
  const auth=/^Bearer ([^\s]{24,200})$/.exec(req.headers.get("authorization")||"");
  if(!auth)return reply(401,{ok:false});
  try {
    const raw=await req.text();
    if(raw.length>512)return reply(400,{ok:false});
    const {action,digest,written}=JSON.parse(raw);
    if(!['overview','confirm_view','archive','confirm_archive'].includes(action)||
       (action.startsWith("confirm_")&&!/^[0-9a-f]{64}$/.test(digest)))return reply(400,{ok:false});
    const res=await fetch(origin+"/rest/v1/rpc/avtocalc_copy_exchange",{
      method:"POST",headers:{apikey:role,Authorization:"Bearer "+role,"Content-Type":"application/json"},
      body:JSON.stringify({p_action:action,p_token:auth[1],p_digest:digest||"",p_written:written===true})
    });
    if(!res.ok)return reply(502,{ok:false});
    const data=await res.json();
    return data?reply(200,data):reply(401,{ok:false});
  }catch{return reply(500,{ok:false})}
});

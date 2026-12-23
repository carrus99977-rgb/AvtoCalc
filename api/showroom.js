// Same-origin transport for the HttpOnly browser binding. No stock or server keys in the app.
const {randomBytes}=require("node:crypto");
const edge="https://sqgqydgtgugwzdsvsvnc.supabase.co/functions/v1/ap-visits";
const cookieName="__Host-ap-device";
const hex=/^[0-9a-f]{64}$/;
const id=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
module.exports=async function(req,res){
 res.setHeader("Cache-Control","private, no-store, max-age=0");
 res.setHeader("Vercel-CDN-Cache-Control","no-store");
 res.setHeader("Vary","Cookie");
 res.setHeader("X-Content-Type-Options","nosniff");
 res.setHeader("Cross-Origin-Resource-Policy","same-origin");
 const stop=n=>res.status(n).end();
 const site=req.headers["sec-fetch-site"];
 if(site&&site!=="same-origin"&&site!=="none")return stop(403);
 const image=req.method==="GET";
 if(!image&&req.method!=="POST")return stop(405);
 if(!image&&(!/^application\/json\b/i.test(req.headers['content-type']||'')||Number(req.headers['content-length'])>1024))return stop(400);
 const origin=req.headers.origin;
 if(origin&&origin!=="https://"+req.headers.host)return stop(403);
 const payload=image?req.query:req.body;
 const {code,asset,ref}=payload||{};
 const action=image?"asset":payload?.action;
 const share=action==="check"||action==="open";
 if(image&&(typeof asset!=="string"||!/^[a-z0-9-]{1,64}$/.test(asset)))return stop(400);
 if(!image&&!["check","open","info","refresh","resume"].includes(action))return stop(400);
 let device=(req.headers.cookie||"").split(/;\s*/).find(v=>v.startsWith(cookieName+"="))?.slice(cookieName.length+1);
 if(!hex.test(device||""))device=null;
 if(action!=="info"&&!(image&&asset==="logo")){
   if(share?typeof code!=="string"||!hex.test(code):typeof ref!=="string"||!id.test(ref))return stop(400);
   if(!device&&action==="check"){
     device=randomBytes(32).toString("hex");
     res.setHeader("Set-Cookie",cookieName+"="+device+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=34560000");
   }
   if(!device)return image?stop(403):res.status(200).json({access:"cookies"});
 }
 try{
   const response=await fetch(edge,{method:"POST",headers:{"Content-Type":"application/json"},
     body:JSON.stringify({action,device,code:share?code:null,ref:!share&&id.test(ref||"")?ref:null,asset:image?asset:null}),
     redirect:"error",signal:AbortSignal.timeout(12500)});
   if(!response.ok)return stop(response.status===403?403:503);
   if(!image)return res.status(200).json(await response.json());
   const type=response.headers.get("content-type");
   if(!["image/jpeg","image/png","image/webp"].includes(type))return stop(502);
   res.setHeader("Content-Type",type);
   res.status(200).end(Buffer.from(await response.arrayBuffer()));
 }catch{return stop(503)}
};

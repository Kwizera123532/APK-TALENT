import { getAdminClient, getCorsHeaders, getUserRoleState, jsonResponse, verifyAuthenticatedUser } from '../_shared/security.ts';
type Body={action?:string;targetType?:'POST'|'LIVE';targetId?:string;giftId?:string;idempotencyKey?:string};
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:getCorsHeaders(req)});
 if(req.method!=='POST')return jsonResponse(req,405,{ok:false,error:'Use POST.'});
 let admin;try{admin=getAdminClient();}catch{return jsonResponse(req,500,{ok:false,error:'Server configuration is unavailable.'});}
 const user=await verifyAuthenticatedUser(req,admin);
 if(!user)return jsonResponse(req,401,{ok:false,error:'Sign in to use TU Coins.'});
 const role=await getUserRoleState(admin,user.userId);
 if(role.suspended)return jsonResponse(req,403,{ok:false,error:'Suspended accounts cannot use coin rewards or gifts.'});
 let body:Body;try{body=await req.json() as Body;}catch{return jsonResponse(req,400,{ok:false,error:'Invalid JSON body.'});}
 try{
  if(body.action==='claim_daily'){
   const {data,error}=await admin.rpc('tu_claim_daily_coin_reward',{p_user_id:user.userId});
   if(error){console.error('Daily reward failed:',error.message);return jsonResponse(req,500,{ok:false,error:'Daily reward could not be processed. Please retry.'});}
   return jsonResponse(req,200,data as Record<string,unknown>);
  }
  if(body.action==='send_gift'){
   const targetType=body.targetType,targetId=String(body.targetId??'').trim(),giftId=String(body.giftId??'').trim(),key=String(body.idempotencyKey??'').trim();
   if((targetType!=='POST'&&targetType!=='LIVE')||! /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetId)||! /^[a-z0-9_-]{1,64}$/i.test(giftId)||! /^gift_[a-z0-9-]{12,100}$/i.test(key))
    return jsonResponse(req,400,{ok:false,error:'Invalid gift request.'});
   const {data,error}=await admin.rpc('tu_send_coin_gift',{p_sender_id:user.userId,p_target_type:targetType,p_target_id:targetId,p_gift_id:giftId,p_idempotency_key:key});
   if(error){const insufficient=/Insufficient TU Coins/i.test(error.message??'');return jsonResponse(req,insufficient?409:400,{ok:false,error:insufficient?'You do not have enough TU Coins for this gift.':'This gift could not be sent. Check that the video or LIVE is still eligible.'});}
   return jsonResponse(req,200,data as Record<string,unknown>);
  }
  return jsonResponse(req,400,{ok:false,error:'Unknown coin action.'});
 }catch(error){console.error('TU coin action failed:',error instanceof Error?error.message:'unknown');return jsonResponse(req,500,{ok:false,error:'Coin transaction could not be completed.'});}
});
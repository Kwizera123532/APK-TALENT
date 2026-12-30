import { getSupabaseClient } from '../lib/supabaseClient';
export type CoinActionResult={ok:boolean;duplicate?:boolean;coins_awarded?:number;coins_charged?:number;creator_coins?:number;platform_fee_coins?:number;balance_coins?:number;error?:string};
async function invokeCoinAction(body:Record<string,unknown>):Promise<CoinActionResult>{
 const client=getSupabaseClient();if(!client)return{ok:false,error:'Talent Unbound wallet service is unavailable.'};
 const {data:sessionData}=await client.auth.getSession();if(!sessionData.session?.access_token)return{ok:false,error:'Sign in to use TU Coins.'};
 const {data,error}=await client.functions.invoke('tu-coin-actions',{body,headers:{Authorization:`Bearer ${sessionData.session.access_token}`}});
 if(error)return{ok:false,error:error.message||'Coin service request failed.'};
 if(!data||data.ok!==true)return{ok:false,error:data?.error||'Coin transaction was not confirmed.'};
 return data as CoinActionResult;
}
export function claimDailyCoinReward(){return invokeCoinAction({action:'claim_daily'});}
export function sendCoinGift(targetType:'POST'|'LIVE',targetId:string,giftId:string,idempotencyKey=`gift_${crypto.randomUUID()}`){
 return invokeCoinAction({action:'send_gift',targetType,targetId,giftId,idempotencyKey});
}

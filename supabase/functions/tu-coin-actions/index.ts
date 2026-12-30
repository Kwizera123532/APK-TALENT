import { createClient } from 'jsr:@supabase/supabase-js@2';
const PROJECT_REF = 'zrrswraouvjceoacrkhw';
type Body = { action?: string; targetType?: 'POST'|'LIVE'; targetId?: string; giftId?: string; idempotencyKey?: string };
function headers(req: Request) {
  const configured = (Deno.env.get('TU_APP_ALLOWED_ORIGIN') ?? '').trim();
  const origin = req.headers.get('Origin') ?? '';
  const allowed = [configured,'https://www.grseirefugeesports.org','https://grseirefugeesports.org','https://localhost','capacitor://localhost','http://localhost','http://localhost:3000'].filter(Boolean);
  return {
    'Access-Control-Allow-Origin': origin && allowed.includes(origin) ? origin : configured || 'https://www.grseirefugeesports.org',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'Vary': 'Origin',
  };
}
function reply(req: Request, status: number, body: Record<string,unknown>) {
  return new Response(JSON.stringify(body), { status, headers: headers(req) });
}
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null,{status:204,headers:headers(req)});
  if (req.method !== 'POST') return reply(req,405,{ok:false,error:'Use POST.'});
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!url || !serviceKey || new URL(url).hostname !== PROJECT_REF + '.supabase.co')
    return reply(req,500,{ok:false,error:'Server configuration is unavailable.'});
  const admin = createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return reply(req,401,{ok:false,error:'Sign in to use TU Coins.'});
  const token = auth.slice(7).trim();
  const {data:userData,error:userError} = await admin.auth.getUser(token);
  const userId = userData.user?.id;
  if (userError || !userId) return reply(req,401,{ok:false,error:'Your session is invalid. Sign in again.'});
  const {data:roleData} = await admin.from('tu_user_roles').select('suspended').eq('user_id',userId).maybeSingle();
  if (roleData?.suspended) return reply(req,403,{ok:false,error:'Suspended accounts cannot use coin rewards or gifts.'});
  let body:Body;
  try { body = await req.json() as Body; } catch { return reply(req,400,{ok:false,error:'Invalid JSON body.'}); }
  try {
    if (body.action === 'claim_daily') {
      const {data,error} = await admin.rpc('tu_claim_daily_coin_reward',{p_user_id:userId});
      if (error) { console.error('Daily reward failed:',error.message); return reply(req,500,{ok:false,error:'Daily reward could not be processed. Please retry.'}); }
      return reply(req,200,data as Record<string,unknown>);
    }
    if (body.action === 'send_gift') {
      const targetType=body.targetType,targetId=String(body.targetId??'').trim(),giftId=String(body.giftId??'').trim(),key=String(body.idempotencyKey??'').trim();
      const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if ((targetType!=='POST'&&targetType!=='LIVE') || !uuid.test(targetId) || !/^[a-z0-9_-]{1,64}$/i.test(giftId) || !/^gift_[a-z0-9-]{12,100}$/i.test(key))
        return reply(req,400,{ok:false,error:'Invalid gift request.'});
      const {data,error} = await admin.rpc('tu_send_coin_gift',{p_sender_id:userId,p_target_type:targetType,p_target_id:targetId,p_gift_id:giftId,p_idempotency_key:key});
      if (error) {
        const insufficient=/Insufficient TU Coins/i.test(error.message??'');
        return reply(req,insufficient?409:400,{ok:false,error:insufficient?'You do not have enough TU Coins for this gift.':'This gift could not be sent. Check that the video or LIVE is still eligible.'});
      }
      return reply(req,200,data as Record<string,unknown>);
    }
    if (body.action === 'wallet_summary') {
      const todayUtc = new Date().toISOString().slice(0, 10);
      const [purchasedRes, adRewardRes, adRewardLedgerRes, dailyClaimRes] = await Promise.all([
        admin.from('tu_coin_wallets').select('balance_coins').eq('user_id', userId).maybeSingle(),
        admin.from('tu_ad_reward_wallets').select('balance_coins').eq('user_id', userId).maybeSingle(),
        admin.from('tu_ad_reward_ledger').select('reward_type,coins_delta').eq('user_id', userId),
        admin.from('tu_coin_daily_claims').select('reward_date').eq('user_id', userId).eq('reward_date', todayUtc).maybeSingle(),
      ]);
      if (purchasedRes.error || adRewardRes.error || adRewardLedgerRes.error || dailyClaimRes.error) {
        console.error('Wallet summary query failed:', purchasedRes.error?.message ?? adRewardRes.error?.message ?? adRewardLedgerRes.error?.message ?? dailyClaimRes.error?.message);
        return reply(req, 503, { ok: false, error: 'Wallet summary is temporarily unavailable.' });
      }
      const rewardLedger = adRewardLedgerRes.data ?? [];
      const lifetimeAdRewardCoins = rewardLedger
        .filter((entry) => entry.reward_type === 'AD_REWARD')
        .reduce((sum, entry) => sum + Number(entry.coins_delta ?? 0), 0);
      const lifetimeDailyRewardCoins = rewardLedger
        .filter((entry) => entry.reward_type === 'DAILY_REWARD')
        .reduce((sum, entry) => sum + Number(entry.coins_delta ?? 0), 0);
      return reply(req, 200, {
        ok: true,
        purchased_balance_coins: Number(purchasedRes.data?.balance_coins ?? 0),
        ad_reward_balance_coins: Number(adRewardRes.data?.balance_coins ?? 0),
        lifetime_ad_reward_coins: lifetimeAdRewardCoins,
        lifetime_daily_reward_coins: lifetimeDailyRewardCoins,
        daily_reward_claimed_today: Boolean(dailyClaimRes.data?.reward_date),
      });
    }
    return reply(req,400,{ok:false,error:'Unknown coin action.'});
  } catch (error) {
    console.error('TU coin action failed:',error instanceof Error?error.message:'unknown');
    return reply(req,500,{ok:false,error:'Coin transaction could not be completed.'});
  }
});
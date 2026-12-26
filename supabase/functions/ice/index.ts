// Gives signed-in people short-lived TURN credentials for the voice chat, so that it also works between two phones
// on strict mobile networks. Uses Cloudflare's TURN service (1,000 GB a month free). Optional: without the two
// secrets it answers with an empty list and the app uses public STUN servers.
//   supabase secrets set TURN_KEY_ID=... TURN_KEY_TOKEN=...
//   supabase functions deploy ice
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-region' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Access-Control-Max-Age': '86400', 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
  // The public key passes the gateway too, so check that this is a person.
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!);
  const { data } = await sb.auth.getUser(jwt);
  if (!data?.user) return json({ error: 'not_signed_in' }, 401);
  // How a call went (kind of connection, bytes, state of the sound), for finding faults. Kept only in the function's log.
  const { report } = await req.json().catch(() => ({}));
  if (report && typeof report === 'object') {
    console.log('voice', JSON.stringify({ who: data.user.id.slice(0, 4), agent: (req.headers.get('User-Agent') || '').slice(0, 160), ...report }).slice(0, 1500));
    return json({ ok: true });
  }
  const id = Deno.env.get('TURN_KEY_ID'), token = Deno.env.get('TURN_KEY_TOKEN');
  if (!id || !token) return json({ iceServers: [] });
  const res = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: 4 * 3600 }),
  });
  if (!res.ok) return json({ iceServers: [] });
  return json(await res.json());
});

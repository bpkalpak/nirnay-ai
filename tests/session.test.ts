import { it } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createClient } from '@supabase/supabase-js';
import { createApp } from '../server/app.js';

it('[MOCKED Supabase transport] registration, sign-in, restored session, authenticated SSE and sign-out', async t => {
  const originalEnv = { ...process.env };
  const service = 'https://nirnay-fixture.invalid';
  const repoId = '00000000-0000-4000-8000-000000000001';
  const user = { id:repoId, email:'reviewer@example.invalid', aud:'authenticated',
    created_at:new Date().toISOString(), app_metadata:{}, user_metadata:{}, identities:[] };
  const jwt = ['{}', JSON.stringify({sub:repoId, exp:Math.floor(Date.now()/1000)+3600}), 'fixture']
    .map(s => Buffer.from(s).toString('base64url')).join('.');
  const requests = new Set<string>();
  const originalFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    if (url.origin !== service) return originalFetch(input, init);
    requests.add(url.pathname);
    switch (url.pathname) {
      case '/auth/v1/signup': return Response.json(user);
      case '/auth/v1/token': return Response.json({ access_token:jwt, token_type:'bearer', expires_in:3600,
        refresh_token:'fixture-refresh', user });
      case '/auth/v1/user':
        return req.headers.get('authorization') === 'Bearer '+jwt ? Response.json(user) :
          Response.json({message:'invalid token'}, {status:401});
      case '/rest/v1/decisions':
        assert.equal(req.headers.get('authorization'), 'Bearer '+jwt);
        return Response.json([{id:repoId,title:'Owned fixture',status:'draft',document_ids:[],agent_runs:[],approvals:[]}]);
      case '/auth/v1/logout': return new Response(null, {status:204});
      default: throw new Error('Unexpected fixture call');
    }
  });
  const storage = new Map<string,string>();
  const client = () => createClient(service,'public-fixture',{auth:{autoRefreshToken:false,detectSessionInUrl:false,
    storage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>{storage.set(k,v);},removeItem:k=>{storage.delete(k);}}}});
  Object.assign(process.env,{NODE_ENV:'production', SUPABASE_URL:service,SUPABASE_ANON_KEY:'public-fixture',SUPABASE_SECRET_KEY:'server-fixture'});
  const server = createApp().listen(0,'127.0.0.1');
  try {
    await once(server,'listening'); const addr=server.address(); assert.ok(addr && typeof addr === 'object');
    const auth = client().auth;
    const form={email:user.email,password:'fixture-password'};
    const registered=await auth.signUp(form); assert.equal(registered.error,null); assert.equal(registered.data.session,null);
    const login=await auth.signInWithPassword(form); assert.equal(login.error,null); assert.equal(login.data.session?.access_token,jwt);
    const restored=client().auth;
    assert.equal((await restored.getSession()).data.session?.user.id,repoId);
    const url='http://127.0.0.1:'+addr.port+'/api/decisions/'+repoId+'/events';
    const deny=await fetch(url,{headers:{Authorization:'Bearer invalid'}}); assert.equal(deny.status,401);
    const abort=new AbortController();
    const stream=await fetch(url,{headers:{Authorization:'Bearer '+jwt},signal:abort.signal});
    assert.equal(stream.status,200); assert.equal(stream.headers.get('content-type'),'text/event-stream');
    const reader=stream.body!.getReader();
    const {value}=await reader.read();
    assert.match(new TextDecoder().decode(value),/"type":"snapshot"/);
    abort.abort(); await reader.cancel().catch(()=>{});
    assert.equal((await restored.signOut()).error,null);
    assert.equal((await restored.getSession()).data.session,null);
    assert.equal(requests.size,5);
  } finally {
    server.closeAllConnections(); await new Promise<void>(r=>server.close(()=>r()));
    process.env=originalEnv;
  }
});

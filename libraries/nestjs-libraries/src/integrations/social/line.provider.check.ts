/* Runnable check, no LINE account needed:
   npx ts-node -T -r tsconfig-paths/register libraries/nestjs-libraries/src/integrations/social/line.provider.check.ts */
import 'reflect-metadata';
import assert from 'assert';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'check';
import { AuthService } from '@gitroom/helpers/auth/auth.service';
import { LineProvider } from '@gitroom/nestjs-libraries/integrations/social/line.provider';

type Reply = { status: number; body?: any; headers?: any } | 'network';

const integration: any = {
  customInstanceDetails: AuthService.fixedEncryption(
    JSON.stringify({ channelId: ' 1234567890 ', channelSecret: 'a'.repeat(32) })
  ),
};

const run = async (replies: Reply[], token: Reply = { status: 200 }) => {
  const sent: { key: string; body: any }[] = [];
  (global as any).setTimeout = ((f: any) => setImmediate(f)) as any; // no waiting
  (global as any).fetch = async (url: string, o: any = {}) => {
    const make = (r: Reply) => {
      if (r === 'network') throw new Error('socket hang up');
      return new Response(JSON.stringify(r.body || {}), r);
    };
    if (url.endsWith('/oauth2/v3/token')) {
      assert.equal(o.body.get('client_id'), '1234567890'); // trimmed
      return make(
        token !== 'network' && token.status === 200
          ? { status: 200, body: { access_token: 't' } }
          : token
      );
    }
    assert.ok(url.endsWith('/v2/bot/message/broadcast'), url);
    sent.push({ key: o.headers['X-Line-Retry-Key'], body: JSON.parse(o.body) });
    return make(replies[sent.length - 1]);
  };
  const result = await new LineProvider()
    .post('@abc', '', [{ id: 'p1', message: 'Hello', settings: {} }], integration)
    .then((r) => ({ ok: r[0] }), (err) => ({ err }) as any);
  return { sent, ...result };
};

(async () => {
  const ok = { status: 200, headers: { 'x-line-request-id': 'r1' } };

  let r = await run([ok]);
  assert.equal(r.ok.postId, 'r1');
  assert.deepEqual(r.sent[0].body.messages, [{ type: 'text', text: 'Hello' }]);

  // the reply was lost, but LINE had taken the message: same key, no second send
  r = await run([
    'network',
    { status: 409, headers: { 'x-line-accepted-request-id': 'r2' } },
  ]);
  assert.equal(r.ok.postId, 'r2');
  assert.equal(r.sent[0].key, r.sent[1].key);

  // never answered: bad_body, the workflow does not publish it again
  r = await run(['network', { status: 500 }, 'network', { status: 503 }]);
  assert.equal(r.err.type, 'bad_body');
  assert.match(r.err.message, /did not confirm/);
  assert.equal(new Set(r.sent.map((s: any) => s.key)).size, 1);

  // two separate sends (a repeating post) are two messages
  assert.notEqual((await run([ok])).sent[0].key, (await run([ok])).sent[0].key);

  // no messages left: said once, not retried
  r = await run([
    { status: 429, body: { message: 'You have reached your monthly limit.' } },
  ]);
  assert.equal(r.err.type, 'bad_body');
  assert.match(r.err.message, /no messages left/);
  assert.equal(r.sent.length, 1);

  r = await run([{ status: 429, body: { message: 'slow down' } }, ok]);
  assert.equal(r.ok.postId, 'r1');

  // wrong or replaced secret: asks to reconnect, sends nothing
  r = await run([], { status: 400 });
  assert.equal(r.err.type, 'refresh_token');
  assert.equal(r.sent.length, 0);

  const line = new LineProvider();
  assert.equal(await line.checkValidity([[{ path: 'https://x/a.jpg' }]]), true);
  assert.match(String(await line.checkValidity([[{ path: 'https://x/a.mp4' }]])), /thumbnail/);
  assert.match(String(await line.checkValidity([[{ path: 'https://x/a.gif' }]])), /GIF/);
  assert.match(String(await line.checkValidity([Array(5).fill({ path: 'a.jpg' })])), /up to 4/);

  console.log('LINE checks passed');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

// Manual commissioning only. Synthetic, fixed inputs. The bearer is supplied
// on stdin, never on the command line or in output. Refuses any other domain.
import { readFileSync } from 'node:fs';
import { createHash, createPublicKey, verify } from 'node:crypto';
import { request } from 'node:https';
import { gzipSync, gunzipSync } from 'node:zlib';
import { isIPv4 } from 'node:net';
import assert from 'node:assert/strict';

const origin = 'https://cyclicalventures.github.io';
const path = '/v1/belt/log';
const data = [
  { format:2, build:'development', schema:16, rules:'16.36', seed:73, mode:'warp', role:'host',
    practice:false, minutes:0, players:['human','human'], names:['Test Étoile','Test Moon'], start:0, time:5000 },
  [0,5000,'start',0,[0,0]],
  [0,5000,'device','Safari',18,'iOS',18,'iPhone',true],
  [4,5400,'peer',1,1,['192.0.2.7',4040,'host','udp','ip'],['198.51.100.2',4555,'host','udp','ip'],[72,5010,700,23,8,0]],
  [8,5800,'peer',1,2,['2001:db8::2',5000,'relay','tcp','ip'],['example.local',5777,'host','udp','hostname'],[99,9010,700,53,12,3]],
  [12,6200,'peer',1,3,[null,0,'host','udp','hidden'],[null,0,'unknown','unknown','hidden'],[-1,9020,701,55,13,0]],
  [20,7000,'saved',20,0,2,[0,0]],[20,7000,'close'],
].map(v => JSON.stringify(v)).join('\n') + '\n';
const id = createHash('sha256').update(data).digest('hex');
const packed = gzipSync(data);
const [, , mode, host, pin, relay] = process.argv;

async function check() {
  if (mode === 'id') { console.log(id); return; }
  if (mode === 'check-file') {
    const raw = gunzipSync(readFileSync(0), { maxOutputLength: 25_000_000 });
    assert(raw.equals(Buffer.from(data)));
    console.log('Private retrieval matches synthetic original including observed endpoints');
    return;
  }
  const local = mode === 'loopback';
  assert(local || (mode === 'public' && isIPv4(relay) &&
    !/^(?:0|10|127|169\.254|192\.168|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[7-9]\d|1[0-2]\d))\./.test(relay)));
  assert(host === 'vps-40030206.quoll-basking.ts.net' && pin === 'sZZ-u4LEhZZFkzMGLHQrBPonmEwTrQ_ZuhFqzR5_pLM');
  const key = createPublicKey({key: {kty:'OKP',crv:'Ed25519',x:pin},format:'jwk'});
  const token = readFileSync(0,'ascii').trim();
  assert(/^[\w-]{43}$/.test(token));
  let seq = 0;
  async function send(status, { verb='POST', url=path, auth=false, source=origin, bytes=packed, length=bytes.length,
    headerOnly=false, drop=false, slow=false, preflight=false, wrong=false }={}) {
    seq++;
    const headers = { Origin:source, Connection:'close' };
    if (verb === 'POST') Object.assign(headers, { 'Content-Length':String(length), 'Content-Type':'application/gzip','X-Bundle-Id':id });
    if (auth || wrong) headers.Authorization = 'Bearer ' + (wrong ? 'q'.repeat(43) : token);
    if (headerOnly) headers.Expect = '100-continue';
    if (preflight) Object.assign(headers, {'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type,x-bundle-id'});
    return new Promise((resolve, reject) => {
      const req = request({ host, servername:host, port:local ? 8443 : 10000, family:4, path:url, method:verb,
        headers, agent:false, rejectUnauthorized:true, lookup: (_,opts,cb) => cb(null,local?'127.0.0.1':relay,4) }, res => {
        if (res.statusCode !== status) { reject(Error('check '+seq+' expected '+status+' received '+res.statusCode)); res.destroy(); return; }
        if (source !== origin && res.headers['access-control-allow-origin']) reject(Error('CORS'));
        if (preflight && res.headers['access-control-allow-origin'] !== origin) reject(Error('preflight'));
        if (drop) { res.destroy(); resolve(); return; }
        let answer = '';
        res.on('data', b => { answer += b; if (answer.length > 512) res.destroy(); });
        res.on('end', () => resolve(answer));
        res.on('error',reject);
      });
      req.on('continue', () => { req.destroy(); reject(Error('body accepted early')); });
      req.on('error',reject);
      req.setTimeout(20000,() => req.destroy(Error('timeout')));
      if (headerOnly) req.flushHeaders();
      else if (slow) { req.write(bytes.subarray(0,32)); setTimeout(() => req.end(bytes.subarray(32)),400); }
      else req.end(verb === 'POST' ? bytes : undefined);
    });
  }
  await send(404,{verb:'GET'});
  await send(404,{verb:'GET',url:'/'});
  await send(404,{verb:'GET',url:path+'/'+id});
  await send(404,{url:path+'/../secret'});
  await send(404,{url:path+'?list=1'});
  await send(204,{verb:'OPTIONS', preflight:true});
  await send(403,{source:'https://example.invalid',headerOnly:true});
  await send(401,{headerOnly:true});
  await send(401,{wrong:true,headerOnly:true});
  await send(413,{auth:true,length:25_000_001,headerOnly:true});
  await send(400,{auth:true,bytes:Buffer.alloc(50)});
  await send(200,{auth:true,slow:true,drop:true});
  const reply = await send(200,{auth:true});
  const receipt = JSON.parse(reply);
  assert(receipt.id === id && verify(null, Buffer.from('belt-log-v1:'+id),key,Buffer.from(receipt.signature,'base64url')));
  assert((await send(200,{auth:true})) === reply);
  console.log(mode,'TLS verified, negative tests passed, dropped response retried, same verified receipt',id);
}
check().catch(error => {
  console.error('Synthetic check failed', /^check \d+ expected \d+ received \d+$/.test(error.message) ? error.message :
    /^[A-Z_]{2,45}$/.test(error.code ?? '') ? error.code : 'transport or assertion');
  process.exitCode = 1;
});

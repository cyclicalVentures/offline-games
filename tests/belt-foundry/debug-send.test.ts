import { generateKeyPairSync, sign } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setLobby } from '../../src/lobby/role';
import * as store from '../../src/games/belt-foundry/debug/store';
import { upload, uploadProblem } from '../../src/games/belt-foundry/debug/send';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const endpoint = 'https://example.invalid/v1/belt/log';
const text = 'Synthetic match α';
const log = { id: 'test', header: { role: 'solo' }, bytes: Buffer.byteLength(text) } as store.LogInfo;
const signal = new AbortController().signal;
const send = (row = log) => upload(row, signal, () => {});

beforeEach(() => {
  vi.stubEnv('VITE_BELT_DEBUG_URL', endpoint);
  vi.stubEnv('VITE_BELT_DEBUG_PUBLIC', publicKey.export({ format: 'jwk' }).x!);
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('document', { hidden: false });
  vi.stubGlobal('fetch', vi.fn());
  vi.spyOn(store, 'readLog').mockResolvedValue(text);
  vi.spyOn(store, 'markUpload').mockResolvedValue();
});

afterEach(() => {
  setLobby();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it.each(['host', 'solo'] as const)('posts one credential-free %s log and accepts only a signed receipt', async role => {
  const selected = { ...log, header: { ...log.header, role } };
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    expect(url).toBe(endpoint);
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', keepalive: false,
      redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store' });
    const headers = new Headers(init!.headers);
    expect([...headers.keys()].sort()).toEqual(['content-type', 'x-bundle-id']);
    const id = headers.get('x-bundle-id');
    expect(store.markUpload).toHaveBeenCalledWith(selected, id, selected.bytes);
    const signature = sign(null, Buffer.from('belt-log-v1:' + id), privateKey).toString('base64url');
    const body = JSON.stringify({ id, signature });
    return new Response(body, { headers: { 'Content-Length': String(body.length) } });
  });
  const id = await send(selected);
  expect(store.markUpload).toHaveBeenLastCalledWith(selected, id, log.bytes, expect.any(String));
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('stops before POST if lobby access changes during preparation', async () => {
  vi.mocked(store.markUpload).mockImplementation(async () => { setLobby('guest'); });
  await expect(send()).rejects.toThrow('not-ready');
  expect(fetch).not.toHaveBeenCalled();
});

it('prevents guest, restoring, hidden, offline and cancelled sends', async () => {
  for (const side of ['guest', 'restoring'] as const) {
    setLobby(side);
    await expect(send()).rejects.toThrow('not-ready');
  }
  setLobby();
  await expect(send({ ...log, header: { role: 'guest' } } as unknown as store.LogInfo)).rejects.toThrow('not-ready');
  await expect(upload(log, AbortSignal.abort(), () => {})).rejects.toThrow();
  vi.stubGlobal('document', { hidden: true });
  await expect(send()).rejects.toThrow('not-ready');
  vi.stubGlobal('document', { hidden: false });
  vi.stubGlobal('navigator', { onLine: false });
  await expect(send()).rejects.toThrow('not-ready');
  expect(store.readLog).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it.each([[401, '', 'does not accept'], [403, '', 'does not accept'], [429, '602', '11 min'],
  [429, '', 'Retry later'], [503, '', 'unavailable'], [507, '', 'storage is full']] as const)(
  'leaves a pending upload after HTTP %i with retry time "%s"', async (status, retry, expected) => {
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status, headers: retry ? { 'Retry-After': retry } : {} }));
    await expect(send().catch(uploadProblem)).resolves.toContain(expected);
    expect(store.markUpload).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

it('keeps a failed receipt pending and refuses to retry changed bytes', async () => {
  vi.mocked(fetch).mockImplementation(async (_, init) => {
    const id = new Headers(init!.headers).get('x-bundle-id');
    const body = JSON.stringify({ id, signature: 'A'.repeat(86) });
    return new Response(body, { headers: { 'Content-Length': String(body.length) } });
  });
  await expect(send()).rejects.toThrow('receipt');
  const [, id, bytes] = vi.mocked(store.markUpload).mock.calls[0];
  vi.mocked(store.readLog).mockResolvedValue(text + 'changed');
  await expect(send({ ...log, pending: { id, bytes } })).rejects.toThrow('changed');
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(store.markUpload).toHaveBeenCalledTimes(1);
});

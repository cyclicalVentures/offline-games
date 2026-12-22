import { expect, it } from 'vitest';
import { zlibSync } from 'fflate';
import { verifyPublisher, verifyRelease } from '../src/peer-update/release';

it('only accepts a signed list from its pinned publisher and restricts files to release assets', async () => {
  const algorithm = { name: 'ECDSA', namedCurve: 'P-256' },
    signing = { name: 'ECDSA', hash: 'SHA-256' };
  const pair = await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']);
  const key = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const asset = { path: 'index.html', size: 16, hash: 'ab'.repeat(32) };
  const bundle = async (extra: (typeof asset)[]) => {
    const bytes = new TextEncoder().encode(
      JSON.stringify({ format: 1, version: '0.3.1-b0101.0123', built: 10, files: [asset, ...extra] }),
    );
    const signature = new Uint8Array(await crypto.subtle.sign(signing, pair.privateKey, bytes));
    const zip = zlibSync(bytes),
      b = new Uint8Array(signature.length + zip.length);
    b.set(signature);
    b.set(zip, signature.length);
    return b;
  };
  const b = await bundle([]);
  expect((await verifyPublisher(b, key)).files).toEqual([asset]);
  await expect(verifyRelease(b)).rejects.toThrow(/signature/);
  b[5] ^= 1;
  await expect(verifyPublisher(b, key)).rejects.toThrow(/signature/);
  for (const path of ['../index.html', 'sw.js', 'index.html', '//example.com/app.js'])
    await expect(verifyPublisher(await bundle([{ ...asset, path }]), key)).rejects.toThrow(/format/);
});

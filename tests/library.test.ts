import { expect, it } from 'vitest';
import { Messages, pieces } from '../src/library/table-link';
import { checked } from '../src/library/packages';

it('reassembles a large JSON message with split UTF-8 characters on its own connection', () => {
  const one = new Messages(),
    two = new Messages();
  const large = { type: 'event', data: { from: 'host', payload: { name: 'Mika ⚓'.repeat(24000) } } };
  const parts = pieces(large);
  expect(parts.length).toBeGreaterThan(8);
  expect(one.read('ping')).toBeUndefined();
  expect(one.read(Uint8Array.of(1, 2, 3).buffer)).toBeUndefined();
  for (const part of parts.slice(0, -1)) {
    expect(part.length).toBeLessThan(16384);
    expect(one.read(part.buffer)).toBeUndefined();
  }
  const tiny = { type: 'hello' };
  expect(two.read(pieces(tiny)[0].buffer)).toEqual(tiny);
  expect(one.read(parts.at(-1)!.buffer)).toEqual(large);
  expect(one.read(pieces(tiny)[0].buffer)).toEqual(tiny);
  expect(() => pieces('x'.repeat(2 * 1024 * 1024))).toThrow();
});
it('only starts a browser package with the expected length limit and digest', async () => {
  const file = {
    name: 'test',
    sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    maxBytes: 3,
  };
  const bytes = (s: string) => new TextEncoder().encode(s).buffer;
  expect(await checked(bytes('abc'), file)).toEqual(bytes('abc'));
  await expect(checked(bytes('abd'), file)).rejects.toThrow('changed');
  await expect(checked(bytes('abcd'), file)).rejects.toThrow('changed');
});

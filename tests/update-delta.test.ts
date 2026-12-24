import { expect, it } from 'vitest';
import {
  assemble,
  decodeParts,
  describeFile,
  encodeParts,
  hashBytes,
  Inventory,
  PART_LIMIT,
  splitFile,
} from '../src/peer-update/delta.js';

function sample(n: number) {
  const bytes = new Uint8Array(n);
  let state = 0x772912;
  for (let i = 0; i < n; i++) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    bytes[i] = state >>> 24;
  }
  return bytes;
}

it('finds matching bytes after a prefix insertion, under a different filename', async () => {
  const old = sample(180000);
  const next = Uint8Array.of(3, 7, 4, ...old.subarray(0, 4000));
  const data = new Uint8Array(old.length + 3);
  data.set(next);
  data.set(old.subarray(4000), next.length);
  const inventory = new Inventory();
  await inventory.add(old);
  const asset = { path: 'entry-new.js', size: data.length, hash: await hashBytes(data) };
  const parts = await describeFile(data);
  expect(decodeParts(encodeParts(parts), data.length)).toEqual(parts);
  const ranges: number[][] = [];
  const read = async (offset: number, size: number) => {
    ranges.push([offset, size]);
    return data.subarray(offset, offset + size);
  };
  expect(await assemble(asset, parts, inventory, read)).toEqual(data);
  expect(ranges).toEqual([[0, parts[0][0]]]);
  await assemble(asset, parts, inventory, read);
  expect(ranges).toHaveLength(1);
});

it('resumes after an interrupted transfer and verifies chunks before reusing them', async () => {
  const bytes = sample(62000);
  const parts = await describeFile(bytes);
  const inventory = new Inventory();
  const target = { size: bytes.length, hash: await hashBytes(bytes) };
  const ranges: number[] = [];
  const read = async (offset: number, size: number) => {
    ranges.push(offset);
    if (ranges.length === 2) throw Error('unplugged');
    return bytes.subarray(offset, offset + size);
  };
  await expect(assemble(target, parts, inventory, read)).rejects.toThrow('unplugged');
  expect(inventory.files.has(target.hash)).toBe(false);
  await expect(assemble(target, parts, inventory, async (_, n) => new Uint8Array(n))).rejects.toThrow(
    /verification/,
  );
  expect(inventory.parts.size).toBe(1);
  await expect(assemble(target, parts, inventory, read)).resolves.toEqual(bytes);
  expect(ranges.slice(0, 3)).toEqual([0, parts[0][0], parts[0][0]]);
  const bad = { ...target, hash: 'f'.repeat(64) };
  await expect(assemble(bad, parts, inventory, read)).rejects.toThrow(/file did not verify/);
  expect(inventory.files.has(bad.hash)).toBe(false);
});

it('rejects malformed lists and enforces the chunk size limit', async () => {
  for (const n of [0, 1, 2047, 2048, PART_LIMIT, PART_LIMIT * 4 + 7]) {
    const pieces = splitFile(new Uint8Array(n));
    expect(pieces.reduce((s, b) => s + b.length, 0)).toEqual(n);
    expect(pieces.every((p) => p.length > 0 && p.length <= PART_LIMIT)).toBe(true);
  }
  const bytes = sample(23456);
  const table = encodeParts(await describeFile(bytes));
  expect(() => decodeParts(table.subarray(1), bytes.length)).toThrow();
  expect(() => decodeParts(table, bytes.length + 1)).toThrow();
  new DataView(table.buffer).setUint16(0, PART_LIMIT + 1);
  expect(() => decodeParts(table, bytes.length)).toThrow();
});

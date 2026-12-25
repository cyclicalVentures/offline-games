export type Part = [size: number, hash: string];
export const PART_LIMIT: number;
export const ENTRY_SIZE: number;
export function splitFile(bytes: Uint8Array): Uint8Array[];
export function hashBytes(bytes: Uint8Array | ArrayBuffer): Promise<string>;
export function describeFile(bytes: Uint8Array): Promise<Part[]>;
export function encodeParts(parts: Part[]): Uint8Array<ArrayBuffer>;
export function decodeParts(bytes: Uint8Array, size: number): Part[];
export class Inventory {
  files: Map<string, Uint8Array>;
  parts: Map<string, Uint8Array>;
  add(bytes: Uint8Array): Promise<void>;
  scan(cachesToRead: Cache[]): Promise<this>;
}
export function assemble(
  file: { size: number; hash: string },
  parts: Part[],
  inventory: Inventory,
  read: (offset: number, size: number, hash: string) => Promise<Uint8Array>,
): Promise<Uint8Array>;

type Build = { built: number; version: string };
export function canAdvance(current: Build, next: Build): boolean;

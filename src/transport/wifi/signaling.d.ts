export interface PairCode {
  id: string;
  description: RTCSessionDescriptionInit;
}
export function newId(): string;
export function makeCode(id: string, description: RTCSessionDescriptionInit): string;
export function readCode(value: string, kind: 'offer' | 'answer', id?: string): PairCode;
export function drawQr(canvas: HTMLCanvasElement, code: string): void;
export function sizeQr(canvas: HTMLCanvasElement): void;
export function toBase32(data: Uint8Array): string;
export function fromBase32(data: string): Uint8Array;

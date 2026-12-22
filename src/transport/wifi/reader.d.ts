import type {PairCode} from './signaling';
export function openReader(kind:'offer'|'answer', mode:'camera'|'paste', id?:string):Promise<PairCode|null>;
export function closeReader():void;

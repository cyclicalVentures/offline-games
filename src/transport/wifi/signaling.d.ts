export interface PairCode {id:string; description:RTCSessionDescriptionInit}
export function readCode(value:string, kind:'offer'|'answer', id?:string):PairCode;
export function drawQr(canvas:HTMLCanvasElement,code:string):void;
export function sizeQr(canvas:HTMLCanvasElement):void;

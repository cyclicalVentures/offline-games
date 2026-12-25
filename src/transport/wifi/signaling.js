import { deflateSync, inflateSync } from "fflate";
import qrcode from "qrcode-generator";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const maxDescription = 32768;
const maxCode = 24000;
// A shared compression dictionary keeps the common SDP boilerplate out of the QR.
// The original browser description, including its local .local names, is restored verbatim.
const sdpTerms = [
  "v=0", "o=- 0 2 IN IP4 127.0.0.1", "s=-", "t=0 0", "a=group:BUNDLE 0", "a=extmap-allow-mixed",
  "a=msid-semantic: WMS", "m=application 9 UDP/DTLS/SCTP webrtc-datachannel", "c=IN IP4 0.0.0.0",
  "a=candidate:0 1 udp 2113937151 local.local 9 typ host generation 0 network-cost 999",
  "a=end-of-candidates", "a=ice-ufrag:", "a=ice-pwd:", "a=ice-options:trickle",
  "a=fingerprint:sha-256", "a=setup:actpass", "a=mid:0", "a=sctp-port:5000",
  "a=max-message-size:262144", "a=setup:active", "a=setup:passive", "a=ice-options:trickle renomination", ""
];
const dictionary = new TextEncoder().encode(JSON.stringify(["", "offer", sdpTerms.join("\r\n")]));

export function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2, "0")).join("");
}

// Base32 keeps the entire compressed offer in the QR alphanumeric alphabet.
export function toBase32(bytes) {
  let bits = 0;
  let value = 0;
  let result = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      result += alphabet[(value >>> bits) & 31];
    }
  }
  if (bits) result += alphabet[(value << (5 - bits)) & 31];
  return result;
}

export function fromBase32(text) {
  const bytes = new Uint8Array(Math.floor(text.length * 5 / 8));
  let bits = 0;
  let value = 0;
  let index = 0;
  for (const char of text) {
    value = (value << 5) | alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes[index++] = (value >>> bits) & 255;
    }
  }
  return bytes;
}

function candidates(sdp) {
  return sdp.split(/\r?\n/).filter(line => line.startsWith("a=candidate:"));
}

export function includesLocalAddress(sdp) {
  return candidates(sdp).some(line => / typ host(?:\s|$)/.test(line));
}

export function makeCode(id, description) {
  const sdp = description.sdp.split(/\r?\n/)
    .filter(line => !line.startsWith("a=candidate:") || / typ host(?:\s|$)/.test(line))
    .join("\r\n");
  const bytes = new TextEncoder().encode(JSON.stringify([id, description.type, sdp]));
  if (bytes.length > maxDescription) throw new Error("The local connection details are too large. Try again with only the Wi-Fi connection active.");
  const code = "DL1-" + toBase32(deflateSync(bytes, { level: 7, dictionary }));
  if (code.length > maxCode) throw new Error("The connection details exceed the size of a Decklink code.");
  return code;
}

export function readCode(input, expectedType, expectedId) {
  if (typeof input !== "string" || input.length > maxCode * 2) throw new Error("This pairing code is too long.");
  const text = input.replace(/\s/g, "").toUpperCase();
  if (text.length > maxCode || !/^DL1-[A-Z2-7]+$/.test(text)) throw new Error("Use a complete Decklink code beginning with DL1-.");
  let payload;
  try {
    const buffer = new Uint8Array(maxDescription + 1);
    const bytes = inflateSync(fromBase32(text.slice(4)), { out: buffer, dictionary });
    if (bytes.length > maxDescription) throw new Error();
    payload = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error("This code could not be read. Scan again or paste the full code.");
  }
  if (!Array.isArray(payload) || payload.length !== 3) throw new Error("This is not a Decklink session code.");
  const [id, type, sdp] = payload;
  if (typeof id !== "string" || !/^[a-f0-9]{16}$/.test(id) || !["offer", "answer"].includes(type) || typeof sdp !== "string") {
    throw new Error("The session details are incomplete. Request a fresh code.");
  }
  if (type !== expectedType) throw new Error(expectedType === "offer" ? "That is a reply code. Scan the host’s first code to join." : "That is a host code. Scan the reply shown on the joining device.");
  if (expectedId && id !== expectedId) throw new Error("That reply belongs to a different session. Use the reply for the current host code.");
  const streams = sdp.split(/\r?\n/).filter(line => line.startsWith("m="));
  if (streams.length !== 1 || !streams[0].startsWith("m=application ") || !sdp.startsWith("v=0") ||
      !includesLocalAddress(sdp) || candidates(sdp).some(line => !/ typ host(?:\s|$)/.test(line))) {
    throw new Error("This code does not describe a local data channel. Create a new session on the other device.");
  }
  return { id, description: { type, sdp } };
}

export function drawQr(canvas, code) {
  const qr = qrcode(0, "M");
  qr.addData(code, "Alphanumeric");
  qr.make();
  const modules = qr.getModuleCount();
  const quietZone = 4;
  const unit = 7;
  canvas.dataset.grid = String(modules + quietZone * 2);
  canvas.width = canvas.height = (modules + quietZone * 2) * unit;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#0a222b";
  for (let row = 0; row < modules; row++) {
    for (let col = 0; col < modules; col++) {
      if (qr.isDark(row, col)) ctx.fillRect((col + quietZone) * unit, (row + quietZone) * unit, unit, unit);
    }
  }
}

export function sizeQr(canvas) {
  const columns = Number(canvas.dataset.grid);
  const rowWidth = canvas.parentElement.clientWidth;
  if (!columns || !rowWidth) return;
  const target = Math.min(318, rowWidth * (matchMedia("(max-width: 31rem)").matches ? 1 : 0.64));
  const scale = devicePixelRatio || 1;
  const modulePixels = Math.max(1, Math.floor((target - 2) * scale / columns));
  canvas.style.width = (modulePixels * columns / scale + 2) + "px";
}

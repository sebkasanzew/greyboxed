const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const BASE64_DECODE_TABLE = new Int16Array(128).fill(-1);
for (let i = 0; i < BASE64_ALPHABET.length; i += 1) {
  BASE64_DECODE_TABLE[BASE64_ALPHABET.charCodeAt(i)] = i;
}

export function encodeBytesToBase64(bytes: Uint8Array): string {
  if (bytes.length === 0) {
    return "";
  }
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];
    const triple = (b0 << 16) | ((b1 ?? 0) << 8) | (b2 ?? 0);
    const c0 = BASE64_ALPHABET.charAt((triple >>> 18) & 0x3f);
    const c1 = BASE64_ALPHABET.charAt((triple >>> 12) & 0x3f);
    const c2 = b1 !== undefined ? BASE64_ALPHABET.charAt((triple >>> 6) & 0x3f) : "=";
    const c3 = b2 !== undefined ? BASE64_ALPHABET.charAt(triple & 0x3f) : "=";
    chunks.push(c0 + c1 + c2 + c3);
  }
  return chunks.join("");
}

function decodeBase64Char(
  input: string,
  index: number,
  onError: (message: string) => Error,
): number {
  const code = input.charCodeAt(index);
  const value = code < 128 ? (BASE64_DECODE_TABLE[code] ?? -1) : -1;
  if (value === -1) {
    throw onError(`Invalid base64 character at index ${String(index)}`);
  }
  return value;
}

function countTrailingPadding(encoded: string): number {
  const len = encoded.length;
  if (encoded[len - 1] !== "=") {
    return 0;
  }
  return encoded[len - 2] === "=" ? 2 : 1;
}

function decodeBase64Quad(
  encoded: string,
  offset: number,
  padding: number,
  output: Uint8Array,
  outIndex: number,
  onError: (message: string) => Error,
): number {
  const v0 = decodeBase64Char(encoded, offset, onError);
  const v1 = decodeBase64Char(encoded, offset + 1, onError);
  const v2 = padding === 2 ? 0 : decodeBase64Char(encoded, offset + 2, onError);
  const v3 = padding >= 1 ? 0 : decodeBase64Char(encoded, offset + 3, onError);
  const triple = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;

  output[outIndex] = (triple >>> 16) & 0xff;
  if (padding === 2) {
    return outIndex + 1;
  }
  output[outIndex + 1] = (triple >>> 8) & 0xff;
  if (padding === 1) {
    return outIndex + 2;
  }
  output[outIndex + 2] = triple & 0xff;
  return outIndex + 3;
}

export function decodeBase64Bytes(
  encoded: string,
  onError: (message: string) => Error,
): Uint8Array {
  const len = encoded.length;
  if (len === 0) {
    return new Uint8Array(0);
  }
  if (len % 4 !== 0) {
    throw onError(`Invalid base64 length: ${String(len)}`);
  }
  const trailingPadding = countTrailingPadding(encoded);
  const output = new Uint8Array((len / 4) * 3 - trailingPadding);
  let outIndex = 0;
  for (let i = 0; i < len; i += 4) {
    const padding = i + 4 === len ? trailingPadding : 0;
    outIndex = decodeBase64Quad(encoded, i, padding, output, outIndex, onError);
  }
  return output;
}

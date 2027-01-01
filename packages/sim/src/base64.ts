const WHITESPACE_PATTERN = /\s/;

export function encodeBytesToBase64(bytes: Uint8Array): string {
  return bytes.toBase64();
}

export function decodeBase64Bytes(
  encoded: string,
  onError: (message: string) => Error,
): Uint8Array {
  if (encoded.length % 4 !== 0) {
    throw onError(`Invalid base64 length: ${String(encoded.length)}`);
  }
  if (WHITESPACE_PATTERN.test(encoded)) {
    throw onError("Invalid base64 string: whitespace is not allowed");
  }
  try {
    return Uint8Array.fromBase64(encoded, { lastChunkHandling: "strict" });
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) {
      throw onError(error.message);
    }
    throw error;
  }
}

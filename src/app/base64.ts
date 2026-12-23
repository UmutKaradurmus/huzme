export function toBase64(bytes: Uint8Array): string {
  let s = '';
  // In chunks: spreading a long array into one call overflows the stack.
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}

/** Returns an empty array for anything that is not base64. */
export function fromBase64(text: string): Uint8Array {
  try { return Uint8Array.from(atob(text), (c) => c.charCodeAt(0)); } catch { return new Uint8Array(); }
}

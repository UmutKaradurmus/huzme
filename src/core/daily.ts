/** Everyone gets the same chambers on the same UTC day. `day` is YYYY-MM-DD. */
export function dailySeed(day: string): number {
  let h = 0x811c9dc5;
  for (const c of `huzme:${day}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  return h >>> 0;
}

/**
 * Checks a language model the text reader cached on this device. A model file starts with a
 * table: how many parts it has, then where each part begins (-1 for a part it doesn't have). In a
 * file cut short (a tab closed mid-download, a full disk) some part begins past the end. Such a
 * copy stays cached and breaks every later read, so it has to be found and dropped.
 */
export function modelLooksWhole(data: unknown): boolean {
  if (!(data instanceof Uint8Array) || data.byteLength < 16) return false;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const parts = view.getInt32(0, true);
  if (parts <= 0 || parts > 64 || 4 + parts * 8 > data.byteLength) return false;
  for (let i = 0; i < parts; i++) {
    const at = Number(view.getBigInt64(4 + i * 8, true));
    if (at < -1 || at >= data.byteLength) return false;
  }
  return true;
}

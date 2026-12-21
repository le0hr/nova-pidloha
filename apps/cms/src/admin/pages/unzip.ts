export type Entry = { name: string; read: () => Promise<Blob> };

/** Files of a zip archive, read in the browser: the server only ever gets single pictures. */
export async function unzip(file: Blob): Promise<Entry[]> {
  const tail = new DataView(await file.slice(Math.max(0, file.size - 66000)).arrayBuffer());
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('архів пошкоджено');
  const count = tail.getUint16(end + 10, true), size = tail.getUint32(end + 12, true), start = tail.getUint32(end + 16, true);
  if (count === 0xffff || start === 0xffffffff) throw new Error('архів завеликий, розділіть його');
  const buffer = await file.slice(start, start + size).arrayBuffer(), view = new DataView(buffer), entries: Entry[] = [];
  for (let at = 0, i = 0; i < count; i += 1) {
    const flags = view.getUint16(at + 8, true), method = view.getUint16(at + 10, true), packed = view.getUint32(at + 20, true), length = view.getUint16(at + 28, true), offset = view.getUint32(at + 42, true);
    const bytes = new Uint8Array(buffer, at + 46, length);
    let name: string;
    // Windows archives keep Cyrillic names in the old DOS code page.
    try { name = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { name = new TextDecoder('ibm866').decode(bytes); }
    at += 46 + length + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (name.endsWith('/') || name.startsWith('__MACOSX')) continue;
    entries.push({ name, read: async () => {
      if (flags & 1) throw new Error('архів із паролем');
      const head = new DataView(await file.slice(offset, offset + 30).arrayBuffer()), from = offset + 30 + head.getUint16(26, true) + head.getUint16(28, true), body = file.slice(from, from + packed);
      if (method === 0) return body;
      if (method !== 8) throw new Error('невідоме стиснення');
      return new Response(body.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
    } });
  }
  return entries;
}

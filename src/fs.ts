import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { ENGINE_HTML, ENGINE_VERSION } from './engine.generated';
import { GUIDE_BASE64 } from './guide.generated';
import { native } from './native';
import type { Stroke } from './ui';

// كل شيء داخل مجلد واحد خاص بالتطبيق: محرك العرض والملفات والأغلفة وبيانات المكتبة
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const dir = new Directory(Paths.document, 'reader');
const f = (n: string) => new File(dir, n);

export const rootUri = dir.uri;
export const pdfUri = (id: string) => f(id + '.pdf').uri;
export const thumbUri = (id: string) => f(id + '.jpg').uri;

export function prepareEngine(): string {
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const name = `engine-${ENGINE_VERSION}.html`;
  const html = f(name);
  if (!html.exists) {
    for (const x of dir.list()) if (x instanceof File && x.name.startsWith('engine-')) x.delete();
    // اكتب باسم مؤقت أولًا حتى لا يبقى ملف ناقص لو أُغلق التطبيق أثناء الكتابة
    const tmp = f('tmp.html');
    tmp.writeSync(ENGINE_HTML);
    tmp.rename(name);
  }
  return f(name).uri;
}
export function readJson<T>(name: string): T | null {
  for (const n of [name + '.json', name + '.bak']) {
    try {
      const x = f(n);
      if (x.exists) return JSON.parse(x.textSync());
    } catch {}
  }
  return null;
}
export function writeJson(name: string, v: unknown) {
  const main = f(name + '.json');
  try {
    if (main.exists) main.copySync(f(name + '.bak'), { overwrite: true });
  } catch {}
  main.writeSync(JSON.stringify(v));
}
export async function importPdf(id: string, from: string): Promise<number> {
  const to = f(id + '.pdf');
  await new File(from).copy(to, { overwrite: true });
  return to.size;
}
export function writeGuide(id: string): number {
  const to = f(id + '.pdf');
  to.writeSync(GUIDE_BASE64, { encoding: 'base64' });
  return to.size;
}
export const writeThumb = (id: string, dataUrl: string) => f(id + '.jpg').writeSync(dataUrl.split(',')[1], { encoding: 'base64' });
export function removeBook(id: string) {
  for (const n of [id + '.pdf', id + '.jpg', `ink-${id}.json`, `ink-${id}.bak`]) {
    try {
      const x = f(n);
      if (x.exists) x.delete();
    } catch {}
  }
}
export function nameOf(uri: string): string {
  try {
    return new File(uri).name || '';
  } catch {
    return '';
  }
}
// نسخة مؤقتة باسم الملف الحقيقي حتى يصل بالاسم الصحيح عند المشاركة
export function shareCopy(id: string, name: string): string {
  const to = new File(Paths.cache, name.replace(/[\\/:*?"<>|#%]/g, ' ').trim() + '.pdf');
  f(id + '.pdf').copySync(to, { overwrite: true });
  return to.uri;
}

/* ملفات يبنيها المحرك: تصل على دفعات وتُكتب بالتتابع */
export function outStart(key: string): string {
  const x = f('out-' + key + '.pdf');
  x.writeSync('');
  return x.uri;
}
export const outAppend = (uri: string, b64: string) => new File(uri).writeSync(b64, { encoding: 'base64', append: true });
export function moveIn(id: string, uri: string): number {
  new File(uri).moveSync(f(id + '.pdf'), { overwrite: true });
  return f(id + '.pdf').size;
}
export function shareOut(uri: string, name: string): string {
  const to = new File(Paths.cache, name.replace(/[\\/:*?"<>|#%]/g, ' ').trim() + '.pdf');
  new File(uri).moveSync(to, { overwrite: true });
  return to.uri;
}
// صور المسح تُنسخ لمجلد التطبيق حتى يستطيع المحرك قراءتها
export async function takeImage(from: string): Promise<string> {
  const x = f('img-' + uid() + '.img');
  await new File(from).copy(x, { overwrite: true });
  return x.uri;
}
export const drop = (uri: string) => {
  try {
    const x = new File(uri);
    if (x.exists) x.delete();
  } catch {}
};
export function cleanTemp() {
  try {
    for (const x of dir.list()) if (x instanceof File && /^(out-|img-)/.test(x.name)) x.delete();
  } catch {}
}

/* الكتابة بالإصبع لكل ملف في ملف مستقل، وتُحفظ بعد لحظة من آخر خط */
const inks = new Map<string, Stroke[]>();
const inkT = new Map<string, ReturnType<typeof setTimeout>>();
export function getInk(id: string): Stroke[] {
  if (!inks.has(id)) inks.set(id, readJson<Stroke[]>('ink-' + id) ?? []);
  return inks.get(id)!;
}
export function setInk(id: string, v: Stroke[]) {
  inks.set(id, v);
  clearTimeout(inkT.get(id));
  inkT.set(id, setTimeout(() => writeJson('ink-' + id, v), 300));
}

/* ===== النسخة الاحتياطية: ملف ZIP عادي بلا ضغط (ملفات PDF مضغوطة أصلًا) ===== */
const enc = (t: string) => new TextEncoder().encode(t);
let table: Uint32Array | null = null;
function crcOf(b: Uint8Array): number {
  table ??= Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n >>> 0; });
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const STEP = 1 << 20;
export async function backup(manifest: object, ids: string[], on: (part: number) => void): Promise<string> {
  const stamp = new Date();
  const name = `PDF-Reader-Backup-${stamp.getFullYear()}-${String(stamp.getMonth() + 1).padStart(2, '0')}-${String(stamp.getDate()).padStart(2, '0')}.zip`;
  const to = new File(Paths.cache, name);
  if (to.exists) to.delete();
  to.create();
  const h = to.open(FileMode.WriteOnly);
  const central: Uint8Array[] = [];
  let at = 0;
  const date = ((stamp.getFullYear() - 1980) << 9) | ((stamp.getMonth() + 1) << 5) | stamp.getDate(), time = (stamp.getHours() << 11) | (stamp.getMinutes() << 5);
  const head = (n: Uint8Array, crc: number, size: number, off: number | null) => {
    const c = off != null, b = new Uint8Array((c ? 46 : 30) + n.length), v = new DataView(b.buffer);
    v.setUint32(0, c ? 0x02014b50 : 0x04034b50, true);
    let p = 4;
    if (c) { v.setUint16(p, 20, true); p += 2; }
    v.setUint16(p, 20, true); v.setUint16(p + 2, 0x800, true); v.setUint16(p + 6, time, true); v.setUint16(p + 8, date, true);
    v.setUint32(p + 10, crc, true); v.setUint32(p + 14, size, true); v.setUint32(p + 18, size, true); v.setUint16(p + 22, n.length, true);
    if (c) v.setUint32(42, off!, true);
    b.set(n, c ? 46 : 30);
    return b;
  };
  try {
    const entry = async (n: string, src: Uint8Array | File) => {
      const nb = enc(n), size = src instanceof File ? src.size : src.length;
      if (at + size > 0xf0000000) throw new Error('big');
      const crc = src instanceof File ? await native.crc32(src.uri) : crcOf(src);
      const off = at, hb = head(nb, crc, size, null);
      await h.writeBytes(hb);
      at += hb.length;
      if (src instanceof File) {
        const r = src.open(FileMode.ReadOnly);
        try { for (let left = size; left > 0;) { const b = await r.readBytes(Math.min(STEP, left)); if (!b.length) throw new Error('read'); await h.writeBytes(b); left -= b.length; } } finally { r.close(); }
      } else await h.writeBytes(src);
      at += size;
      central.push(head(nb, crc, size, off));
    };
    await entry('manifest.json', enc(JSON.stringify(manifest)));
    for (let i = 0; i < ids.length; i++) {
      for (const n of [ids[i] + '.pdf', ids[i] + '.jpg']) if (f(n).exists) await entry(n, f(n));
      const ink = getInk(ids[i]);
      if (ink.length) await entry(`ink-${ids[i]}.json`, enc(JSON.stringify(ink)));
      on((i + 1) / ids.length);
    }
    const start = at;
    for (const b of central) { await h.writeBytes(b); at += b.length; }
    const e = new Uint8Array(22), v = new DataView(e.buffer);
    v.setUint32(0, 0x06054b50, true); v.setUint16(8, central.length, true); v.setUint16(10, central.length, true); v.setUint32(12, at - start, true); v.setUint32(16, start, true);
    await h.writeBytes(e);
  } finally {
    h.close();
  }
  return to.uri;
}
/* يقرأ النسخة، ويستدعي pick ليختار الملفات المطلوبة، ثم يستخرجها ويتأكد من سلامتها */
export async function restore(from: string, pick: (manifest: any) => string[], on: (part: number) => void): Promise<string[]> {
  const tmp = new File(Paths.cache, 'restore.zip');
  await new File(from).copy(tmp, { overwrite: true });
  const h = tmp.open(FileMode.ReadOnly);
  const read = async (o: number, n: number) => { h.offset = o; const parts: Uint8Array[] = []; let got = 0; while (got < n) { const b = await h.readBytes(n - got); if (!b.length) throw new Error('short'); parts.push(b); got += b.length; } if (parts.length === 1) return parts[0]; const r = new Uint8Array(n); let p = 0; for (const b of parts) { r.set(b, p); p += b.length; } return r; };
  const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
  try {
    const size = tmp.size, tail = await read(Math.max(0, size - 65557), Math.min(size, 65557)), tv = view(tail);
    let e = tail.length - 22;
    while (e >= 0 && tv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('bad');
    const count = tv.getUint16(e + 10, true), cd = await read(tv.getUint32(e + 16, true), tv.getUint32(e + 12, true)), cv = view(cd);
    const files = new Map<string, { off: number; size: number; crc: number }>();
    for (let i = 0, p = 0; i < count; i++) {
      if (cv.getUint32(p, true) !== 0x02014b50) throw new Error('bad');
      const nl = cv.getUint16(p + 28, true), n = new TextDecoder().decode(cd.subarray(p + 46, p + 46 + nl));
      // أسماء معروفة فقط، حتى لا يكتب ملف غريب خارج مجلد التطبيق
      if (/^(manifest\.json|[a-z0-9]{4,30}\.(pdf|jpg)|ink-[a-z0-9]{4,30}\.json)$/.test(n) && cv.getUint16(p + 10, true) === 0) files.set(n, { off: cv.getUint32(p + 42, true), size: cv.getUint32(p + 24, true), crc: cv.getUint32(p + 16, true) });
      p += 46 + nl + cv.getUint16(p + 30, true) + cv.getUint16(p + 32, true);
    }
    const data = async (x: { off: number }) => { const l = view(await read(x.off, 30)); return x.off + 30 + l.getUint16(26, true) + l.getUint16(28, true); };
    const json = async (n: string) => { const x = files.get(n); return x && x.size < 6e7 ? JSON.parse(new TextDecoder().decode(await read(await data(x), x.size))) : null; };
    const manifest = await json('manifest.json');
    if (manifest?.app !== 'pdf-reader') throw new Error('bad');
    const ids = pick(manifest), done: string[] = [];
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      let ok = files.has(id + '.pdf');
      for (const n of [id + '.pdf', id + '.jpg']) {
        const x = files.get(n);
        if (!x || !ok) continue;
        const to = f(n);
        if (to.exists) to.delete();
        to.create();
        const w = to.open(FileMode.WriteOnly);
        try { let o = await data(x); for (let left = x.size; left > 0;) { const b = await read(o, Math.min(STEP, left)); await w.writeBytes(b); o += b.length; left -= b.length; } } finally { w.close(); }
        if (n.endsWith('.pdf') && (await native.crc32(to.uri)) !== x.crc) { ok = false; to.delete(); }
      }
      if (ok) { const ink = await json(`ink-${id}.json`).catch(() => null); if (Array.isArray(ink)) setInk(id, ink); done.push(id); }
      on((i + 1) / ids.length);
    }
    return done;
  } finally {
    h.close();
    drop(tmp.uri);
  }
}

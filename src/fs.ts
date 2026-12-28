import { Directory, File, Paths } from 'expo-file-system';
import { ENGINE_HTML, ENGINE_VERSION } from './engine.generated';
import { GUIDE_BASE64 } from './guide.generated';

// كل شيء داخل مجلد واحد خاص بالتطبيق: محرك العرض والملفات والأغلفة وبيانات المكتبة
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
  for (const n of [id + '.pdf', id + '.jpg']) {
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

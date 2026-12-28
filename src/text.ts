// تجهيز النص للنطق: فك الاختصارات والرموز، مع الاحتفاظ بموضع كل حرف في النص الأصلي حتى تُظلَّل الكلمة المنطوقة
export type Chunk = { text: string; lang: 'ar' | 'en'; map: number[] };
type S = { s: string; m: number[] };

const AR = /[\u0600-\u06ff\u0750-\u077f]/;
const LT = /[A-Za-z\u00c0-\u024f]/;

function sub(x: S, re: RegExp, to: string | ((m: RegExpExecArray) => string)): S {
  let s = '';
  const m: number[] = [];
  let at = 0;
  re.lastIndex = 0;
  for (let r = re.exec(x.s); r; r = re.exec(x.s)) {
    if (!r[0]) { re.lastIndex++; continue; }
    s += x.s.slice(at, r.index);
    for (let i = at; i < r.index; i++) m.push(x.m[i]);
    const t = typeof to === 'string' ? to : to(r);
    s += t;
    for (let i = 0; i < t.length; i++) m.push(x.m[r.index]);
    at = r.index + r[0].length;
  }
  s += x.s.slice(at);
  for (let i = at; i < x.s.length; i++) m.push(x.m[i]);
  return { s, m };
}

const D = '[\\d\u0660-\u0669]';
const both: [RegExp, string | ((m: RegExpExecArray) => string)][] = [
  [/[\u0640\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ''],
  [/\[[\d\u0660-\u0669]{1,3}(?:\s*[-–,،]\s*[\d\u0660-\u0669]{1,3})*\]/g, ''], // أرقام المراجع
  [/(?:[.·…_]\s?){4,}/g, '، '], // نقاط الفهارس
  [/[•▪●◦■◆★]/g, ' '],
];
const ar: typeof both = [
  [/https?:\/\/\S+|www\.\S+/g, 'رابط'],
  [/(^|[\s(])أ\.\s?د\.?(?=[\s/])\/?/g, m => m[1] + 'الأستاذ الدكتور'],
  [/(^|[\s(])د\.\s?(?=[\u0621-\u064a])/g, m => m[1] + 'الدكتور '],
  [/(^|[\s(])أ\.\s?(?=[\u0621-\u064a]{3})/g, m => m[1] + 'الأستاذ '],
  [/(^|[\s(])م\.\s?(?=[\u0621-\u064a]{3})/g, m => m[1] + 'المهندس '],
  [/(^|\s)(?:إلخ|الخ)(?=[\s.،)]|$)/g, m => m[1] + 'إلى آخره'],
  [/(^|[\s(])ق\.\s?م\.?(?=[\s)،]|$)/g, m => m[1] + 'قبل الميلاد'],
  [/(^|[\s(])ج\.\s?م\.?(?=[\s)،]|$)/g, m => m[1] + 'جنيه مصري'],
  [new RegExp(`(${D}{1,4})\\s?هـ?(?=[\\s.،)/]|$)`, 'g'), m => m[1] + ' هجرية'],
  [new RegExp(`(${D}{3,4})\\s?م(?=[\\s.،)]|$)`, 'g'), m => m[1] + ' ميلادية'],
  [new RegExp(`(^|[\\s(])ص\\s?[.:]?\\s?(?=${D})`, 'g'), m => m[1] + 'صفحة '],
  [/[%٪]/g, ' بالمئة'],
  [new RegExp(`\\$\\s?(${D}[\\d\u0660-\u0669.,٫٬]*)`, 'g'), m => m[1] + ' دولار'],
  [/\s&\s/g, ' و '],
  [new RegExp(`(${D})\\s?[×x]\\s?(?=${D})`, 'g'), m => m[1] + ' في '],
  [/\s=\s/g, ' يساوي '],
  [/°\s?م(?=[\s.،]|$)/g, ' درجة مئوية'],
];
const en: typeof both = [
  [/https?:\/\/\S+|www\.\S+/g, 'link'],
  [/\be\.\s?g\.,?/gi, 'for example,'],
  [/\bi\.\s?e\.,?/gi, 'that is,'],
  [/\betc\./g, 'et cetera.'],
  [/\bvs\.?(?=\s)/g, 'versus'],
  [/\bFigs?\.\s?(?=\d)/g, 'Figure '],
  [/\bNo\.\s?(?=\d)/g, 'number '],
  [/\bpp?\.\s?(?=\d)/g, 'page '],
  [/\bet al\./g, 'and others'],
  [/\s&\s/g, ' and '],
  [/\s=\s/g, ' equals '],
];

/* الجملة المختلطة تُقسَّم: العربي بصوت عربي والإنجليزي بصوت إنجليزي.
   كلمة لاتينية واحدة (PDF مثلًا) تبقى مع الصوت العربي حتى لا تتقطع الجملة. */
export function chunks(text: string, lang: 'ar' | 'en'): Chunk[] {
  const words: { a: number; b: number; l: 'ar' | 'en' | null }[] = [];
  for (const w of text.matchAll(/\S+/g)) {
    const l = AR.test(w[0]) ? 'ar' : LT.test(w[0]) ? 'en' : null;
    words.push({ a: w.index!, b: w.index! + w[0].length, l });
  }
  const runs: { a: number; b: number; l: 'ar' | 'en'; n: number }[] = [];
  for (const w of words) {
    const last = runs[runs.length - 1];
    if (last && (!w.l || w.l === last.l)) { last.b = w.b; if (w.l) last.n++; }
    else runs.push({ a: w.a, b: w.b, l: w.l ?? lang, n: w.l ? 1 : 0 });
  }
  const out: typeof runs = [];
  for (const r of runs) {
    const l = r.l === 'en' && lang === 'ar' && r.n < 2 ? 'ar' : r.l;
    const last = out[out.length - 1];
    if (last && last.l === l) { last.b = r.b; last.n += r.n; } else out.push({ ...r, l });
  }
  return out
    .map(r => {
      let x: S = { s: text.slice(r.a, r.b), m: Array.from({ length: r.b - r.a }, (_, i) => r.a + i) };
      for (const [re, to] of [...both, ...(r.l === 'ar' ? ar : en)]) x = sub(x, re, to);
      return { text: x.s, lang: r.l, map: x.m };
    })
    .filter(x => /[\p{L}\p{N}]/u.test(x.text));
}

import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, TextInput, View } from 'react-native';
import type { Msg } from './Engine';
import { drop, takeImage, thumbUri } from './fs';
import { native } from './native';
import { PageGrid } from './Reader';
import { Book, Folder, Group, Icon, inputFont, pagesText, Row, SegTabs, T, Tap, useUI } from './ui';

type Run = (f: string, ...a: unknown[]) => void;
type Bus = Set<(m: Msg) => void>;
export const Title = ({ t, sub }: { t: string; sub?: string }) => { const { c } = useUI(); return <View style={{ marginHorizontal: 4, marginBottom: 12 }}><T size={21} w="700">{t}</T>{!!sub && <T size={15} color={c.dim}>{sub}</T>}</View>; };
export function Btn({ t, onPress, soft, off, flex }: { t: string; onPress: () => void; soft?: boolean; off?: boolean; flex?: boolean }) {
  const { c } = useUI();
  return <Tap onPress={onPress} disabled={off} style={{ minHeight: 50, flex: flex ? 1 : undefined, borderRadius: 25, paddingHorizontal: 14, backgroundColor: soft ? c.soft : c.fill, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.4 : 1 }}><T w="600" color={soft ? undefined : '#fff'} style={{ textAlign: 'center' }}>{t}</T></Tap>;
}

/* "1-3، 7" ← أرقام الصفحات من الصفر */
export function parsePages(t: string, max: number): number[] {
  const set = new Set<number>();
  const s = t.replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x660));
  for (const m of s.matchAll(/(\d+)(?:\s*[-–:]\s*(\d+))?/g)) {
    let a = Number(m[1]), b = Number(m[2] ?? m[1]);
    if (a > b) [a, b] = [b, a];
    for (let i = Math.max(1, a); i <= Math.min(max, b); i++) set.add(i - 1);
  }
  return [...set].sort((x, y) => x - y);
}
const show = (a: number[]) => { const out: string[] = []; for (let i = 0; i < a.length; i++) { let j = i; while (a[j + 1] === a[j] + 1) j++; out.push(i === j ? String(a[i] + 1) : `${a[i] + 1}-${a[j] + 1}`); i = j; } return out.join('، '); };

export function Pages({ b, bus, run, onMake }: { b: Book; bus: Bus; run: Run; onMake: (parts: { pages: number[]; name: string }[]) => void }) {
  const { c } = useUI();
  const [tab, setTab] = useState<'pick' | 'every'>('pick');
  const [sel, setSel] = useState<number[]>([]);
  const [txt, setTxt] = useState('');
  const [n, setN] = useState('10');
  const thumbs = useRef<Record<number, string>>({});
  useEffect(() => () => run('freeThumbs'), []);
  const put = (a: number[]) => { setSel(a); setTxt(show(a)); };
  const rest = Array.from({ length: b.pages }, (_, i) => i).filter(i => !sel.includes(i));
  const every = Math.max(1, Math.round(Number(n.replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x660))) || 0)), parts = Math.ceil(b.pages / every);
  const input = { ...inputFont, height: 50, borderRadius: 25, backgroundColor: c.soft, color: c.ink, paddingHorizontal: 20, fontSize: 17, marginVertical: 12 } as const;
  return (
    <>
      <Title t="تقسيم وحذف صفحات" sub="الناتج ملف جديد، والأصل يبقى كما هو." />
      <SegTabs opts={[['pick', 'اختيار صفحات'], ['every', 'تقسيم متساوٍ']]} v={tab} on={setTab} />
      {tab === 'pick' ? (
        <>
          <TextInput value={txt} onChangeText={t => { setTxt(t); setSel(parsePages(t, b.pages)); }} placeholder="مثال: 1-5، 9" placeholderTextColor={c.dim} accessibilityLabel="أرقام الصفحات" style={input} />
          <View style={{ flexDirection: 'row', gap: 10, marginBottom: 16 }}>
            <Btn flex t={sel.length ? `استخراج ${pagesText(sel.length)}` : 'استخراج المحدد'} off={!sel.length} onPress={() => onMake([{ pages: sel, name: `${b.name} (${show(sel)})` }])} />
            <Btn flex soft t="حذف المحدد" off={!sel.length || !rest.length} onPress={() => onMake([{ pages: rest, name: b.name + ' (معدّل)' }])} />
          </View>
          <PageGrid id={b.id} pages={b.pages} start={0} thumbs={thumbs} bus={bus} run={run} on={i => put(sel.includes(i) ? sel.filter(x => x !== i) : [...sel, i].sort((x, y) => x - y))} mark={i => sel.includes(i)} />
        </>
      ) : (
        <>
          <T style={{ marginTop: 16, marginHorizontal: 4 }}>عدد الصفحات في كل ملف</T>
          <TextInput value={n} onChangeText={setN} keyboardType="number-pad" accessibilityLabel="عدد الصفحات في كل ملف" style={input} />
          <Btn t={parts > 1 && parts <= 50 ? `تقسيم إلى ${parts} ملفات` : parts > 50 ? 'العدد كبير، الحد 50 ملفًا' : 'كل الصفحات في ملف واحد'} off={parts < 2 || parts > 50} onPress={() => onMake(Array.from({ length: parts }, (_, k) => { const a = k * every, z = Math.min(b.pages, a + every); return { pages: Array.from({ length: z - a }, (_, i) => a + i), name: `${b.name} (${a + 1}-${z})` }; }))} />
        </>
      )}
    </>
  );
}

export function Merge({ books, first, onMake }: { books: Book[]; first?: string; onMake: (ids: string[], name: string) => void }) {
  const { c } = useUI();
  const [ids, setIds] = useState<string[]>(first ? [first] : []);
  const [name, setName] = useState('ملف مدموج');
  return (
    <>
      <Title t="دمج ملفات" sub="اختر الملفات بالترتيب الذي تريده." />
      <TextInput value={name} onChangeText={setName} accessibilityLabel="اسم الملف الجديد" style={[inputFont, { height: 50, borderRadius: 25, backgroundColor: c.soft, color: c.ink, paddingHorizontal: 20, fontSize: 17, marginBottom: 12 }]} />
      <Btn t={ids.length > 1 ? `دمج ${ids.length} ملفات` : 'اختر ملفين على الأقل'} off={ids.length < 2} onPress={() => onMake(ids, name.trim() || 'ملف مدموج')} />
      <Group style={{ backgroundColor: c.soft, marginTop: 14, marginBottom: 6 }}>
        {books.map((b, i) => {
          const k = ids.indexOf(b.id);
          return (
            <Tap key={b.id} onPress={() => setIds(k >= 0 ? ids.filter(x => x !== b.id) : [...ids, b.id])} accessibilityState={{ selected: k >= 0 }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderTopWidth: i ? 0.5 : 0, borderColor: c.line }}>
              <Image source={{ uri: thumbUri(b.id) }} style={{ width: 36, height: 50, borderRadius: 4, backgroundColor: '#fff' }} />
              <View style={{ flex: 1 }}><T w="600" numberOfLines={1}>{b.name}</T><T size={13} color={c.dim}>{pagesText(b.pages)}</T></View>
              <View style={{ width: 28, height: 28, borderRadius: 14, borderWidth: k >= 0 ? 0 : 1.5, borderColor: c.dim, backgroundColor: k >= 0 ? c.fill : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{k >= 0 && <T size={14} w="700" color="#fff">{k + 1}</T>}</View>
            </Tap>
          );
        })}
      </Group>
    </>
  );
}

export function FolderPick({ folders, cur, onPick, onNew }: { folders: Folder[]; cur?: string; onPick: (id?: string) => void; onNew: () => void }) {
  const { c } = useUI();
  return (
    <>
      <Title t="نقل إلى مجلد" />
      <Group style={{ backgroundColor: c.soft, marginBottom: 6 }}>
        <Row first icon="books" label="بدون مجلد" onPress={() => onPick(undefined)} end={!cur ? <Icon n="check" color={c.red} /> : undefined} />
        {folders.map(f => <Row key={f.id} icon="folder" label={f.name} onPress={() => onPick(f.id)} end={cur === f.id ? <Icon n="check" color={c.red} /> : undefined} />)}
        <Row icon="plus" label="مجلد جديد" onPress={onNew} />
      </Group>
    </>
  );
}

/* مراجعة الصفحات الممسوحة قبل حفظها PDF */
type Filter = 'none' | 'clean' | 'gray' | 'bw';
export function ScanReview({ first, camera, bus, run, onSave }: { first: string[]; camera: boolean; bus: Bus; run: Run; onSave: (uris: string[], name: string, o: { mode: Filter; size: 'a4' | 'fit' }) => void }) {
  const { c, toast } = useUI();
  const [list, setList] = useState(first);
  const [at, setAt] = useState(0);
  const [mode, setMode] = useState<Filter>('none');
  const [size, setSize] = useState<'a4' | 'fit'>('a4');
  const d = new Date();
  const [name, setName] = useState(`مستند ${d.getDate()}-${d.getMonth() + 1}-${d.getFullYear()}`);
  const pics = useRef<Record<string, string>>({});
  const [, tick] = useState(0);
  const saved = useRef(false);
  const all = useRef(new Set(first));
  useEffect(() => { const h = (m: Msg) => { if (m.t === 'preview') { pics.current[m.key] = m.d ?? 'bad'; tick(x => x + 1); } }; bus.add(h); return () => { bus.delete(h); if (!saved.current) all.current.forEach(drop); }; }, []);
  useEffect(() => { for (const u of list) if (!pics.current[u + '|' + mode]) run('preview', u + '|' + mode, u, mode); }, [list, mode]);
  const move = (k: number) => { const j = at + k; if (j < 0 || j >= list.length) return; const a = [...list]; [a[at], a[j]] = [a[j], a[at]]; setList(a); setAt(j); };
  const more = async () => { try { const u = await Promise.all((await native.scan(50)).map(takeImage)); u.forEach(x => all.current.add(x)); setList(l => [...l, ...u]); } catch { toast('تعذّر فتح الكاميرا'); } };
  const tool = (n: string, t: string, f: () => void, off?: boolean) => <Tap onPress={f} disabled={off} accessibilityLabel={t} style={{ flex: 1, height: 46, borderRadius: 23, backgroundColor: c.soft, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.35 : 1 }}><Icon n={n} size={20} /><T size={14} w="600">{t}</T></Tap>;
  return (
    <>
      <Title t="حفظ كملف PDF" sub={pagesText(list.length) + '. اضغط على صفحة لترتيبها أو حذفها.'} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        {list.map((u, i) => {
          const p = pics.current[u + '|' + mode];
          return (
            <Tap key={u} onPress={() => setAt(i)} accessibilityLabel={'صفحة ' + (i + 1)} accessibilityState={{ selected: at === i }} style={{ width: 88, alignItems: 'center' }}>
              <View style={{ width: 88, height: 118, borderRadius: 8, backgroundColor: '#fff', borderWidth: at === i ? 3 : 1, borderColor: at === i ? c.red : c.line, overflow: 'hidden', justifyContent: 'center' }}>{p && p !== 'bad' ? <Image source={{ uri: p }} resizeMode="contain" style={{ width: '100%', height: '100%' }} /> : p ? <T size={13} color="#6d6461" style={{ textAlign: 'center' }}>صورة غير مدعومة</T> : <ActivityIndicator color={c.red} />}</View>
              <T size={13}>{i + 1}</T>
            </Tap>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
        {tool('back', 'قبل', () => move(-1), at < 1)}
        {tool('bin', 'حذف', () => { setList(list.filter((_, i) => i !== at)); setAt(Math.max(0, at - 1)); }, list.length < 2)}
        {camera && tool('plus', 'صفحات', more)}
      </View>
      <SegTabs opts={[['none', 'أصلي'], ['clean', 'مستند'], ['gray', 'رمادي'], ['bw', 'أبيض وأسود']]} v={mode} on={setMode} />
      <View style={{ height: 10 }} />
      <SegTabs opts={[['a4', 'مقاس A4'], ['fit', 'مقاس الصورة']]} v={size} on={setSize} />
      <TextInput value={name} onChangeText={setName} accessibilityLabel="اسم الملف" style={[inputFont, { height: 50, borderRadius: 25, backgroundColor: c.soft, color: c.ink, paddingHorizontal: 20, fontSize: 17, marginVertical: 14 }]} />
      <Btn t="حفظ PDF" onPress={() => { saved.current = true; const ok = list.filter(u => pics.current[u + '|' + mode] !== 'bad'); all.current.forEach(u => { if (!ok.includes(u)) drop(u); }); onSave(ok, name.trim() || 'مستند', { mode, size }); }} />
    </>
  );
}

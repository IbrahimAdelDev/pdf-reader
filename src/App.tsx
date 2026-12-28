import { BlurTargetView } from 'expo-blur';
import * as DocumentPicker from 'expo-document-picker';
import { LinearGradient } from 'expo-linear-gradient';
import * as Sharing from 'expo-sharing';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, Appearance, Easing, Linking, Platform, StyleSheet, useColorScheme, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Engine, EngineRef, Msg } from './Engine';
import * as fs from './fs';
import { Favorites, Library, SettingsView } from './Library';
import { native } from './native';
import { Reader } from './Reader';
import { Prompt, SheetHost } from './Sheet';
import { FolderPick, Merge, Pages, ScanReview, Title } from './Tools';
import { VoiceSheet } from './VoiceSheet';
import { Book, Folder, Glass, Group, Hl, Stroke, Icon, pagesText, palette, Row, RTL, Settings, sizeText, T, Tap, UI, useBack, VRef } from './ui';

SplashScreen.preventAutoHideAsync().catch(() => {});
const DEF: Settings = { mode: 'auto', solid: false, tint: 'white', flow: 'v', rate: 1, trFrom: 'auto', trTo: 'auto', sigs: [] };
const TABS = [['books', 'المكتبة'], ['heart', 'المفضلة'], ['gear', 'الإعدادات']] as const;
const DIR = RTL ? -1 : 1;

export default function App() {
  return <SafeAreaProvider><Root /></SafeAreaProvider>;
}

function Root() {
  const ins = useSafeAreaInsets();
  const win = useWindowDimensions();
  const { width } = win;
  const eng = useRef<EngineRef>(null);
  const bus = useRef(new Set<(m: Msg) => void>()).current;
  const blur = useRef<VRef>(null);
  const [up, setUp] = useState(0); // يزيد كلما أصبح محرك العرض جاهزًا
  const [s, setS] = useState<Settings>(() => (fs.prepareEngine(), { ...DEF, ...fs.readJson<Settings>('settings') }));
  const [books, setBooks] = useState<Book[]>(() => (fs.readJson<Book[]>('library') ?? []).map(b => ({ ...b, hl: b.hl.map((h, k) => (h.i ? h : { ...h, i: 'h' + k + fs.uid() })) })));
  const [folders, setFolders] = useState<Folder[]>(() => fs.readJson<Folder[]>('folders') ?? []);
  const [folder, setFolder] = useState<string | null>(null);
  const [split, setSplit] = useState<number | null>(null);
  const [full, setFull] = useState({ width: 0, height: 0 });
  const booksRef = useRef(books);
  const [open, setOpen] = useState<string | null>(null);
  const [tab, setTab] = useState(0);

  /* المظهر */
  const sys = useColorScheme();
  const dark = s.mode === 'auto' ? sys === 'dark' : s.mode === 'dark';
  const c = palette(dark);
  useEffect(() => { if (Platform.OS !== 'web') Appearance.setColorScheme(s.mode === 'auto' ? 'unspecified' : s.mode); }, [s.mode]);
  const set = useCallback((p: Partial<Settings>) => setS(o => { const n = { ...o, ...p }; fs.writeJson('settings', n); return n; }), []);
  useEffect(() => {
    if (up) eng.current?.run('look', { dark, solid: s.solid, tint: s.tint, flow: s.flow, pt: ins.top + 74, pb: split != null ? 24 : Math.max(14, ins.bottom) + 122 });
  }, [up, dark, s.solid, s.tint, s.flow, ins.top, ins.bottom, split != null]);
  // الترجمة تقسم الشاشة: فوق وتحت، أو يمين ويسار في الوضع الأفقي
  const area = full.width ? full : { width: win.width, height: win.height };
  const wide = area.width > area.height && area.width >= 600;
  const box = split == null ? area : wide ? { width: Math.round(area.width * (1 - split)), height: area.height } : { width: area.width, height: Math.round(area.height * (1 - split)) };

  /* حفظ المكتبة */
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const put = useCallback((f: (b: Book[]) => Book[]) => {
    booksRef.current = f(booksRef.current);
    setBooks(booksRef.current);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => fs.writeJson('library', booksRef.current), 400);
  }, []);
  const patch = useCallback((id: string, p: Partial<Book>) => put(l => l.map(b => (b.id === id ? { ...b, ...p } : b))), []);

  /* رسائل ونوافذ */
  const [msg, setMsg] = useState('');
  const mt = useRef<ReturnType<typeof setTimeout>>(undefined);
  const toast = useCallback((m: string) => { setMsg(m); clearTimeout(mt.current); mt.current = setTimeout(() => setMsg(''), 2600); }, []);
  const [el, setEl] = useState<ReactNode | null>(null);
  const closing = useRef<(() => void) | undefined>(undefined);
  const sheet = useCallback((e: ReactNode | null, onClose?: () => void) => { const f = closing.current; closing.current = e ? onClose : undefined; setEl(e); f?.(); }, []);
  const askPassword = (wrong: boolean) =>
    sheet(<Prompt key={Date.now()} title="الملف محمي بكلمة مرور" note={wrong ? 'كلمة المرور غير صحيحة، حاول مرة أخرى.' : 'لن تُحفظ كلمة المرور.'} yes="فتح" kind="password" onOk={v => { closing.current = undefined; sheet(null); eng.current?.run('password', v); }} />, () => eng.current?.run('password', null));

  /* إضافة الملفات: المحرك يفحص الملف ويرجع الغلاف وعدد الصفحات */
  const waiting = useRef(new Map<string, (m: Msg) => void>()).current;
  const outs = useRef(new Map<string, (m: Msg) => void>()).current;
  const upRef = useRef(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const ready = async () => { for (let i = 0; i < 200 && !upRef.current; i++) await new Promise(r => setTimeout(r, 100)); };
  const add = (name: string, bring: (id: string) => Promise<number>, extra: Partial<Book> = {}) => {
    const job = queue.current.then(async () => {
      const id = fs.uid();
      try {
        const size = await bring(id);
        await ready();
        const m = await new Promise<Msg>(r => { waiting.set(id, r); eng.current?.run('probe', id, fs.pdfUri(id)); });
        waiting.delete(id);
        if (m.error) throw m.error;
        fs.writeThumb(id, m.thumb);
        const b: Book = { id, name: name.replace(/\.pdf$/i, '') || 'ملف PDF', size, pages: m.pages, added: Date.now(), opened: 0, page: 1, fav: false, marks: [], hl: [], ...extra };
        put(l => [b, ...l]);
        return b;
      } catch (e) {
        fs.removeBook(id);
        if (e !== 'cancel') toast('تعذّر فتح ' + (name || 'الملف') + '، قد يكون الملف تالفًا');
        return null;
      }
    });
    queue.current = job;
    return job;
  };
  const start = (b: Book) => {
    patch(b.id, { opened: Date.now() });
    setOpen(b.id);
    eng.current?.run('open', { id: b.id, url: fs.pdfUri(b.id), page: b.page, hl: b.hl, ink: fs.getInk(b.id) });
  };
  const leave = useCallback(() => { setOpen(null); setSplit(null); setTimeout(() => { if (!openRef.current) eng.current?.run('close'); }, 420); }, []);
  const openRef = useRef(open);
  openRef.current = open;
  const pick = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', multiple: true, copyToCacheDirectory: true }).catch(() => null);
    if (!r || r.canceled) return;
    setTab(0);
    sheet(null);
    toast('جارٍ إضافة ' + (r.assets.length > 1 ? r.assets.length + ' ملفات' : r.assets[0].name));
    let last: Book | null = null;
    for (const a of r.assets) last = await add(a.name, id => fs.importPdf(id, a.uri), folder ? { folder } : {});
    if (last && r.assets.length === 1) start(last);
  };
  // «فتح بواسطة» من تطبيقات أخرى
  useEffect(() => {
    const take = async (url?: string | null) => {
      if (!url || !/^(file|content):/.test(url)) return;
      sheet(null);
      setOpen(null);
      let name = fs.nameOf(url);
      try { name = decodeURIComponent(name); } catch {}
      const b = await add(name, id => fs.importPdf(id, url));
      if (b) start(b);
    };
    Linking.getInitialURL().then(take);
    const l = Linking.addEventListener('url', e => take(e.url));
    fs.cleanTemp();
    // دليل القارئ في أول تشغيل فقط
    if (!fs.readJson('first')) {
      fs.writeJson('first', { at: Date.now() });
      add('دليل القارئ', async id => fs.writeGuide(id));
    }
    SplashScreen.hideAsync().catch(() => {});
    return () => l.remove();
  }, []);

  const onMsg = (m: Msg) => {
    if (m.t === 'ready') { upRef.current = true; setUp(n => n + 1); }
    else if (m.t === 'out') outs.get(m.key)?.(m);
    else if (m.t === 'crash') { upRef.current = false; outs.forEach(f => f({ t: 'out', error: 'bad' })); setSplit(null); waiting.forEach(f => f({ t: 'probe', error: 'bad' })); if (openRef.current) { setOpen(null); toast('توقف عرض الملف، افتحه مرة أخرى'); } }
    else if (m.t === 'probe') waiting.get(m.key)?.(m);
    else if (m.t === 'password') askPassword(m.wrong);
    else if (m.t === 'failed') { setOpen(null); if (!m.cancel) toast('تعذّر فتح الملف'); }
    bus.forEach(f => f(m));
  };

  const confirm = (t: string, d: string, yes: string, f: () => void) => Alert.alert(t, d, [{ text: 'إلغاء', style: 'cancel' }, { text: yes, style: 'destructive', onPress: f }]);
  /* ===== ملفات يبنيها المحرك (تصدير، دمج، تقسيم، مسح) ===== */
  const run = (f: string, ...a: unknown[]) => eng.current?.run(f, ...a);
  const job = (fn: string, ...args: unknown[]) =>
    new Promise<string>((ok, no) => {
      const key = fs.uid(), uri = fs.outStart(key);
      outs.set(key, m => {
        if (m.error) { outs.delete(key); fs.drop(uri); return no(m.error); }
        try { if (m.b) fs.outAppend(uri, m.b); } catch { outs.delete(key); fs.drop(uri); return no('space'); }
        if (m.last) { outs.delete(key); ok(uri); }
      });
      run(fn, key, ...args);
    });
  const failed = (e: unknown) => toast(e === 'locked' ? 'الملف محمي بكلمة مرور، لا يمكن تعديله' : e === 'space' ? 'لا توجد مساحة كافية على الهاتف' : 'تعذّر إنشاء الملف');
  const shareUri = async (uri: string, zip?: boolean) => { try { await Sharing.shareAsync(uri, zip ? { mimeType: 'application/zip', UTI: 'public.zip-archive' } : { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' }); } catch { toast('تعذّرت المشاركة'); } };
  const shareMenu = (b: Book) => {
    const ink = fs.getInk(b.id), has = b.hl.length + ink.length > 0;
    const orig = () => { sheet(null); shareUri(fs.shareCopy(b.id, b.name)); };
    if (!has) return orig();
    sheet(
      <>
        <Title t="مشاركة" sub="التظليل والملاحظات والكتابة تظهر في أي قارئ PDF آخر." />
        <Group style={{ backgroundColor: c.soft, marginBottom: 6 }}>
          <Row first icon="out" label="مع التظليل والملاحظات والكتابة" onPress={async () => { sheet(null); toast('جارٍ تجهيز الملف'); try { await shareUri(fs.shareOut(await job('exportPdf', { url: fs.pdfUri(b.id), hl: b.hl, ink }), b.name)); } catch (e) { failed(e); } }} />
          <Row icon="file" label="الملف الأصلي" onPress={orig} />
        </Group>
      </>,
    );
  };
  // العلامات والتظليل والكتابة تنتقل مع صفحاتها إلى الملف الجديد
  const carry = (src: { b: Book; pages: number[] }[]) => {
    const marks: number[] = [], hl: Hl[] = [], ink: Stroke[] = [];
    let at = 0;
    for (const { b, pages } of src) {
      const old = fs.getInk(b.id);
      pages.forEach((p, k) => {
        if (b.marks.includes(p + 1)) marks.push(at + k + 1);
        for (const h of b.hl) if (h.p === p) hl.push({ ...h, i: fs.uid(), p: at + k });
        for (const x of old) if (x.p === p) ink.push({ ...x, i: fs.uid(), g: x.g && x.g + at, p: at + k });
      });
      at += pages.length;
    }
    return { marks, hl, ink };
  };
  const build = async (src: { b: Book; pages: number[] }[], name: string) => {
    const uri = await job('build', src.map(x => ({ url: fs.pdfUri(x.b.id), pages: x.pages })));
    const { ink, ...x } = carry(src);
    const b = await add(name, async id => { if (ink.length) fs.setInk(id, ink); return fs.moveIn(id, uri); }, { ...x, folder: src[0].b.folder });
    if (!b) throw 'bad';
    return b;
  };
  const range = (n: number) => Array.from({ length: n }, (_, i) => i);
  const makePages = async (b: Book, parts: { pages: number[]; name: string }[]) => {
    sheet(null);
    toast('جارٍ إنشاء ' + (parts.length > 1 ? parts.length + ' ملفات' : 'الملف'));
    try { for (const p of parts) await build([{ b, pages: p.pages }], p.name); toast(parts.length > 1 ? 'الملفات الجديدة في المكتبة' : 'الملف الجديد في المكتبة'); } catch (e) { failed(e); }
  };
  const merge = async (ids: string[], name: string) => {
    sheet(null);
    toast('جارٍ دمج الملفات');
    try { const src = ids.map(id => booksRef.current.find(b => b.id === id)!).filter(Boolean); await build(src.map(b => ({ b, pages: range(b.pages) })), name); toast('الملف المدموج في المكتبة'); } catch (e) { failed(e); }
  };

  /* ===== المسح بالكاميرا وتحويل الصور ===== */
  const review = async (from: string[], camera: boolean) => {
    if (!from.length) return;
    const uris = await Promise.all(from.map(fs.takeImage));
    sheet(<ScanReview first={uris} camera={camera} bus={bus} run={run} onSave={async (list, name, o) => {
      sheet(null);
      toast('جارٍ حفظ الملف');
      try { const uri = await job('images', list, o); const b = await add(name, async id => fs.moveIn(id, uri), folder ? { folder } : {}); if (b) start(b); } catch (e) { failed(e); }
      list.forEach(fs.drop);
    }} />);
  };
  const scan = async () => {
    sheet(null);
    // على أندرويد تنزّل خدمات Google أداة المسح في أول استخدام
    const slow = setTimeout(() => toast('جارٍ تجهيز الماسح، أول مرة تحتاج إنترنت'), 900);
    try {
      const pages = await native.scan(50).finally(() => clearTimeout(slow));
      await review(pages, true);
    } catch {
      sheet(
        <>
          <Title t="الماسح غير جاهز" sub="تأكد من الإنترنت ومن تحديث خدمات Google Play ثم حاول مرة أخرى، أو صوّر المستند بالكاميرا وحوّل الصور إلى PDF من هنا." />
          <Group style={{ backgroundColor: c.soft, marginBottom: 6 }}>
            <Row first icon="scan" label="حاول مرة أخرى" onPress={scan} />
            <Row icon="image" label="اختيار صور وتحويلها إلى PDF" onPress={photos} />
          </Group>
        </>,
      );
    }
  };
  const photos = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: 'image/*', multiple: true, copyToCacheDirectory: true }).catch(() => null);
    if (r && !r.canceled) await review(r.assets.map(a => a.uri), false).catch(() => toast('تعذّر فتح الصور'));
  };
  const addSheet = () =>
    sheet(
      <Group style={{ backgroundColor: c.soft, marginBottom: 6 }}>
        <Row first icon="scan" label="مسح مستند بالكاميرا" onPress={scan} />
        <Row icon="file" label="ملف PDF من الهاتف" onPress={pick} />
        <Row icon="image" label="تحويل صور إلى PDF" onPress={photos} />
        <Row icon="merge" label="دمج ملفات" onPress={() => sheet(<Merge books={booksRef.current} onMake={merge} />)} />
        <Row icon="folder" label="مجلد جديد" onPress={() => newFolder(setFolder)} />
      </Group>,
    );

  /* ===== المجلدات ===== */
  const putFolders = (f: Folder[]) => { setFolders(f); fs.writeJson('folders', f); };
  const newFolder = (then: (id: string) => void) => sheet(<Prompt key="nf" title="مجلد جديد" yes="إنشاء" onOk={v => { if (!v.trim()) return; const f = { id: fs.uid(), name: v.trim() }; putFolders([...folders, f]); sheet(null); then(f.id); }} />);
  const editFolder = (f: Folder) =>
    sheet(
      <>
        <Title t={f.name} />
        <Group style={{ backgroundColor: c.soft, marginBottom: 6 }}>
          <Row first icon="pen" label="تغيير الاسم" onPress={() => sheet(<Prompt key="ef" title="اسم المجلد" value={f.name} yes="حفظ" onOk={v => { putFolders(folders.map(x => (x.id === f.id ? { ...x, name: v.trim() || x.name } : x))); sheet(null); }} />)} />
          <Row icon="bin" danger label="حذف المجلد (الملفات تبقى)" onPress={() => { sheet(null); setFolder(null); put(l => l.map(b => (b.folder === f.id ? { ...b, folder: undefined } : b))); putFolders(folders.filter(x => x.id !== f.id)); }} />
        </Group>
      </>,
    );

  /* ===== النسخة الاحتياطية ===== */
  const busy = useRef(false);
  const backup = async () => {
    if (busy.current) return;
    if (!booksRef.current.length) return toast('المكتبة فارغة');
    busy.current = true;
    toast('جارٍ عمل النسخة');
    try {
      const uri = await fs.backup({ app: 'pdf-reader', v: 1, books: booksRef.current, folders, sigs: s.sigs }, booksRef.current.map(b => b.id), p => toast(`جارٍ عمل النسخة ${Math.round(p * 100)}%`));
      await shareUri(uri, true);
    } catch { toast('تعذّر عمل النسخة، تأكد من وجود مساحة كافية'); } finally { busy.current = false; }
  };
  const restore = async () => {
    if (busy.current) return;
    const r = await DocumentPicker.getDocumentAsync({ type: ['application/zip', 'application/octet-stream', 'application/x-zip-compressed'], copyToCacheDirectory: true }).catch(() => null);
    if (!r || r.canceled) return;
    busy.current = true;
    toast('جارٍ استعادة النسخة');
    try {
      let m: any = null;
      const ids = await fs.restore(r.assets[0].uri, x => { m = x; return (Array.isArray(x.books) ? x.books : []).map((b: any) => String(b?.id)).filter((id: string) => !booksRef.current.some(b => b.id === id)); }, p => toast(`جارٍ الاستعادة ${Math.round(p * 100)}%`));
      const num = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) ? v : d), arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);
      const back: Book[] = m.books.filter((b: any) => ids.includes(b.id)).map((b: any) => ({ id: b.id, name: String(b.name ?? 'ملف PDF'), size: num(b.size, 0), pages: num(b.pages, 1), added: num(b.added, Date.now()), opened: num(b.opened, 0), page: num(b.page, 1), fav: !!b.fav, folder: b.folder ? String(b.folder) : undefined, marks: arr(b.marks).filter(x => typeof x === 'number'), hl: arr(b.hl).filter(h => h && Array.isArray(h.r) && typeof h.p === 'number').map(h => ({ i: String(h.i ?? fs.uid()), n: h.n ? String(h.n) : undefined, p: h.p, c: num(h.c, 0) % 3, r: h.r, t: String(h.t ?? '') })) }));
      put(l => [...l, ...back]);
      putFolders([...folders, ...arr(m.folders).filter(f => f?.id && f?.name && !folders.some(x => x.id === f.id)).map(f => ({ id: String(f.id), name: String(f.name) }))]);
      if (!s.sigs.length && arr(m.sigs).length) set({ sigs: arr(m.sigs).filter(g => g && Array.isArray(g.s) && typeof g.a === 'number') });
      toast(back.length ? `استعدنا ${back.length > 10 ? back.length + ' ملفًا' : back.length + ' ملفات'}` : 'كل ملفات النسخة موجودة عندك');
    } catch { toast('هذا الملف ليس نسخة احتياطية صالحة'); } finally { busy.current = false; }
  };

  const menu = (b: Book) =>
    sheet(
      <>
        <T size={21} w="700" style={{ marginHorizontal: 4 }}>{b.name}</T>
        <T color={c.dim} style={{ marginHorizontal: 4, marginBottom: 14 }}>{pagesText(b.pages)}، {sizeText(b.size)}</T>
        <Group style={{ backgroundColor: c.soft, marginBottom: 6 }}>
          <Row first icon="heart" label={b.fav ? 'إزالة من المفضلة' : 'إضافة للمفضلة'} onPress={() => { patch(b.id, { fav: !b.fav }); sheet(null); toast(b.fav ? 'أُزيل من المفضلة' : 'أُضيف للمفضلة'); }} />
          <Row icon="folder" label="نقل إلى مجلد" value={folders.find(f => f.id === b.folder)?.name} onPress={() => sheet(<FolderPick folders={folders} cur={b.folder} onPick={id => { patch(b.id, { folder: id }); sheet(null); }} onNew={() => newFolder(id => patch(b.id, { folder: id }))} />)} />
          <Row icon="share" label="مشاركة" onPress={() => shareMenu(b)} />
          <Row icon="split" label="تقسيم وحذف صفحات" onPress={() => sheet(<Pages b={b} bus={bus} run={run} onMake={parts => makePages(b, parts)} />)} />
          <Row icon="merge" label="دمج مع ملفات أخرى" onPress={() => sheet(<Merge books={booksRef.current} first={b.id} onMake={merge} />)} />
          <Row icon="pen" label="تغيير الاسم" onPress={() => sheet(<Prompt key="ren" title="تغيير الاسم" value={b.name} yes="حفظ" onOk={v => { patch(b.id, { name: v.trim() || b.name }); sheet(null); }} />)} />
          <Row icon="bin" danger label="حذف من المكتبة" onPress={() => { sheet(null); confirm('حذف الملف؟', `سيُحذف «${b.name}» من المكتبة مع علاماته وتظليله.`, 'حذف', () => { if (openRef.current === b.id) leave(); put(l => l.filter(x => x.id !== b.id)); fs.removeBook(b.id); }); }} />
        </Group>
      </>,
    );
  const wipe = () => confirm('حذف كل الملفات؟', 'سيُحذف كل ما في المكتبة مع العلامات والتظليل. ملفاتك الأصلية على الهاتف لن تتأثر.', 'حذف الكل', () => { booksRef.current.forEach(b => fs.removeBook(b.id)); put(() => []); });

  /* حركة فتح القارئ وتبويبات الشريط */
  const book = books.find(b => b.id === open);
  const [last, setLast] = useState<Book | null>(null);
  useEffect(() => { if (book) setLast(book); }, [book]);
  const slide = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(slide, { toValue: book ? 1 : 0, duration: 380, easing: Easing.bezier(0.3, 0.85, 0.3, 1), useNativeDriver: true }).start(({ finished }) => { if (finished && !book) setLast(null); }); }, [!!book]);
  const tw = Math.min(310, width - 32 - 74), cell = (tw - 8) / 3;
  const pill = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.spring(pill, { toValue: tab * cell * DIR, damping: 18, stiffness: 220, mass: 0.8, useNativeDriver: true }).start(); }, [tab, cell]);
  useBack(tab > 0 && !open, () => setTab(0));

  const ctx = useMemo(() => ({ c, s, set, blur, toast, sheet }), [c, s]);
  const acts = { books, onOpen: start, onMore: menu, onAdd: addSheet, folders, folder, onFolder: setFolder, onNewFolder: () => newFolder(setFolder), onEditFolder: editFolder };
  const shown = book ?? last;
  return (
    <UI.Provider value={ctx}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <View style={{ flex: 1, backgroundColor: c.bg, overflow: 'hidden' }}>
        <View style={{ flex: 1 }} importantForAccessibility={open ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={!!open}>
          <BlurTargetView ref={blur} style={{ flex: 1, backgroundColor: c.bg }}>
            <LinearGradient colors={dark ? ['#7c2219', '#3b1a10', '#0c0a0b'] : ['#ffb8a6', '#ffe6c4', '#ffffff']} locations={[0, 0.42, 1]} start={{ x: 1, y: 0 }} end={{ x: 0.1, y: 1 }} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 380 }} />
            <LinearGradient colors={[c.bg + '00', c.bg]} style={{ position: 'absolute', top: 80, left: 0, right: 0, height: 300 }} />
            <LinearGradient colors={[c.bg + '00', dark ? '#54170f' : '#ffd0c5']} style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 300, opacity: 0.8 }} />
            {tab === 0 ? <Library {...acts} /> : tab === 1 ? <Favorites {...acts} /> : <SettingsView books={books} onWipe={wipe} onVoice={() => sheet(<VoiceSheet />)} onBackup={backup} onRestore={restore} />}
          </BlurTargetView>
          <View pointerEvents="box-none" style={{ position: 'absolute', bottom: Math.max(14, ins.bottom), start: 0, end: 0, flexDirection: 'row', justifyContent: 'center', gap: 10 }}>
            <Glass r={32} style={{ width: tw, height: 64, padding: 4, flexDirection: 'row' }}>
              <Animated.View style={{ position: 'absolute', top: 4, bottom: 4, start: 4, width: cell, borderRadius: 28, backgroundColor: c.pill, transform: [{ translateX: pill }] }} />
              {TABS.map(([n, t], i) => (
                <Tap key={n} onPress={() => setTab(i)} accessibilityRole="tab" accessibilityState={{ selected: tab === i }} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon n={n} color={tab === i ? c.red : undefined} /><T size={13} w={tab === i ? '600' : '500'} color={tab === i ? c.red : undefined} style={{ lineHeight: 19 }}>{t}</T>
                </Tap>
              ))}
            </Glass>
            <Tap onPress={addSheet} accessibilityLabel="إضافة ملف"><Glass r={32} interactive style={{ width: 64, height: 64, alignItems: 'center', justifyContent: 'center' }}><Icon n="plus" size={28} color={c.red} /></Glass></Tap>
          </View>
        </View>

        <Animated.View onLayout={e => { const { width: w, height: h } = e.nativeEvent.layout; if (w !== full.width || h !== full.height) setFull({ width: w, height: h }); }} pointerEvents={open ? 'auto' : 'none'} accessibilityElementsHidden={!open} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'} style={[StyleSheet.absoluteFill, { backgroundColor: c.desk, transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [DIR * (width + 40), 0] }) }] }]}>
          <View style={{ position: 'absolute', top: 0, start: 0, width: box.width, height: box.height }}><Engine ref={eng} onMsg={onMsg} bg={c.desk} /></View>
          {shown && <Reader key={shown.id} full={area} box={box} wide={wide} split={split} setSplit={setSplit} b={shown} eng={eng} bus={bus} save={p => patch(shown.id, p)} onBack={leave} onMore={() => menu(shown)} />}
        </Animated.View>

        <SheetHost el={el} onClosed={() => {}} />
        {!!msg && (
          <View pointerEvents="none" style={{ position: 'absolute', bottom: ins.bottom + 134, start: 20, end: 20, alignItems: 'center' }}>
            <View accessibilityLiveRegion="polite" style={{ backgroundColor: c.dark ? '#3a3234' : '#2b2220', borderRadius: 24, paddingHorizontal: 22, paddingVertical: 11, boxShadow: '0 8px 24px rgba(0,0,0,0.3)' }}><T w="600" color="#fff" style={{ textAlign: 'center' }}>{msg}</T></View>
          </View>
        )}
      </View>
    </UI.Provider>
  );
}

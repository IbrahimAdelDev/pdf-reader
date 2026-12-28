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
import { Reader } from './Reader';
import { Prompt, SheetHost } from './Sheet';
import { Book, Glass, Group, Icon, pagesText, palette, Row, RTL, Settings, sizeText, T, Tap, UI, useBack, VRef } from './ui';

SplashScreen.preventAutoHideAsync().catch(() => {});
const DEF: Settings = { mode: 'auto', solid: false, tint: 'white', flow: 'v' };
const TABS = [['books', 'المكتبة'], ['heart', 'المفضلة'], ['gear', 'الإعدادات']] as const;
const DIR = RTL ? -1 : 1;

export default function App() {
  return <SafeAreaProvider><Root /></SafeAreaProvider>;
}

function Root() {
  const ins = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const eng = useRef<EngineRef>(null);
  const bus = useRef(new Set<(m: Msg) => void>()).current;
  const blur = useRef<VRef>(null);
  const [up, setUp] = useState(0); // يزيد كلما أصبح محرك العرض جاهزًا
  const [s, setS] = useState<Settings>(() => (fs.prepareEngine(), { ...DEF, ...fs.readJson<Settings>('settings') }));
  const [books, setBooks] = useState<Book[]>(() => fs.readJson<Book[]>('library') ?? []);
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
    if (up) eng.current?.run('look', { dark, solid: s.solid, tint: s.tint, flow: s.flow, pt: ins.top + 74, pb: Math.max(14, ins.bottom) + 122 });
  }, [up, dark, s, ins.top, ins.bottom]);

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
  const upRef = useRef(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const ready = async () => { for (let i = 0; i < 200 && !upRef.current; i++) await new Promise(r => setTimeout(r, 100)); };
  const add = (name: string, bring: (id: string) => Promise<number>, extra: Partial<Book> = {}) => {
    const job = queue.current.then(async () => {
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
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
    eng.current?.run('open', { id: b.id, url: fs.pdfUri(b.id), page: b.page, hl: b.hl });
  };
  const leave = useCallback(() => { setOpen(null); setTimeout(() => { if (!openRef.current) eng.current?.run('close'); }, 420); }, []);
  const openRef = useRef(open);
  openRef.current = open;
  const pick = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', multiple: true, copyToCacheDirectory: true }).catch(() => null);
    if (!r || r.canceled) return;
    setTab(0);
    toast('جارٍ إضافة ' + (r.assets.length > 1 ? r.assets.length + ' ملفات' : r.assets[0].name));
    let last: Book | null = null;
    for (const a of r.assets) last = await add(a.name, id => fs.importPdf(id, a.uri));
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
    else if (m.t === 'crash') { upRef.current = false; waiting.forEach(f => f({ t: 'probe', error: 'bad' })); if (openRef.current) { setOpen(null); toast('توقف عرض الملف، افتحه مرة أخرى'); } }
    else if (m.t === 'probe') waiting.get(m.key)?.(m);
    else if (m.t === 'password') askPassword(m.wrong);
    else if (m.t === 'failed') { setOpen(null); if (!m.cancel) toast('تعذّر فتح الملف'); }
    bus.forEach(f => f(m));
  };

  const confirm = (t: string, d: string, yes: string, f: () => void) => Alert.alert(t, d, [{ text: 'إلغاء', style: 'cancel' }, { text: yes, style: 'destructive', onPress: f }]);
  const menu = (b: Book) =>
    sheet(
      <>
        <T size={21} w="700" style={{ marginHorizontal: 4 }}>{b.name}</T>
        <T color={c.dim} style={{ marginHorizontal: 4, marginBottom: 14 }}>{pagesText(b.pages)}، {sizeText(b.size)}</T>
        <Group style={{ backgroundColor: c.soft, marginBottom: 6 }}>
          <Row first icon="heart" label={b.fav ? 'إزالة من المفضلة' : 'إضافة للمفضلة'} onPress={() => { patch(b.id, { fav: !b.fav }); sheet(null); toast(b.fav ? 'أُزيل من المفضلة' : 'أُضيف للمفضلة'); }} />
          <Row icon="share" label="مشاركة الملف" onPress={async () => { sheet(null); try { await Sharing.shareAsync(fs.shareCopy(b.id, b.name), { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' }); } catch { toast('تعذّرت المشاركة'); } }} />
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
  const acts = { books, onOpen: start, onMore: menu, onAdd: pick };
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
            {tab === 0 ? <Library {...acts} /> : tab === 1 ? <Favorites {...acts} /> : <SettingsView books={books} onWipe={wipe} />}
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
            <Tap onPress={pick} accessibilityLabel="إضافة ملف PDF"><Glass r={32} interactive style={{ width: 64, height: 64, alignItems: 'center', justifyContent: 'center' }}><Icon n="plus" size={28} color={c.red} /></Glass></Tap>
          </View>
        </View>

        <Animated.View pointerEvents={open ? 'auto' : 'none'} accessibilityElementsHidden={!open} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'} style={[StyleSheet.absoluteFill, { backgroundColor: c.desk, transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [DIR * (width + 40), 0] }) }] }]}>
          <Engine ref={eng} onMsg={onMsg} bg={c.desk} />
          {shown && <Reader key={shown.id} b={shown} eng={eng} bus={bus} save={p => patch(shown.id, p)} onBack={leave} onMore={() => menu(shown)} />}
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

import * as Clipboard from 'expo-clipboard';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, PanResponder, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { native } from './native';
import { sayItems } from './speech';
import { Book, Group, Icon, RTL, Seg, T, Tap, useUI } from './ui';

export const LANGS: Record<string, string> = { ar: 'العربية', en: 'الإنجليزية', fr: 'الفرنسية', de: 'الألمانية', es: 'الإسبانية', it: 'الإيطالية', tr: 'التركية', ru: 'الروسية', fa: 'الفارسية', ur: 'الأردية', id: 'الإندونيسية', zh: 'الصينية' };
type Props = { b: Book; seg: (i: number) => Promise<Seg[]>; full: { width: number; height: number }; wide: boolean; split: number; setSplit: (r: number) => void; close: () => void; go: (n: number) => void; at: { i: number; n: number } | null; playing: boolean; onPick: (n: number) => void; onPlay: () => void; quiet: () => void };
const cache = new Map<string, string[]>();

export function Translate({ b, seg, full, wide, split, setSplit, close, go, at, playing, onPick, onPlay, quiet }: Props) {
  const { c, s, toast, sheet } = useUI();
  const ins = useSafeAreaInsets();
  const [items, setItems] = useState<Seg[]>([]);
  const [tr, setTr] = useState<string[]>([]);
  const [st, setSt] = useState<'load' | 'model' | 'ok' | 'none' | 'fail'>('load');
  const [again, setAgain] = useState(0);
  const list = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const ys = useRef<Record<number, number>>({});
  const view = useRef(0);
  const i = b.page - 1;
  const main = items.length && items.filter(x => x.l === 'ar').length * 2 >= items.length ? 'ar' : 'en';
  const src = (l: 'ar' | 'en') => (l === 'ar' ? 'ar' : s.trFrom === 'auto' ? 'en' : s.trFrom);
  const to = s.trTo !== 'auto' ? s.trTo : main === 'ar' ? 'en' : 'ar';

  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      const g = await seg(i);
      if (!live) return;
      setItems(g);
      ys.current = {};
      list.current?.scrollTo({ y: 0, animated: false });
      if (!g.length) return setSt('none');
      const m = g.filter(x => x.l === 'ar').length * 2 >= g.length ? 'ar' : 'en', dst = s.trTo !== 'auto' ? s.trTo : m === 'ar' ? 'en' : 'ar', key = [b.id, i, s.trFrom, dst].join('|');
      const old = cache.get(key);
      if (old) { setTr(old); setSt('ok'); return; }
      setTr([]);
      setSt('load');
      try {
        const out: string[] = g.map(x => x.t);
        for (const l of ['ar', 'en'] as const) {
          const from = src(l), idx = g.map((x, k) => (x.l === l ? k : -1)).filter(k => k >= 0);
          if (!idx.length || from === dst) continue;
          const have = await Promise.all([from, dst].filter(x => x !== 'en').map(x => native.hasModel(x)));
          if (!live) return;
          setSt(have.every(Boolean) ? 'load' : 'model');
          const r = await native.translate(idx.map(k => g[k].t.replace(/[\u064b-\u065f\u0670]/g, '')), from, dst);
          idx.forEach((k, j) => (out[k] = r[j]));
        }
        cache.set(key, out);
        if (cache.size > 80) cache.delete(cache.keys().next().value!);
        if (live) { setTr(out); setSt('ok'); }
      } catch {
        if (live) setSt('fail');
      }
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [b.id, i, s.trFrom, s.trTo, again]);

  const cur = at && at.i === i ? at.n : -1;
  useEffect(() => { const y = ys.current[cur]; if (cur >= 0 && y != null) list.current?.scrollTo({ y: Math.max(0, y - view.current * 0.3), animated: true }); }, [cur, st]);

  const ref = useRef({ split, full, wide, setSplit });
  ref.current = { split, full, wide, setSplit };
  const start = useRef(split);
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { start.current = ref.current.split; },
    onPanResponderRelease: (_, g) => { const { full: f, wide: w } = ref.current; ref.current.setSplit(Math.max(0.25, Math.min(0.72, start.current + (w ? (RTL ? g.dx : -g.dx) / f.width : -g.dy / f.height)))); },
  }), []);
  const speak = async (n: number) => {
    if (to !== 'ar' && to !== 'en') return toast('النطق متاح للعربية والإنجليزية');
    quiet();
    try { await native.speak((await sayItems(tr[n], to, s, 'tr')).items, true); } catch { toast('الصوت غير مثبّت على الهاتف'); }
  };
  const btn = { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' } as const;
  const chip = { height: 38, borderRadius: 19, paddingHorizontal: 12, backgroundColor: c.soft, justifyContent: 'center', flexShrink: 1 } as const;
  const choose = (k: 'trFrom' | 'trTo') => sheet(<LangPick k={k} />);
  const rtl = to === 'ar' || to === 'fa' || to === 'ur';
  return (
    <View style={{ position: 'absolute', bottom: 0, end: 0, ...(wide ? { top: 0, width: full.width * split, paddingTop: ins.top } : { start: 0, height: full.height * split, borderTopLeftRadius: 28, borderTopRightRadius: 28 }), backgroundColor: c.sheet, boxShadow: '0 -6px 26px rgba(0,0,0,0.22)', overflow: 'hidden' }}>
      <View {...pan.panHandlers} accessibilityLabel="تغيير حجم التقسيم" style={{ height: 24, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 46, height: 5, borderRadius: 3, backgroundColor: c.dim, opacity: 0.55 }} /></View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingBottom: 6, borderBottomWidth: 1, borderColor: c.line }}>
        <Tap onPress={() => choose('trFrom')} accessibilityLabel="لغة الملف" style={chip}><T size={14} w="600" numberOfLines={1}>{main === 'ar' ? LANGS.ar : LANGS[src('en')]}</T></Tap>
        <T color={c.dim}>←</T>
        <Tap onPress={() => choose('trTo')} accessibilityLabel="لغة الترجمة" style={{ ...chip, backgroundColor: c.fill }}><T size={14} w="600" color="#fff" numberOfLines={1}>{LANGS[to]}</T></Tap>
        <View style={{ flex: 1 }} />
        <Tap onPress={() => go(b.page - 1)} disabled={b.page < 2} accessibilityLabel="الصفحة السابقة" style={{ ...btn, width: 34, opacity: b.page < 2 ? 0.3 : 1 }}><Icon n="up" size={21} /></Tap>
        <T size={14} w="600">{b.page}</T>
        <Tap onPress={() => go(b.page + 1)} disabled={b.page >= b.pages} accessibilityLabel="الصفحة التالية" style={{ ...btn, width: 34, opacity: b.page >= b.pages ? 0.3 : 1 }}><Icon n="down" size={21} /></Tap>
        <Tap onPress={onPlay} accessibilityLabel={playing ? 'إيقاف القراءة' : 'قراءة الأصل بالصوت'} style={{ ...btn, width: 40 }}><Icon n={playing ? 'pause' : 'audio'} color={playing ? c.red : undefined} /></Tap>
        <Tap onPress={close} accessibilityLabel="إغلاق الترجمة" style={{ ...btn, width: 40 }}><Icon n="x" /></Tap>
      </View>
      <ScrollView ref={list} onLayout={e => (view.current = e.nativeEvent.layout.height)} contentContainerStyle={{ padding: 12, paddingBottom: 24 + ins.bottom }}>
        {st === 'ok' ? tr.map((t, n) => {
          const on = n === cur;
          return (
            <View key={i + '-' + n} onLayout={e => { ys.current[n] = e.nativeEvent.layout.y; }} style={{ marginTop: n && items[n]?.p !== items[n - 1]?.p ? 10 : 0 }}>
              <Tap onPress={() => onPick(n)} onLongPress={() => Clipboard.setStringAsync(t).then(() => toast('تم نسخ الترجمة'))} accessibilityState={{ selected: on }} style={{ borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: on ? (c.dark ? '#5a3a1c' : '#ffe3b5') : 'transparent' }}>
                <T size={17} style={{ lineHeight: 29, writingDirection: rtl ? 'rtl' : 'ltr', textAlign: rtl === RTL ? 'left' : 'right' }}>{t}</T>
                {on && <Tap onPress={() => speak(n)} accessibilityLabel="نطق الترجمة" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', height: 36 }}><Icon n="audio" size={18} color={c.red} /><T size={14} w="600" color={c.red}>اسمع الترجمة</T></Tap>}
              </Tap>
            </View>
          );
        }) : (
          <View style={{ alignItems: 'center', padding: 26, gap: 12 }}>
            {(st === 'load' || st === 'model') && <ActivityIndicator color={c.red} />}
            <T color={c.dim} style={{ textAlign: 'center' }}>{{ load: 'جارٍ ترجمة الصفحة', model: 'جارٍ تنزيل لغة الترجمة لأول مرة (حوالي 30 ميجا). بعدها تعمل بدون إنترنت.', none: 'هذه الصفحة صورة بلا نص، لذلك لا يمكن ترجمتها.', fail: 'تعذّرت الترجمة. أول مرة تحتاج إنترنت لتنزيل اللغة.' }[st]}</T>
            {st === 'fail' && <Tap onPress={() => setAgain(x => x + 1)} style={{ height: 46, paddingHorizontal: 26, borderRadius: 23, backgroundColor: c.fill, justifyContent: 'center' }}><T w="600" color="#fff">حاول مرة أخرى</T></Tap>}
          </View>
        )}
        {st === 'ok' && <T size={13} color={c.dim} style={{ margin: 12 }}>ترجمة آلية من Google ML Kit على جهازك، وقد تحتوي على أخطاء.</T>}
      </ScrollView>
    </View>
  );
}

function LangPick({ k }: { k: 'trFrom' | 'trTo' }) {
  const { c, s, set, sheet } = useUI();
  const list: [string, string][] = [['auto', 'تلقائي'], ...Object.entries(LANGS).filter(([x]) => k === 'trTo' || !['ar', 'fa', 'ur'].includes(x))];
  return (
    <>
      <T size={21} w="700" style={{ marginHorizontal: 4, marginBottom: 12 }}>{k === 'trTo' ? 'ترجم إلى' : 'لغة الملف (غير العربية)'}</T>
      <Group style={{ backgroundColor: c.soft, marginBottom: 6 }}>
        {list.map(([x, t], i) => <Tap key={x} onPress={() => { set({ [k]: x }); sheet(null); }} style={{ flexDirection: 'row', alignItems: 'center', height: 52, paddingHorizontal: 18, borderTopWidth: i ? 0.5 : 0, borderColor: c.line }}><T style={{ flex: 1 }}>{t}</T>{s[k] === x && <Icon n="check" color={c.red} />}</Tap>)}
      </Group>
    </>
  );
}

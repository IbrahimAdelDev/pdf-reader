import * as Clipboard from 'expo-clipboard';
import { useKeepAwake } from 'expo-keep-awake';
import { RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Image, PanResponder, Platform, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { EngineRef, Msg } from './Engine';
import { Prompt } from './Sheet';
import { Book, Glass, Group, Icon, inputFont, RTL, Seg, T, Tap, useBack, useUI, VRef } from './ui';

const COL = ['#ffe066', '#a8e6a1', '#ffb3c1'];
type Out = { title: string; n: number; p: number };
type Props = { b: Book; eng: RefObject<EngineRef | null>; bus: Set<(m: Msg) => void>; save: (p: Partial<Book>) => void; onBack: () => void; onMore: () => void };

export function Reader({ b, eng, bus, save, onBack, onMore }: Props) {
  useKeepAwake();
  const { c, s, toast, sheet } = useUI();
  const ins = useSafeAreaInsets();
  // المقاس الفعلي للشاشة، لأن أبعاد النافذة على أندرويد قد لا تشمل شريط النظام
  const win = useWindowDimensions();
  const [size, setSize] = useState({ width: win.width, height: win.height });
  const { width, height } = size;
  const [ready, setReady] = useState(false);
  const [clean, setClean] = useState(false);
  const [find, setFind] = useState(false);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState({ i: 0, n: 0, done: false, image: false });
  const [sel, setSel] = useState(false);
  const out = useRef<Out[]>([]);
  const thumbs = useRef<Record<number, string>>({});
  const zoom = useRef(1);
  const bRef = useRef(b);
  bRef.current = b;
  const run = (fn: string, ...a: unknown[]) => eng.current?.run(fn, ...a);
  const bottom = Math.max(14, ins.bottom);
  const cw = Math.min(width - 32, 430), ch = 102;

  useEffect(() => {
    const h = (m: Msg) => {
      if (m.id && m.id !== b.id) return;
      if (m.t === 'opened') setReady(true);
      else if (m.t === 'outline') out.current = m.items;
      else if (m.t === 'page') { if (bRef.current.page !== m.n) save({ page: m.n }); }
      else if (m.t === 'tap') setClean(v => !v);
      else if (m.t === 'hits') setHits({ i: m.i, n: m.n, done: !!m.done, image: !!m.image });
      else if (m.t === 'sel') setSel(m.on);
      else if (m.t === 'marked') { if (m.add.length) save({ hl: [...bRef.current.hl, ...m.add] }); }
      else if (m.t === 'copy') Clipboard.setStringAsync(m.text).then(() => toast('تم النسخ'));
      else if (m.t === 'zoom') zoom.current = m.z;
      else if (m.t === 'thumb') thumbs.current[m.i] = m.d;
    };
    bus.add(h);
    return () => void bus.delete(h);
  }, [b.id]);

  // على أندرويد يرسم المحرك الزجاج خلف الأزرار الأصلية بنفس أماكنها
  const top = ins.top + 12;
  const tw = Math.min(width - 28 - 2 * 56, 46 + b.name.length * 11);
  useEffect(() => {
    if (Platform.OS === 'ios') return;
    const bar = { x: (width - cw) / 2, y: height - bottom - ch, w: cw, h: ch, r: 32, lens: !s.solid };
    const right = { x: width - 14 - 46, y: top, w: 46, h: 46, r: 23 }, left = { ...right, x: 14 };
    run('glass', find ? [left, { x: 70, y: top, w: width - 84, h: 46, r: 23 }, bar] : [right, left, { x: (width - tw) / 2, y: top, w: tw, h: 46, r: 23 }, bar]);
  }, [width, height, find, s.solid, bottom, top, tw, ready]);
  const show = useRef(new Animated.Value(1)).current;
  const hidden = clean && !find;
  useEffect(() => {
    run('clean', hidden);
    Animated.timing(show, { toValue: hidden ? 0 : 1, duration: 250, useNativeDriver: true }).start();
  }, [hidden]);
  // GlassView لا يقبل opacity على iOS، لذلك نخفي الأشرطة بالحركة خارج الشاشة
  const shift = (d: number) => ({ transform: [{ translateY: show.interpolate({ inputRange: [0, 1], outputRange: [d, 0] }) }], ...(Platform.OS === 'ios' ? null : { opacity: show }) });

  const endFind = () => { setFind(false); setQ(''); setHits({ i: 0, n: 0, done: false, image: false }); run('endFind'); };
  useBack(true, () => (find ? endFind() : onBack()));
  useEffect(() => {
    if (!find) return;
    const t = setTimeout(() => run('find', q), 280);
    return () => clearTimeout(t);
  }, [q, find]);

  const marked = b.marks.includes(b.page);
  const goPage = (n: number) => { sheet(null); run('go', n); };
  const rnd = { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' } as const;
  const act = (n: string, label: string, onPress: () => void, on = false) => (
    <Tap key={n} onPress={onPress} disabled={!ready} accessibilityLabel={label} style={{ flex: 1, height: 48, alignItems: 'center', justifyContent: 'center' }}><Icon n={n} color={on ? c.red : undefined} fill={on} /></Tap>
  );
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none" onLayout={e => { const { width: w, height: h } = e.nativeEvent.layout; if (w !== width || h !== height) setSize({ width: w, height: h }); }}>
      {!ready && <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', gap: 14 }]} pointerEvents="none"><ActivityIndicator size="large" color={c.red} /><T color={c.dim}>جارٍ فتح الملف</T></View>}
      <Animated.View pointerEvents={hidden ? 'none' : 'box-none'} style={[{ position: 'absolute', top, start: 14, end: 14, flexDirection: 'row', gap: 10 }, shift(-(top + 60))]}>
        {find ? (
          <>
            <Glass bare style={{ flex: 1, height: 46, flexDirection: 'row', alignItems: 'center', paddingStart: 16 }}>
              <TextInput autoFocus value={q} onChangeText={setQ} onSubmitEditing={() => run('step', 1)} returnKeyType="search" submitBehavior="blurAndSubmit" placeholder="ابحث داخل الملف" placeholderTextColor={c.dim} autoCorrect={false} accessibilityLabel="ابحث داخل الملف" style={[inputFont, { flex: 1, minWidth: 0, height: 46, fontSize: 17, color: c.ink, padding: 0, textAlign: 'right' }]} />
              <T size={14} color={c.dim}>{hits.n ? `\u2066${hits.i}/${hits.n}\u2069` : q.trim().length > 1 && hits.done ? (hits.image ? 'صور بلا نص' : 'لا نتائج') : ''}</T>
              <Tap onPress={() => run('step', -1)} accessibilityLabel="النتيجة السابقة" style={{ ...rnd, width: 42 }}><Icon n="up" /></Tap>
              <Tap onPress={() => run('step', 1)} accessibilityLabel="النتيجة التالية" style={{ ...rnd, width: 42 }}><Icon n="down" /></Tap>
            </Glass>
            <Tap onPress={endFind} accessibilityLabel="إغلاق البحث"><Glass bare interactive style={rnd}><Icon n="x" /></Glass></Tap>
          </>
        ) : (
          <>
            <Tap onPress={onBack} accessibilityLabel="رجوع للمكتبة"><Glass bare interactive style={rnd}><Icon n="back" /></Glass></Tap>
            <View style={{ flex: 1, alignItems: 'center' }}><Glass bare style={{ width: tw, height: 46, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' }}><T w="600" numberOfLines={1}>{b.name}</T></Glass></View>
            <Tap onPress={onMore} accessibilityLabel="خيارات الملف"><Glass bare interactive style={rnd}><Icon n="dots" /></Glass></Tap>
          </>
        )}
      </Animated.View>

      {sel && (
        <View style={{ position: 'absolute', bottom: bottom + ch + 14, start: 0, end: 0, alignItems: 'center' }} pointerEvents="box-none">
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, height: 54, borderRadius: 27, backgroundColor: c.card, boxShadow: '0 8px 24px rgba(0,0,0,0.28)', borderWidth: 1, borderColor: c.line }}>
            {COL.map((k, i) => <Tap key={k} onPress={() => run('mark', i)} accessibilityLabel={'تظليل ' + ['أصفر', 'أخضر', 'وردي'][i]} style={rnd}><View style={{ width: 27, height: 27, borderRadius: 14, backgroundColor: k, borderWidth: 1, borderColor: '#0002' }} /></Tap>)}
            <Tap onPress={() => run('copy')} style={{ ...rnd, width: 60 }}><T w="600">نسخ</T></Tap>
          </View>
        </View>
      )}

      <Animated.View pointerEvents={hidden ? 'none' : 'box-none'} style={[{ position: 'absolute', bottom, start: 0, end: 0, alignItems: 'center' }, shift(bottom + ch + 30)]}>
        <Glass bare r={32} style={{ width: cw, height: ch, paddingHorizontal: 10, paddingTop: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, height: 38 }}>
            <Tap accessibilityLabel="الذهاب إلى صفحة" style={{ height: 38, justifyContent: 'center' }} onPress={() => sheet(<Prompt title="الذهاب إلى صفحة" note={'من 1 إلى ' + b.pages} value={String(b.page)} yes="انتقال" kind="number" onOk={v => goPage(Number(v) || 1)} />)}><T size={14} w="600">صفحة {b.page}</T></Tap>
            <Slider n={b.page} max={b.pages} on={n => run('go', n)} />
            <T size={14} w="600">{b.pages}</T>
          </View>
          <View style={{ flexDirection: 'row' }}>
            {act('list', 'الصفحات والفهرس', () => sheet(<Contents b={bRef} out={out.current} thumbs={thumbs} bus={bus} run={run} go={goPage} save={save} />))}
            {act('find', 'بحث', () => { setClean(false); setFind(true); })}
            {act('mark', 'علامة على الصفحة', () => { save({ marks: marked ? b.marks.filter(x => x !== b.page) : [...b.marks, b.page].sort((x, y) => x - y) }); toast(marked ? 'أُزيلت العلامة' : 'وُضعت علامة على صفحة ' + b.page); }, marked)}
            {act('sun', 'طريقة العرض', () => sheet(<Display zoom={zoom} bus={bus} run={run} />))}
          </View>
        </Glass>
      </Animated.View>
    </View>
  );
}

function Slider({ n, max, on }: { n: number; max: number; on: (n: number) => void }) {
  const { c } = useUI();
  const box = useRef<VRef>(null);
  const at = useRef({ x: 0, w: 1 });
  const last = useRef(0);
  const [live, setLive] = useState<number | null>(null);
  const cb = useRef({ max, on });
  cb.current = { max, on };
  const pan = useMemo(() => {
    const move = (px: number) => {
      const { x, w } = at.current, f = Math.max(0, Math.min(1, (px - x - 17) / (w - 34)));
      const v = 1 + Math.round((RTL ? 1 - f : f) * (cb.current.max - 1));
      if (v !== last.current) { last.current = v; setLive(v); cb.current.on(v); }
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: e => { const px = e.nativeEvent.pageX; last.current = 0; box.current?.measureInWindow((x, _y, w) => { at.current = { x, w: Math.max(w, 35) }; move(px); }); },
      onPanResponderMove: e => move(e.nativeEvent.pageX),
      onPanResponderRelease: () => setTimeout(() => setLive(null), 350), onPanResponderTerminate: () => setLive(null),
    });
  }, []);
  const p = max > 1 ? ((live ?? n) - 1) / (max - 1) : 1;
  return (
    <View ref={box} {...pan.panHandlers} accessible accessibilityRole="adjustable" accessibilityLabel="الصفحة" accessibilityValue={{ min: 1, max, now: n }} accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={e => on(n + (e.nativeEvent.actionName === 'increment' ? 1 : -1))} style={{ flex: 1, height: 38, justifyContent: 'center' }}>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: c.pill }}><View style={{ height: 6, borderRadius: 3, width: `${p * 100}%`, backgroundColor: c.red }} /></View>
      <View pointerEvents="none" style={{ position: 'absolute', start: 0, end: 34, height: 22 }}><View style={{ position: 'absolute', start: `${p * 100}%`, width: 34, height: 22, borderRadius: 11, backgroundColor: '#fff', boxShadow: '0 1px 6px rgba(0,0,0,0.35)' }} /></View>
    </View>
  );
}

const TINTS = [['white', 'أبيض', '#ffffff', '#17120f'], ['sepia', 'سيبيا', '#f3e2c1', '#4a3518'], ['night', 'ليلي', '#1b1818', '#efe8e5']] as const;
function Display({ zoom, bus, run }: { zoom: RefObject<number>; bus: Set<(m: Msg) => void>; run: (f: string, ...a: unknown[]) => void }) {
  const { c, s, set } = useUI();
  const [z, setZ] = useState(zoom.current);
  useEffect(() => { const h = (m: Msg) => { if (m.t === 'zoom') setZ(m.z); }; bus.add(h); return () => void bus.delete(h); }, []);
  const lab = (t: string) => <T w="600" style={{ marginTop: 18, marginBottom: 8, marginHorizontal: 4 }}>{t}</T>;
  return (
    <>
      <T w="600" style={{ marginBottom: 10, marginHorizontal: 4 }}>لون الصفحة</T>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {TINTS.map(([k, t, bg, ink]) => <Tap key={k} onPress={() => set({ tint: k })} accessibilityState={{ selected: s.tint === k }} style={{ flex: 1, height: 70, borderRadius: 20, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', borderWidth: s.tint === k ? 3 : 1, borderColor: s.tint === k ? c.red : c.line }}><T w="600" color={ink}>{t}</T></Tap>)}
      </View>
      {lab('التقليب')}<Seg opts={[['v', 'رأسي'], ['rtl', 'من اليمين'], ['ltr', 'من اليسار']]} v={s.flow} on={flow => set({ flow })} />
      {lab('المظهر')}<Seg opts={[['auto', 'تلقائي'], ['light', 'فاتح'], ['dark', 'داكن']]} v={s.mode} on={mode => set({ mode })} />
      <Group style={{ marginTop: 20, marginBottom: 4, backgroundColor: c.soft }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingStart: 18, height: 56 }}>
          <T style={{ flex: 1 }}>التكبير</T>
          <Tap onPress={() => run('zoomBy', -0.25)} accessibilityLabel="تصغير" style={{ width: 52, height: 56, alignItems: 'center', justifyContent: 'center' }}><T size={26}>−</T></Tap>
          <T color={c.dim} style={{ width: 54, textAlign: 'center' }}>{Math.round(z * 100)}%</T>
          <Tap onPress={() => run('zoomBy', 0.25)} accessibilityLabel="تكبير" style={{ width: 52, height: 56, alignItems: 'center', justifyContent: 'center' }}><T size={26}>+</T></Tap>
        </View>
      </Group>
    </>
  );
}

function Contents({ b, out, thumbs, bus, run, go, save }: { b: RefObject<Book>; out: Out[]; thumbs: RefObject<Record<number, string>>; bus: Set<(m: Msg) => void>; run: (f: string, ...a: unknown[]) => void; go: (n: number) => void; save: (p: Partial<Book>) => void }) {
  const { c } = useUI();
  const [tab, setTab] = useState<'p' | 'o' | 'm'>('p');
  const [, tick] = useState(0);
  const { width } = useWindowDimensions();
  const N = b.current.pages, cur = b.current.page, STEP = 24;
  // تُعرض المصغّرات على دفعات من 24 حتى لا تثقل الملفات الكبيرة
  const [from, setFrom] = useState(Math.floor((cur - 1) / STEP) * STEP);
  const w = Math.floor((Math.min(width - 16, 520) - 36 - 28 - 2) / 3);
  useEffect(() => { const h = (m: Msg) => { if (m.t === 'thumb') tick(x => x + 1); }; bus.add(h); return () => void bus.delete(h); }, []);
  useEffect(() => { if (tab === 'p') for (let i = from; i < Math.min(N, from + STEP); i++) if (!thumbs.current[i]) run('thumb', i); }, [tab, from]);
  const none = (t: string) => <T color={c.dim} style={{ textAlign: 'center', padding: 36 }}>{t}</T>;
  const hl = b.current.hl, marks = b.current.marks;
  const upd = (p: Partial<Book>) => { save(p); setTimeout(() => tick(x => x + 1), 30); };
  const jump = (t: string, i: number) => <Tap onPress={() => setFrom(i)} style={{ paddingHorizontal: 18, height: 44, borderRadius: 22, backgroundColor: c.soft, justifyContent: 'center' }}><T size={15} w="600">{t}</T></Tap>;
  return (
    <View style={{ minHeight: 360 }}>
      <Seg opts={[['p', 'الصفحات'], ['o', 'الفهرس'], ['m', 'العلامات']]} v={tab} on={setTab} />
      <View style={{ height: 16 }} />
      {tab === 'p' && (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
            {Array.from({ length: Math.min(STEP, N - from) }, (_, k) => from + k).map(i => (
              <Tap key={i} onPress={() => go(i + 1)} accessibilityLabel={'صفحة ' + (i + 1)} style={{ width: w, alignItems: 'center' }}>
                <View style={{ width: w, height: w * 1.414, borderRadius: 7, backgroundColor: '#fff', overflow: 'hidden', borderWidth: i + 1 === cur ? 3 : 1, borderColor: i + 1 === cur ? c.red : c.line }}>{thumbs.current[i] && <Image source={{ uri: thumbs.current[i] }} resizeMode="contain" style={{ width: '100%', height: '100%' }} />}</View>
                <T size={14} w={i + 1 === cur ? '700' : '400'} color={i + 1 === cur ? c.red : undefined}>{i + 1}</T>
              </Tap>
            ))}
          </View>
          {N > STEP && <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 }}>{from > 0 ? jump('السابق', from - STEP) : <View />}{from + STEP < N ? jump('التالي', from + STEP) : <View />}</View>}
        </>
      )}
      {tab === 'o' && (out.length ? (
        <Group style={{ backgroundColor: c.soft }}>{out.map((x, i) => <Tap key={i} disabled={x.p < 0} onPress={() => go(x.p + 1)} style={{ flexDirection: 'row', gap: 10, minHeight: 52, alignItems: 'center', paddingEnd: 18, paddingStart: 18 + x.n * 18, paddingVertical: 8, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderColor: c.line }}><T style={{ flex: 1 }}>{x.title}</T>{x.p >= 0 && <T color={c.dim}>{x.p + 1}</T>}</Tap>)}</Group>
      ) : none('لا يحتوي هذا الملف على فهرس'))}
      {tab === 'm' && (marks.length + hl.length ? (
        <Group style={{ backgroundColor: c.soft }}>
          {[...marks.map(n => ({ n, t: 'صفحة ' + n, k: '', del: () => upd({ marks: marks.filter(x => x !== n) }) })), ...hl.map((h, j) => ({ n: h.p + 1, t: h.t, k: COL[h.c], del: () => { const rest = hl.filter((_, x) => x !== j); upd({ hl: rest }); run('setHl', rest); } }))].map((x, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderColor: c.line }}>
              <Tap onPress={() => go(x.n)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, paddingStart: 18, paddingVertical: 8 }}>{x.k ? <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: x.k }} /> : <Icon n="mark" />}<T style={{ flex: 1 }} numberOfLines={3}>{x.t}</T></Tap>
              <Tap onPress={x.del} accessibilityLabel="حذف" style={{ width: 52, height: 54, alignItems: 'center', justifyContent: 'center' }}><Icon n="x" size={20} color={c.dim} /></Tap>
            </View>
          ))}
        </Group>
      ) : none('ضع علامة من زر الشريط السفلي، أو حدّد نصًا بإصبعك لتظليله'))}
    </View>
  );
}

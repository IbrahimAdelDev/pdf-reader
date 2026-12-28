import * as Clipboard from 'expo-clipboard';
import { useKeepAwake } from 'expo-keep-awake';
import { RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Image, PanResponder, Platform, StyleSheet, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { EngineRef, Msg } from './Engine';
import { getInk, pdfUri, setInk } from './fs';
import { Prompt } from './Sheet';
import { useSpeech } from './speech';
import { Translate } from './Translate';
import { Book, COL, Glass, Group, Hl, Icon, inputFont, RTL, Seg, SegTabs, Signature, Stroke, T, Tap, useBack, useUI } from './ui';
import { VoiceSheet } from './VoiceSheet';

type Out = { title: string; n: number; p: number };
export type Box = { width: number; height: number };
type Mode = 'read' | 'find' | 'speak' | 'draw' | 'place' | 'tr';
type Props = { b: Book; eng: RefObject<EngineRef | null>; bus: Set<(m: Msg) => void>; save: (p: Partial<Book>) => void; onBack: () => void; onMore: () => void; full: Box; box: Box; wide: boolean; split: number | null; setSplit: (r: number | null) => void };
const INKS = ['#17120f', '#1d4ed8', '#d92d20', '#15803d'];
const MARKS = ['#ffd400', '#5fd068', '#ff7fa0', '#5bb8ff'];

export function Reader({ b, eng, bus, save, onBack, onMore, full, box, wide, split, setSplit }: Props) {
  useKeepAwake();
  const { c, s, set, toast, sheet } = useUI();
  const ins = useSafeAreaInsets();
  const { width, height } = box;
  const [ready, setReady] = useState(false);
  const [clean, setClean] = useState(false);
  const [mode, setMode] = useState<Mode>('read');
  const [q, setQ] = useState('');
  const [hits, setHits] = useState({ i: 0, n: 0, done: false, image: false });
  const [sel, setSel] = useState(false);
  const [pen, setPen] = useState({ t: 'pen', k: 0, w: 1 });
  const [undo, setUndo] = useState(0);
  const [tapped, setTapped] = useState<{ i: number; n: number } | null>(null);
  const out = useRef<Out[]>([]);
  const thumbs = useRef<Record<number, string>>({});
  const zoom = useRef(1);
  const bRef = useRef(b);
  bRef.current = b;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const run = (fn: string, ...a: unknown[]) => eng.current?.run(fn, ...a);
  const tr = split != null;
  const bottom = Math.max(14, ins.bottom);
  const cw = Math.min(width - 24, 430), ch = 102;

  /* جمل الصفحات تأتي من المحرك مرة واحدة لكل صفحة */
  const segs = useRef(new Map<number, Promise<Seg[]>>());
  const segWait = useRef(new Map<number, (g: Seg[]) => void>());
  const seg = (i: number) => {
    let p = segs.current.get(i);
    if (!p) { p = new Promise(r => segWait.current.set(i, r)); segs.current.set(i, p); run('segs', i); }
    return p;
  };
  const speech = useSpeech({ pages: b.pages, s, seg, run, toast, noVoice: () => { toast('الصوت غير مثبّت على الهاتف'); sheet(<VoiceSheet />); } });
  const speechRef = useRef(speech);
  speechRef.current = speech;

  const editHl = (id: string) => { const h = bRef.current.hl.find(x => x.i === id); if (h) sheet(<HlSheet h={h} on={upd} />); };
  const upd = (h: Hl | null, id: string) => { const hl = h ? bRef.current.hl.map(x => (x.i === id ? h : x)) : bRef.current.hl.filter(x => x.i !== id); save({ hl }); run('setHl', hl); };
  useEffect(() => {
    const h = (m: Msg) => {
      if (m.id && m.id !== b.id) return;
      if (m.t === 'opened') setReady(true);
      else if (m.t === 'outline') out.current = m.items;
      else if (m.t === 'page') { if (bRef.current.page !== m.n) save({ page: m.n }); }
      else if (m.t === 'tap') { if (modeRef.current === 'read' || modeRef.current === 'speak') setClean(v => !v); }
      else if (m.t === 'hits') setHits({ i: m.i, n: m.n, done: !!m.done, image: !!m.image });
      else if (m.t === 'sel') setSel(m.on);
      else if (m.t === 'marked') { if (m.add.length) { const hl = [...bRef.current.hl, ...m.add]; save({ hl }); if (m.note) sheet(<HlSheet h={m.add[0]} on={upd} fresh />); } }
      else if (m.t === 'hlTap') editHl(m.i);
      else if (m.t === 'segs') { segWait.current.get(m.i)?.(m.items); segWait.current.delete(m.i); }
      else if (m.t === 'segTap') { if (modeRef.current === 'speak') speechRef.current.play(m.i, m.n); else { setTapped({ i: m.i, n: m.n }); run('focus', m.i, m.n); if (speechRef.current.st.playing) speechRef.current.play(m.i, m.n); } }
      else if (m.t === 'ink') { let a: Stroke[] = getInk(b.id); if (m.del) a = a.filter(x => !m.del.includes(x.i)); if (m.add) a = [...a, ...m.add]; setInk(b.id, a); }
      else if (m.t === 'undo') setUndo(m.n);
      else if (m.t === 'copy') Clipboard.setStringAsync(m.text).then(() => toast('تم النسخ'));
      else if (m.t === 'zoom') zoom.current = m.z;
      else if (m.t === 'thumb') thumbs.current[m.i] = m.d;
    };
    bus.add(h);
    return () => { bus.delete(h); run('freeThumbs'); };
  }, [b.id]);

  /* الأوضاع */
  const go = (m: Mode) => {
    setClean(false);
    if (m !== 'find' && mode === 'find') { setQ(''); setHits({ i: 0, n: 0, done: false, image: false }); run('endFind'); }
    if (mode === 'speak' && m !== 'speak') speech.stop();
    if (mode === 'tr' && m !== 'tr') { speech.stop(); setTapped(null); setSplit(null); }
    if (mode === 'draw' && m === 'read') run('draw', null);
    if (m === 'tr') setSplit(0.5);
    if (m === 'speak') speech.play(b.page - 1);
    run('segTap', m === 'speak' || m === 'tr');
    setMode(m);
  };
  const place = (sig: Signature) => { sheet(null); run('place', sig); setMode('place'); };
  useBack(true, () => (mode === 'read' ? onBack() : mode === 'place' ? (run('placeEnd', false), setMode('draw')) : go('read')));
  useEffect(() => {
    if (mode !== 'draw') return;
    const mk = pen.t === 'marker';
    run('draw', { t: pen.t, c: (mk ? MARKS : INKS)[pen.k], w: (mk ? [16, 24, 34] : [2.2, 4, 7])[pen.w], o: mk ? 0.4 : 1 });
  }, [mode, pen]);
  useEffect(() => {
    if (mode !== 'find') return;
    const t = setTimeout(() => run('find', q), 280);
    return () => clearTimeout(t);
  }, [q, mode]);

  // على أندرويد يرسم المحرك الزجاج خلف الأزرار الأصلية بنفس أماكنها
  const top = ins.top + 12;
  const tw = Math.max(60, Math.min(width - 28 - 2 * 56, 46 + b.name.length * 11));
  useEffect(() => {
    if (Platform.OS === 'ios') return;
    const bar = tr ? [] : [{ x: (width - cw) / 2, y: height - bottom - ch, w: cw, h: ch, r: 32, lens: !s.solid }];
    const right = { x: width - 14 - 46, y: top, w: 46, h: 46, r: 23 }, left = { ...right, x: 14 };
    run('glass', mode === 'find' ? [left, { x: 70, y: top, w: width - 84, h: 46, r: 23 }, ...bar] : [right, left, { x: (width - tw) / 2, y: top, w: tw, h: 46, r: 23 }, ...bar]);
  }, [width, height, mode === 'find', tr, s.solid, bottom, top, tw, ready]);
  const show = useRef(new Animated.Value(1)).current;
  const hidden = clean && (mode === 'read' || mode === 'speak');
  useEffect(() => {
    run('clean', hidden);
    Animated.timing(show, { toValue: hidden ? 0 : 1, duration: 250, useNativeDriver: true }).start();
  }, [hidden]);
  // GlassView لا يقبل opacity على iOS، لذلك نخفي الأشرطة بالحركة خارج الشاشة
  const shift = (d: number) => ({ transform: [{ translateY: show.interpolate({ inputRange: [0, 1], outputRange: [d, 0] }) }], ...(Platform.OS === 'ios' ? null : { opacity: show }) });

  const marked = b.marks.includes(b.page);
  const goPage = (n: number) => { sheet(null); run('go', n); };
  const rnd = { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' } as const;
  const act = (n: string, label: string, onPress: () => void, on = false, off = false) => (
    <Tap key={n} onPress={onPress} disabled={!ready || off} accessibilityLabel={label} accessibilityState={{ selected: on }} style={{ flex: 1, height: 48, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.3 : 1 }}><Icon n={n} color={on ? c.red : undefined} fill={on && n === 'mark'} /></Tap>
  );
  const row = { flexDirection: 'row', alignItems: 'center' } as const;
  const sp = speech.st;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <View style={{ position: 'absolute', top: 0, start: 0, width, height, overflow: 'hidden' }} pointerEvents="box-none">
        {!ready && <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', gap: 14 }]} pointerEvents="none"><ActivityIndicator size="large" color={c.red} /><T color={c.dim}>جارٍ فتح الملف</T></View>}
        <Animated.View pointerEvents={hidden ? 'none' : 'box-none'} style={[{ position: 'absolute', top, start: 14, end: 14, flexDirection: 'row', gap: 10 }, shift(-(top + 60))]}>
          {mode === 'find' ? (
            <>
              <Glass bare style={{ flex: 1, height: 46, flexDirection: 'row', alignItems: 'center', paddingStart: 16 }}>
                <TextInput autoFocus value={q} onChangeText={setQ} onSubmitEditing={() => run('step', 1)} returnKeyType="search" submitBehavior="blurAndSubmit" placeholder="ابحث داخل الملف" placeholderTextColor={c.dim} autoCorrect={false} accessibilityLabel="ابحث داخل الملف" style={[inputFont, { flex: 1, minWidth: 0, height: 46, fontSize: 17, color: c.ink, padding: 0, textAlign: 'right' }]} />
                <T size={14} color={c.dim}>{hits.n ? `\u2066${hits.i}/${hits.n}\u2069` : q.trim().length > 1 && hits.done ? (hits.image ? 'صور بلا نص' : 'لا نتائج') : ''}</T>
                <Tap onPress={() => run('step', -1)} accessibilityLabel="النتيجة السابقة" style={{ ...rnd, width: 42 }}><Icon n="up" /></Tap>
                <Tap onPress={() => run('step', 1)} accessibilityLabel="النتيجة التالية" style={{ ...rnd, width: 42 }}><Icon n="down" /></Tap>
              </Glass>
              <Tap onPress={() => go('read')} accessibilityLabel="إغلاق البحث"><Glass bare interactive style={rnd}><Icon n="x" /></Glass></Tap>
            </>
          ) : (
            <>
              <Tap onPress={onBack} accessibilityLabel="رجوع للمكتبة"><Glass bare interactive style={rnd}><Icon n="back" /></Glass></Tap>
              <View style={{ flex: 1, alignItems: 'center' }}><Glass bare style={{ width: tw, height: 46, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' }}><T w="600" numberOfLines={1}>{b.name}</T></Glass></View>
              <Tap onPress={onMore} accessibilityLabel="خيارات الملف"><Glass bare interactive style={rnd}><Icon n="dots" /></Glass></Tap>
            </>
          )}
        </Animated.View>

        {sel && mode !== 'draw' && (
          <View style={{ position: 'absolute', bottom: tr ? 14 : bottom + ch + 14, start: 0, end: 0, alignItems: 'center' }} pointerEvents="box-none">
            <View style={{ ...row, paddingHorizontal: 8, height: 54, borderRadius: 27, backgroundColor: c.card, boxShadow: '0 8px 24px rgba(0,0,0,0.28)', borderWidth: 1, borderColor: c.line }}>
              {COL.map((k, i) => <Tap key={k} onPress={() => run('mark', i)} accessibilityLabel={'تظليل ' + ['أصفر', 'أخضر', 'وردي'][i]} style={rnd}><View style={{ width: 27, height: 27, borderRadius: 14, backgroundColor: k, borderWidth: 1, borderColor: '#0002' }} /></Tap>)}
              <Tap onPress={() => run('mark', 0, true)} accessibilityLabel="تظليل مع ملاحظة" style={rnd}><Icon n="note" /></Tap>
              <Tap onPress={() => run('copy')} style={{ ...rnd, width: 56 }}><T w="600">نسخ</T></Tap>
            </View>
          </View>
        )}

        {!tr && (
          <Animated.View pointerEvents={hidden ? 'none' : 'box-none'} style={[{ position: 'absolute', bottom, start: 0, end: 0, alignItems: 'center' }, shift(bottom + ch + 30)]}>
            <Glass bare r={32} style={{ width: cw, height: ch, paddingHorizontal: 10, paddingTop: 8 }}>
              {mode === 'speak' ? (
                <>
                  <View style={{ ...row, height: 38, paddingHorizontal: 10, gap: 10 }}>
                    <T size={14} w="600" style={{ flex: 1 }} numberOfLines={1}>صفحة {sp.i + 1}{sp.total ? `، جملة ${sp.n + 1} من ${sp.total}` : ''}</T>
                    <Tap onPress={() => set({ rate: { 0.8: 1, 1: 1.25, 1.25: 1.5, 1.5: 2, 2: 0.8 }[s.rate] ?? 1 })} accessibilityLabel={'السرعة ' + s.rate} style={{ height: 34, minWidth: 54, borderRadius: 17, backgroundColor: c.pill, alignItems: 'center', justifyContent: 'center' }}><T size={14} w="700">{'\u2066×' + s.rate + '\u2069'}</T></Tap>
                  </View>
                  <View style={row}>
                    {act('voice', 'اختيار الصوت', () => { speech.pause(); sheet(<VoiceSheet />); })}
                    {act('next', 'الجملة التالية', () => speech.step(1))}
                    {act(sp.playing ? 'pause' : 'play', sp.playing ? 'إيقاف مؤقت' : 'تشغيل', speech.toggle, true)}
                    {act('prev', 'الجملة السابقة', () => speech.step(-1))}
                    {act('x', 'إنهاء القراءة', () => go('read'))}
                  </View>
                </>
              ) : mode === 'draw' ? (
                <>
                  <View style={{ ...row, height: 38, justifyContent: 'space-between', paddingHorizontal: 6 }}>
                    {pen.t === 'erase' ? <T size={14} color={c.dim}>مرّر إصبعك على الخط لمسحه. إصبعان للتحريك</T> : (
                      <>
                        {(pen.t === 'marker' ? MARKS : INKS).map((k, i) => <Tap key={k} onPress={() => setPen({ ...pen, k: i })} accessibilityLabel={'لون ' + (i + 1)} style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 28, height: 28, borderRadius: 14, borderWidth: 2.5, borderColor: pen.k === i ? c.red : 'transparent', padding: 2.5 }}><View style={{ flex: 1, borderRadius: 10, backgroundColor: k, borderWidth: 1, borderColor: '#fff6' }} /></View></Tap>)}
                        <View style={{ width: 1, height: 22, backgroundColor: c.line }} />
                        {[6, 10, 15].map((k, i) => <Tap key={k} onPress={() => setPen({ ...pen, w: i })} accessibilityLabel={['رفيع', 'متوسط', 'عريض'][i]} style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19, backgroundColor: pen.w === i ? c.pill : 'transparent' }}><View style={{ width: k, height: k, borderRadius: k, backgroundColor: c.ink }} /></Tap>)}
                      </>
                    )}
                  </View>
                  <View style={row}>
                    {act('pen', 'قلم', () => setPen({ t: 'pen', k: 0, w: 1 }), pen.t === 'pen')}
                    {act('marker', 'قلم تحديد', () => setPen({ t: 'marker', k: 0, w: 1 }), pen.t === 'marker')}
                    {act('erase', 'ممحاة', () => setPen({ ...pen, t: 'erase' }), pen.t === 'erase')}
                    {act('sign', 'توقيع', () => sheet(<SignSheet onPick={place} />))}
                    {act('undo', 'تراجع', () => run('undo'), false, !undo)}
                    {act('check', 'تم', () => go('read'))}
                  </View>
                </>
              ) : mode === 'place' ? (
                <>
                  <T size={14} style={{ height: 38, textAlign: 'center', lineHeight: 36 }}>اسحب التوقيع لمكانه، وغيّر حجمه من الدائرة الحمراء</T>
                  <View style={{ ...row, gap: 10, paddingHorizontal: 6 }}>
                    <Tap onPress={() => { run('placeEnd', true); setMode('draw'); }} style={{ flex: 1, height: 44, borderRadius: 22, backgroundColor: c.fill, alignItems: 'center', justifyContent: 'center' }}><T w="600" color="#fff">تثبيت</T></Tap>
                    <Tap onPress={() => { run('placeEnd', false); setMode('draw'); }} style={{ flex: 1, height: 44, borderRadius: 22, backgroundColor: c.pill, alignItems: 'center', justifyContent: 'center' }}><T w="600">إلغاء</T></Tap>
                  </View>
                </>
              ) : (
                <>
                  <View style={{ ...row, gap: 12, paddingHorizontal: 10, height: 38 }}>
                    <Tap accessibilityLabel="الذهاب إلى صفحة" style={{ height: 38, justifyContent: 'center' }} onPress={() => sheet(<Prompt title="الذهاب إلى صفحة" note={'من 1 إلى ' + b.pages} value={String(b.page)} yes="انتقال" kind="number" onOk={v => goPage(Number(v) || 1)} />)}><T size={14} w="600">صفحة {b.page}</T></Tap>
                    <Slider n={b.page} max={b.pages} on={n => run('go', n)} />
                    <T size={14} w="600">{b.pages}</T>
                  </View>
                  <View style={row}>
                    {act('list', 'الصفحات والفهرس', () => sheet(<Contents b={bRef} out={out.current} thumbs={thumbs} bus={bus} run={run} go={goPage} save={save} edit={editHl} />))}
                    {act('find', 'بحث', () => go('find'))}
                    {act('audio', 'قراءة بالصوت', () => go('speak'))}
                    {act('tr', 'ترجمة', () => go('tr'))}
                    {act('pen', 'كتابة وتوقيع', () => go('draw'))}
                    {act('mark', 'علامة على الصفحة', () => { save({ marks: marked ? b.marks.filter(x => x !== b.page) : [...b.marks, b.page].sort((x, y) => x - y) }); toast(marked ? 'أُزيلت العلامة' : 'وُضعت علامة على صفحة ' + b.page); }, marked)}
                    {act('sun', 'طريقة العرض', () => sheet(<Display zoom={zoom} bus={bus} run={run} />))}
                  </View>
                </>
              )}
            </Glass>
          </Animated.View>
        )}
      </View>
      {tr && (
        <Translate
          b={b} seg={seg} full={full} wide={wide} split={split} setSplit={setSplit} close={() => go('read')} go={n => run('go', n)}
          at={sp.playing ? { i: sp.i, n: sp.n } : tapped} playing={sp.playing}
          onPick={n => { setTapped({ i: b.page - 1, n }); run('focus', b.page - 1, n); if (sp.playing) speech.play(b.page - 1, n); }}
          onPlay={() => (sp.playing ? speech.pause() : speech.play(b.page - 1, tapped?.i === b.page - 1 ? tapped.n : 0))}
          quiet={speech.pause}
        />
      )}
    </View>
  );
}

function HlSheet({ h, on, fresh }: { h: Hl; on: (h: Hl | null, id: string) => void; fresh?: boolean }) {
  const { c, sheet, toast } = useUI();
  const [n, setN] = useState(h.n ?? '');
  const [k, setK] = useState(h.c);
  const btn = { flex: 1, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <>
      <T color={c.dim} numberOfLines={3} style={{ marginHorizontal: 4 }}>{h.t}</T>
      <TextInput value={n} onChangeText={setN} autoFocus={fresh} multiline placeholder="اكتب ملاحظتك هنا" placeholderTextColor={c.dim} accessibilityLabel="الملاحظة" style={[inputFont, { minHeight: 110, maxHeight: 220, borderRadius: 24, backgroundColor: c.soft, color: c.ink, padding: 16, fontSize: 17, textAlignVertical: 'top', textAlign: 'right', marginVertical: 14 }]} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16, paddingHorizontal: 4 }}>
        {COL.map((x, i) => <Tap key={x} onPress={() => setK(i)} accessibilityLabel={['أصفر', 'أخضر', 'وردي'][i]} accessibilityState={{ selected: k === i }} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: x, borderWidth: 3, borderColor: k === i ? c.red : 'transparent' }} />)}
        <View style={{ flex: 1 }} />
        <Tap onPress={() => Clipboard.setStringAsync(h.t).then(() => toast('تم النسخ'))} style={{ height: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: c.soft, justifyContent: 'center' }}><T size={15} w="600">نسخ النص</T></Tap>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Tap onPress={() => { on({ ...h, c: k, n: n.trim() || undefined }, h.i); sheet(null); }} style={{ ...btn, backgroundColor: c.fill }}><T w="600" color="#fff">حفظ</T></Tap>
        <Tap onPress={() => { on(null, h.i); sheet(null); }} style={{ ...btn, backgroundColor: c.soft }}><T w="600" color={c.red}>حذف التظليل</T></Tap>
      </View>
    </>
  );
}

/* رسم التوقيع مرة واحدة، ثم وضعه في أي صفحة */
const line = (q: number[]) => { let d = `M${q[0]} ${q[1]}`; for (let i = 2; i < q.length - 2; i += 2) d += `Q${q[i]} ${q[i + 1]} ${(q[i] + q[i + 2]) / 2} ${(q[i + 1] + q[i + 3]) / 2}`; return d + `L${q[q.length - 2]} ${q[q.length - 1] + 0.01}`; };
export function SignSheet({ onPick }: { onPick: (s: Signature) => void }) {
  const { c, s, set } = useUI();
  const [make, setMake] = useState(!s.sigs.length);
  const [lines, setLines] = useState<number[][]>([]);
  const [k, setK] = useState(0);
  const cur = useRef<number[][]>([]);
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: e => { const { locationX: x, locationY: y } = e.nativeEvent; cur.current = [...cur.current, [x, y]]; setLines(cur.current); },
    onPanResponderMove: e => { const { locationX: x, locationY: y } = e.nativeEvent, L = cur.current, q = L[L.length - 1]; if (!q || Math.hypot(x - q[q.length - 2], y - q[q.length - 1]) < 2) return; cur.current = [...L.slice(0, -1), [...q, x, y]]; setLines(cur.current); },
  }), []);
  const done = () => {
    const xs = lines.flatMap(q => q.filter((_, i) => !(i % 2))), ys = lines.flatMap(q => q.filter((_, i) => i % 2));
    if (xs.length < 4) return;
    const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(20, Math.max(...xs) - x0), h = Math.max(10, Math.max(...ys) - y0), f = 1000 / w;
    const sig: Signature = { a: h / w, c: INKS[k], w: 3.2 * f, s: lines.map(q => q.map((v, i) => +((v - (i % 2 ? y0 : x0)) * f).toFixed(1))) };
    set({ sigs: [sig, ...s.sigs].slice(0, 5) });
    onPick(sig);
  };
  const btn = { flex: 1, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' } as const;
  if (!make)
    return (
      <>
        <T size={21} w="700" style={{ marginHorizontal: 4, marginBottom: 12 }}>اختر توقيعًا</T>
        {s.sigs.map((g, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10, backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderColor: c.line }}>
            <Tap onPress={() => onPick(g)} accessibilityLabel={'توقيع ' + (i + 1)} style={{ flex: 1, height: 90, padding: 12 }}><Svg width="100%" height="100%" viewBox={`-20 -20 1040 ${1000 * g.a + 40}`}>{g.s.map((q, j) => <Path key={j} d={line(q)} stroke={g.c} strokeWidth={g.w} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}</Svg></Tap>
            <Tap onPress={() => set({ sigs: s.sigs.filter((_, j) => j !== i) })} accessibilityLabel="حذف التوقيع" style={{ width: 52, height: 90, alignItems: 'center', justifyContent: 'center' }}><Icon n="bin" color="#6d6461" /></Tap>
          </View>
        ))}
        <Tap onPress={() => setMake(true)} style={{ ...btn, flex: undefined, backgroundColor: c.soft }}><T w="600">توقيع جديد</T></Tap>
      </>
    );
  return (
    <>
      <T size={21} w="700" style={{ marginHorizontal: 4, marginBottom: 12 }}>وقّع بإصبعك</T>
      <View {...pan.panHandlers} accessibilityLabel="مساحة التوقيع" style={{ height: 210, borderRadius: 24, backgroundColor: '#fff', borderWidth: 1, borderColor: c.line, overflow: 'hidden' }}>
        <View pointerEvents="none" style={{ position: 'absolute', bottom: 48, left: 26, right: 26, height: 1, backgroundColor: '#0002' }} />
        <Svg pointerEvents="none" width="100%" height="100%" style={{ direction: 'ltr' }}>{lines.map((q, i) => <Path key={i} d={line(q)} stroke={INKS[k]} strokeWidth={3.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}</Svg>
      </View>
      <View style={{ flexDirection: 'row', gap: 12, marginVertical: 14, alignItems: 'center' }}>
        {INKS.slice(0, 3).map((x, i) => <Tap key={x} onPress={() => setK(i)} accessibilityLabel={['أسود', 'أزرق', 'أحمر'][i]} style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 3, borderColor: k === i ? c.red : 'transparent', padding: 4 }}><View style={{ flex: 1, borderRadius: 16, backgroundColor: x, borderWidth: 1, borderColor: '#fff6' }} /></Tap>)}
        <View style={{ flex: 1 }} />
        <Tap onPress={() => { cur.current = []; setLines([]); }} style={{ height: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: c.soft, justifyContent: 'center' }}><T size={15} w="600">مسح</T></Tap>
      </View>
      <Tap onPress={done} disabled={!lines.length} style={{ ...btn, flex: undefined, backgroundColor: c.fill, opacity: lines.length ? 1 : 0.4 }}><T w="600" color="#fff">حفظ ووضعه في الصفحة</T></Tap>
    </>
  );
}

function Slider({ n, max, on }: { n: number; max: number; on: (n: number) => void }) {
  const { c } = useUI();
  const at = useRef({ x: 0, w: 1 });
  const box = useRef<React.ComponentRef<typeof View>>(null);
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
      {lab('التقليب')}<SegTabs opts={[['v', 'رأسي'], ['rtl', 'من اليمين'], ['ltr', 'من اليسار']]} v={s.flow} on={flow => set({ flow })} />
      {lab('المظهر')}<SegTabs opts={[['auto', 'تلقائي'], ['light', 'فاتح'], ['dark', 'داكن']]} v={s.mode} on={mode => set({ mode })} />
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

/* شبكة صفحات مصغّرة على دفعات من 24 حتى لا تثقل الملفات الكبيرة */
export function PageGrid({ id, pages, start, thumbs, bus, run, on, mark }: { id: string; pages: number; start: number; thumbs: RefObject<Record<number, string>>; bus: Set<(m: Msg) => void>; run: (f: string, ...a: unknown[]) => void; on: (i: number) => void; mark: (i: number) => boolean }) {
  const { c } = useUI();
  const [, tick] = useState(0);
  const [w, setW] = useState(0);
  const STEP = 24;
  const [from, setFrom] = useState(Math.floor(start / STEP) * STEP);
  useEffect(() => { const h = (m: Msg) => { if (m.t === 'thumb' && m.id === id) { thumbs.current[m.i] = m.d; tick(x => x + 1); } }; bus.add(h); return () => void bus.delete(h); }, [id]);
  useEffect(() => { for (let i = from; i < Math.min(pages, from + STEP); i++) if (!thumbs.current[i]) run('thumb', id, pdfUri(id), i); }, [from, id]);
  const jump = (t: string, i: number) => <Tap onPress={() => setFrom(i)} style={{ paddingHorizontal: 18, height: 44, borderRadius: 22, backgroundColor: c.soft, justifyContent: 'center' }}><T size={15} w="600">{t}</T></Tap>;
  return (
    <View onLayout={e => setW(Math.floor((e.nativeEvent.layout.width - 28) / 3))}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
        {w > 0 && Array.from({ length: Math.min(STEP, pages - from) }, (_, k) => from + k).map(i => {
          const m = mark(i);
          return (
            <Tap key={i} onPress={() => on(i)} accessibilityLabel={'صفحة ' + (i + 1)} accessibilityState={{ selected: m }} style={{ width: w, alignItems: 'center' }}>
              <View style={{ width: w, height: w * 1.414, borderRadius: 7, backgroundColor: '#fff', overflow: 'hidden', borderWidth: m ? 3 : 1, borderColor: m ? c.red : c.line }}>{thumbs.current[i] && <Image source={{ uri: thumbs.current[i] }} resizeMode="contain" style={{ width: '100%', height: '100%' }} />}</View>
              <T size={14} w={m ? '700' : '400'} color={m ? c.red : undefined}>{i + 1}</T>
            </Tap>
          );
        })}
      </View>
      {pages > STEP && <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 }}>{from > 0 ? jump('السابق', from - STEP) : <View />}{from + STEP < pages ? jump('التالي', from + STEP) : <View />}</View>}
    </View>
  );
}

function Contents({ b, out, thumbs, bus, run, go, save, edit }: { b: RefObject<Book>; out: Out[]; thumbs: RefObject<Record<number, string>>; bus: Set<(m: Msg) => void>; run: (f: string, ...a: unknown[]) => void; go: (n: number) => void; save: (p: Partial<Book>) => void; edit: (id: string) => void }) {
  const { c } = useUI();
  const [tab, setTab] = useState<'p' | 'o' | 'm'>('p');
  const [, tick] = useState(0);
  const cur = b.current.page;
  const none = (t: string) => <T color={c.dim} style={{ textAlign: 'center', padding: 36 }}>{t}</T>;
  const hl = b.current.hl, marks = b.current.marks;
  const upd = (p: Partial<Book>) => { save(p); setTimeout(() => tick(x => x + 1), 30); };
  return (
    <View style={{ minHeight: 360 }}>
      <SegTabs opts={[['p', 'الصفحات'], ['o', 'الفهرس'], ['m', 'العلامات']]} v={tab} on={setTab} />
      <View style={{ height: 16 }} />
      {tab === 'p' && <PageGrid id={b.current.id} pages={b.current.pages} start={cur - 1} thumbs={thumbs} bus={bus} run={run} on={i => go(i + 1)} mark={i => i + 1 === cur} />}
      {tab === 'o' && (out.length ? (
        <Group style={{ backgroundColor: c.soft }}>{out.map((x, i) => <Tap key={i} disabled={x.p < 0} onPress={() => go(x.p + 1)} style={{ flexDirection: 'row', gap: 10, minHeight: 52, alignItems: 'center', paddingEnd: 18, paddingStart: 18 + x.n * 18, paddingVertical: 8, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderColor: c.line }}><T style={{ flex: 1 }}>{x.title}</T>{x.p >= 0 && <T color={c.dim}>{x.p + 1}</T>}</Tap>)}</Group>
      ) : none('لا يحتوي هذا الملف على فهرس'))}
      {tab === 'm' && (marks.length + hl.length ? (
        <Group style={{ backgroundColor: c.soft }}>
          {[...marks.map(n => ({ n, t: 'صفحة ' + n, k: '', note: '', id: '', del: () => upd({ marks: marks.filter(x => x !== n) }) })), ...hl.map(h => ({ n: h.p + 1, t: h.t, k: COL[h.c], note: h.n ?? '', id: h.i, del: () => { const rest = hl.filter(x => x !== h); upd({ hl: rest }); run('setHl', rest); } }))].map((x, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderColor: c.line }}>
              <Tap onPress={() => go(x.n)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, paddingStart: 18, paddingVertical: 8 }}>{x.k ? <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: x.k }} /> : <Icon n="mark" />}<View style={{ flex: 1 }}><T numberOfLines={2}>{x.t}</T>{!!x.note && <T size={14} color={c.red} numberOfLines={3}>{x.note}</T>}</View></Tap>
              {!!x.id && <Tap onPress={() => edit(x.id)} accessibilityLabel="تعديل الملاحظة" style={{ width: 46, height: 54, alignItems: 'center', justifyContent: 'center' }}><Icon n="note" size={21} color={c.dim} /></Tap>}
              <Tap onPress={x.del} accessibilityLabel="حذف" style={{ width: 48, height: 54, alignItems: 'center', justifyContent: 'center' }}><Icon n="x" size={20} color={c.dim} /></Tap>
            </View>
          ))}
        </Group>
      ) : none('ضع علامة من زر الشريط السفلي، أو حدّد نصًا بإصبعك لتظليله'))}
    </View>
  );
}

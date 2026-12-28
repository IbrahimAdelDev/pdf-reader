import { useEffect, useRef, useState } from 'react';
import { native, Say, Voice } from './native';
import { chunks } from './text';
import type { Seg, Settings } from './ui';

export const langOf = (v: Voice) => v.lang.toLowerCase().split(/[-_]/)[0];
// الأوضح أولًا، ثم ما يعمل بدون إنترنت، ثم العربية الفصحى والإنجليزية الأمريكية
export function sortVoices(list: Voice[], lang: 'ar' | 'en') {
  const region = (v: Voice) => (/-(001|xa|us)\b/i.test(v.lang) ? 1 : 0);
  return list.filter(v => langOf(v) === lang && !v.missing).sort((a, b) => Number(a.network) - Number(b.network) || b.quality - a.quality || region(b) - region(a) || a.id.localeCompare(b.id));
}
let cache: Promise<Voice[]> | null = null;
export const voices = (fresh?: boolean) => (cache = fresh || !cache ? native.voices().catch(() => []) : cache);

export async function sayItems(text: string, lang: 'ar' | 'en', s: Settings, id: string): Promise<{ items: Say[]; maps: Map<string, number[]> }> {
  const all = await voices();
  const pick = (l: 'ar' | 'en') => { const L = sortVoices(all, l), want = l === 'ar' ? s.voiceAr : s.voiceEn; return (L.find(v => v.id === want) ?? L[0])?.id; };
  const maps = new Map<string, number[]>();
  const items = chunks(text, lang).map((c, k) => { const key = `${id}|${k}`; maps.set(key, c.map); return { id: key, text: c.text, lang: c.lang, voice: pick(c.lang), rate: s.rate }; });
  return { items, maps };
}

type State = { on: boolean; playing: boolean; i: number; n: number; total: number };
export function useSpeech(o: { pages: number; s: Settings; seg: (i: number) => Promise<Seg[]>; run: (f: string, ...a: unknown[]) => void; toast: (m: string) => void; noVoice: () => void }) {
  const [st, setSt] = useState<State>({ on: false, playing: false, i: 0, n: 0, total: 0 });
  const cur = useRef(st);
  const put = (p: Partial<State>) => { cur.current = { ...cur.current, ...p }; setSt(cur.current); };
  const cb = useRef(o);
  cb.current = o;
  const gen = useRef(0);
  const live = useRef(new Map<string, { i: number; n: number; map: number[]; first: boolean; total: number }>());
  const tail = useRef<{ i: number; last: string; next: boolean }>({ i: 0, last: '', next: false });

  // نرسل الصفحة كلها لمحرك النطق دفعة واحدة، والصفحة التالية قبل انتهائها، فلا يحدث انقطاع بين الجمل
  const enqueue = async (i: number, from: number, flush: boolean) => {
    const g = gen.current;
    let list: Seg[] = [], skipped = 0;
    for (; i < cb.current.pages && skipped < 40; i++, skipped++, from = 0) {
      list = (await cb.current.seg(i)).slice();
      if (g !== gen.current) return;
      if (list.length > from) break;
      list = [];
    }
    if (!list.length) { if (flush) { cb.current.toast('لا يوجد نص للقراءة، الصفحة مصوّرة'); put({ playing: false }); } return; }
    const items: Say[] = [];
    for (let n = from; n < list.length; n++) {
      const r = await sayItems(list[n].t, list[n].l, cb.current.s, `${g}|${i}|${n}`);
      r.items.forEach((x, k) => { live.current.set(x.id, { i, n, map: r.maps.get(x.id)!, first: k === 0, total: list.length }); items.push(x); });
    }
    if (g !== gen.current) return;
    if (!items.length) return enqueue(i + 1, 0, flush);
    tail.current = { i, last: items[items.length - 1].id, next: false };
    try {
      await native.speak(items, flush);
    } catch {
      if (g === gen.current) { gen.current++; put({ playing: false }); cb.current.noVoice(); }
    }
  };
  const play = (i: number, n = 0) => {
    gen.current++;
    live.current.clear();
    put({ on: true, playing: true, i, n });
    enqueue(i, n, true);
  };
  const pause = () => { gen.current++; put({ playing: false }); native.stop().catch(() => {}); };
  const stop = () => { pause(); put({ on: false }); cb.current.run('focus', null); };
  const step = async (d: number) => {
    const { i, n } = cur.current;
    const list = await cb.current.seg(i);
    if (n + d >= 0 && n + d < list.length) return play(i, n + d);
    const j = i + d;
    if (j < 0 || j >= cb.current.pages) return;
    const L = await cb.current.seg(j);
    play(j, d < 0 ? Math.max(0, L.length - 1) : 0);
  };
  useEffect(() => {
    const l = native.addListener('onTts', e => {
      if (e.type === 'interrupted') { if (cur.current.playing) { gen.current++; put({ playing: false }); } return; }
      const x = live.current.get(e.id);
      if (!x || !e.id.startsWith(gen.current + '|')) return;
      if (e.type === 'start') {
        if (x.first) { put({ i: x.i, n: x.n, total: x.total }); cb.current.run('focus', x.i, x.n); }
        if (x.i === tail.current.i && x.n >= x.total - 2 && !tail.current.next && x.i + 1 < cb.current.pages) { tail.current.next = true; enqueue(x.i + 1, 0, false); }
      } else if (e.type === 'range') {
        const a = x.map[e.start], b = x.map[Math.min(e.end, x.map.length) - 1];
        if (a != null && b != null) cb.current.run('focus', x.i, x.n, a, b + 1);
      } else if (e.type === 'done' && e.id === tail.current.last) put({ playing: false });
      else if (e.type === 'error') { pause(); cb.current.toast('توقف النطق. لو الصوت المختار يحتاج إنترنت، جرّب صوتًا آخر'); }
    });
    return () => { l.remove(); gen.current++; native.stop().catch(() => {}); };
  }, []);
  // تغيير السرعة أو الصوت يُطبَّق فورًا من بداية الجملة
  useEffect(() => { if (cur.current.playing) play(cur.current.i, cur.current.n); }, [o.s.rate, o.s.voiceAr, o.s.voiceEn]);
  return { st, play, pause, stop, step, toggle: () => (cur.current.playing ? pause() : play(cur.current.i, cur.current.n)) };
}

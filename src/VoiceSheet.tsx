import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { native, Voice } from './native';
import { sayItems, sortVoices, voices } from './speech';
import { Group, Icon, Row, SegTabs, T, Tap, useUI } from './ui';

const SAMPLE = { ar: 'القراءة رحلة هادئة، كل صفحة فيها تفتح بابًا جديدًا. هل بدأت كتابك اليوم؟', en: 'Reading is a quiet journey. Every page opens a new door. Have you started your book today?' };
const label = (v: Voice, i: number) => (v.name ? v.name : 'صوت ' + (i + 1));

export function VoiceSheet() {
  const { c, s, set, toast } = useUI();
  const [list, setList] = useState<Voice[] | null>(null);
  const [lang, setLang] = useState<'ar' | 'en'>('ar');
  const load = () => voices(true).then(setList);
  useEffect(() => { load(); return () => void native.stop().catch(() => {}); }, []);
  const L = list ? sortVoices(list, lang) : [];
  const cur = (lang === 'ar' ? s.voiceAr : s.voiceEn) ?? L[0]?.id;
  const pick = async (v: Voice) => {
    const n = { ...s, ...(lang === 'ar' ? { voiceAr: v.id } : { voiceEn: v.id }) };
    set(n);
    try { await native.speak((await sayItems(SAMPLE[lang], lang, n, 'sample')).items, true); } catch { toast('تعذّر تشغيل هذا الصوت'); }
  };
  return (
    <>
      <T size={21} w="700" style={{ marginHorizontal: 4 }}>صوت القراءة</T>
      <T size={14} color={c.dim} style={{ marginHorizontal: 4, marginBottom: 14 }}>اضغط على الصوت لتسمعه وتختاره.</T>
      <SegTabs opts={[['ar', 'العربية'], ['en', 'English']]} v={lang} on={setLang} />
      <View style={{ height: 14 }} />
      {!list ? <ActivityIndicator color={c.red} style={{ padding: 30 }} /> : L.length ? (
        <Group style={{ backgroundColor: c.soft }}>
          {L.map((v, i) => (
            <Tap key={v.id} onPress={() => pick(v)} accessibilityState={{ selected: cur === v.id }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 18, borderTopWidth: i ? 0.5 : 0, borderColor: c.line }}>
              <View style={{ flex: 1 }}>
                <T w="600">{label(v, i)}</T>
                <T size={13} color={c.dim}>{v.lang}{v.network ? '، يحتاج إنترنت' : '، بدون إنترنت'}{v.quality >= 400 ? '، جودة عالية' : ''}</T>
              </View>
              {cur === v.id ? <Icon n="check" color={c.red} /> : <Icon n="play" size={20} color={c.dim} />}
            </Tap>
          ))}
        </Group>
      ) : <T color={c.dim} style={{ textAlign: 'center', padding: 26 }}>لا يوجد صوت {lang === 'ar' ? 'عربي' : 'إنجليزي'} مثبّت على الهاتف.</T>}
      <T w="600" style={{ marginHorizontal: 4, marginBottom: 8 }}>السرعة</T>
      <SegTabs opts={[['0.8', '0.8'], ['1', '1'], ['1.25', '1.25'], ['1.5', '1.5'], ['2', '2']]} v={String(s.rate)} on={v => set({ rate: Number(v) })} />
      <View style={{ height: 16 }} />
      {Platform.OS === 'ios' ? (
        <T size={14} color={c.dim} style={{ marginHorizontal: 4 }}>لتنزيل صوت أوضح: إعدادات الآيفون، ثم Accessibility، ثم Spoken Content، ثم Voices، ثم Arabic، واختر صوتًا مكتوبًا بجانبه Enhanced أو Premium.</T>
      ) : (
        <Group style={{ backgroundColor: c.soft, marginBottom: 6 }}>
          <Row first icon="save" label="تنزيل أصوات من إعدادات الهاتف" onPress={() => native.voiceSettings().catch(() => toast('تعذّر فتح الإعدادات'))} />
          <Row icon="undo" label="تحديث القائمة" onPress={load} />
        </Group>
      )}
    </>
  );
}

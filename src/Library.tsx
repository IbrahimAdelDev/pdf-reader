import { useMemo, useState } from 'react';
import { Image, Linking, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { thumbUri } from './fs';
import { Book, Folder, Group, Icon, inputFont, norm, pagesText, percent, Row, SegTabs, sizeText, Switch, T, Tap, useUI } from './ui';

type Acts = { books: Book[]; folders: Folder[]; folder: string | null; onFolder: (id: string | null) => void; onNewFolder: () => void; onEditFolder: (f: Folder) => void; onOpen: (b: Book) => void; onMore: (b: Book) => void; onAdd: () => void };
const useFrame = () => {
  const { width } = useWindowDimensions();
  const ins = useSafeAreaInsets();
  const side = Math.max(18, (width - 960) / 2);
  const inner = width - side * 2;
  const cols = Math.max(2, Math.floor((inner + 18) / 178));
  return { pad: { paddingTop: ins.top + 18, paddingHorizontal: side, paddingBottom: ins.bottom + 110 }, w: Math.floor((inner - 18 * (cols - 1)) / cols) };
};
const H1 = ({ t }: { t: string }) => <T size={35} w="700" accessibilityRole="header" style={{ marginBottom: 14, lineHeight: 50 }}>{t}</T>;

function Card({ b, w, onOpen, onMore }: { b: Book; w: number } & Pick<Acts, 'onOpen' | 'onMore'>) {
  const { c } = useUI();
  return (
    <View style={{ width: w }}>
      <Tap onPress={() => onOpen(b)} onLongPress={() => onMore(b)} accessibilityLabel={b.name}>
        <View style={{ width: w, height: w * 1.36, justifyContent: 'flex-end', marginBottom: 10 }}>
          <View style={{ borderRadius: 7, boxShadow: '0 8px 18px rgba(0,0,0,0.2)', height: '100%', backgroundColor: '#fff', overflow: 'hidden' }}>
            <Image source={{ uri: thumbUri(b.id) }} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
          </View>
        </View>
        <T size={15} w="600" numberOfLines={2} style={{ paddingEnd: 36 }}>{b.name}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          {b.fav && <Icon n="heart" size={13} color={c.red} fill />}
          <T size={13} color={c.dim}>{b.opened ? percent(b) + '%' : pagesText(b.pages)}</T>
        </View>
      </Tap>
      <Tap onPress={() => onMore(b)} accessibilityLabel={'خيارات ' + b.name} style={{ position: 'absolute', end: -8, bottom: 2, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <Icon n="dots" color={c.dim} />
      </Tap>
    </View>
  );
}
const Grid = ({ children }: { children: React.ReactNode }) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 18, rowGap: 24 }}>{children}</View>;
const None = ({ t }: { t: string }) => { const { c } = useUI(); return <T color={c.dim} style={{ textAlign: 'center', padding: 36, width: '100%' }}>{t}</T>; };

export function Library({ books, folders, folder, onFolder, onNewFolder, onEditFolder, onOpen, onMore, onAdd }: Acts) {
  const { c } = useUI();
  const { pad, w } = useFrame();
  const [q, setQ] = useState('');
  const list = useMemo(() => [...books].sort((a, b) => (b.opened || b.added) - (a.opened || a.added)), [books]);
  const found = q.trim() ? list.filter(b => norm(b.name).includes(norm(q)) || b.hl.some(h => h.n && norm(h.n).includes(norm(q)))) : folder ? list.filter(b => b.folder === folder) : list;
  const now = !q && !folder && list.find(b => b.opened);
  const here = folders.find(f => f.id === folder);
  const chip = (id: string | null, t: string, f?: Folder) => (
    <Tap key={id ?? 'all'} onPress={() => (f && folder === id ? onEditFolder(f) : onFolder(id))} onLongPress={() => f && onEditFolder(f)} accessibilityState={{ selected: folder === id }} style={{ height: 42, borderRadius: 21, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: folder === id ? c.fill : c.group, borderWidth: 1, borderColor: folder === id ? c.fill : c.line }}>
      {f && <Icon n="folder" size={18} color={folder === id ? '#fff' : c.dim} />}<T size={15} w="600" color={folder === id ? '#fff' : undefined}>{t}</T>{f && folder === id && <Icon n="dots" size={18} color="#fff" />}
    </Tap>
  );
  return (
    <ScrollView contentContainerStyle={pad} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
      <H1 t="المكتبة" />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 46, borderRadius: 23, backgroundColor: c.soft, paddingHorizontal: 14 }}>
        <Icon n="find" color={c.dim} />
        <TextInput value={q} onChangeText={setQ} placeholder="ابحث في ملفاتك" placeholderTextColor={c.dim} autoCorrect={false} style={[inputFont, { flex: 1, minWidth: 0, height: 46, fontSize: 17, color: c.ink, padding: 0, textAlign: 'right' }]} />
        {!!q && <Tap onPress={() => setQ('')} accessibilityLabel="مسح" hitSlop={10}><Icon n="x" size={20} color={c.dim} /></Tap>}
      </View>
      {now && (
        <Tap onPress={() => onOpen(now)} accessibilityLabel={'تابع قراءة ' + now.name} style={{ marginTop: 20 }}>
          <View style={{ flexDirection: 'row', gap: 18, padding: 16, alignItems: 'center', borderRadius: 30, borderCurve: 'continuous', backgroundColor: c.group, borderWidth: 1, borderColor: c.edge, boxShadow: c.dark ? '0 8px 24px rgba(0,0,0,0.4)' : '0 8px 24px rgba(74,29,21,0.12)' }}>
            <View style={{ borderRadius: 8, boxShadow: '0 8px 20px rgba(0,0,0,0.28)', backgroundColor: '#fff', overflow: 'hidden' }}><Image source={{ uri: thumbUri(now.id) }} style={{ width: 104, height: 146 }} /></View>
            <View style={{ flex: 1 }}>
              <T size={13} color={c.dim}>تابع القراءة</T>
              <T size={20} w="700" numberOfLines={3} style={{ marginBottom: 12 }}>{now.name}</T>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: c.pill, overflow: 'hidden', marginBottom: 6 }}><View style={{ height: 6, borderRadius: 3, width: `${percent(now)}%`, backgroundColor: c.red }} /></View>
              <T size={13} color={c.dim}>صفحة {now.page} من {now.pages}</T>
            </View>
          </View>
        </Tap>
      )}
      {!q && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18, marginTop: 20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 18 }}>
          {chip(null, 'الكل')}
          {folders.map(f => chip(f.id, f.name, f))}
          <Tap onPress={onNewFolder} accessibilityLabel="مجلد جديد" style={{ height: 42, borderRadius: 21, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderStyle: 'dashed', borderColor: c.dim }}><Icon n="plus" size={18} color={c.dim} /><T size={15} color={c.dim}>مجلد</T></Tap>
        </ScrollView>
      )}
      <T size={21} w="700" style={{ marginTop: 20, marginBottom: 12 }}>{q ? 'نتائج البحث' : here ? here.name : 'كل الملفات'}</T>
      <Grid>
        {found.map(b => <Card key={b.id} b={b} w={w} onOpen={onOpen} onMore={onMore} />)}
        {q ? !found.length && <None t="لا يوجد ملف بهذا الاسم" /> : (
          <Tap onPress={onAdd} style={{ width: w, height: w * 1.36, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.dark ? '#6b5f5b' : '#b9a49c', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <Icon n="plus" color={c.red} size={28} /><T size={15} w="600" color={c.red}>إضافة أو مسح</T>
          </Tap>
        )}
      </Grid>
    </ScrollView>
  );
}
export function Favorites({ books, onOpen, onMore }: Acts) {
  const { pad, w } = useFrame();
  const L = books.filter(b => b.fav);
  return (
    <ScrollView contentContainerStyle={pad} showsVerticalScrollIndicator={false}>
      <H1 t="المفضلة" />
      <Grid>{L.length ? L.map(b => <Card key={b.id} b={b} w={w} onOpen={onOpen} onMore={onMore} />) : <None t="اضغط على النقاط بجانب أي ملف ثم «إضافة للمفضلة» ليظهر هنا" />}</Grid>
    </ScrollView>
  );
}
export function SettingsView({ books, onWipe, onVoice, onBackup, onRestore }: { books: Book[]; onWipe: () => void; onVoice: () => void; onBackup: () => void; onRestore: () => void }) {
  const { c, s, set } = useUI();
  const { pad } = useFrame();
  return (
    <ScrollView contentContainerStyle={pad} showsVerticalScrollIndicator={false}>
      <H1 t="الإعدادات" />
      <Group>
        <View style={{ padding: 18, paddingTop: 12, gap: 8 }}><T>المظهر</T><SegTabs opts={[['auto', 'تلقائي'], ['light', 'فاتح'], ['dark', 'داكن']]} v={s.mode} on={mode => set({ mode })} /></View>
        <Row label="تقليل شفافية الزجاج" end={<Switch label="تقليل شفافية الزجاج" v={s.solid} on={() => set({ solid: !s.solid })} />} />
      </Group>
      <Group><Row first icon="audio" label="صوت القراءة وسرعتها" onPress={onVoice} /></Group>
      <Group style={{ marginBottom: 10 }}>
        <Row first icon="save" label="عمل نسخة احتياطية" onPress={onBackup} />
        <Row icon="load" label="استعادة نسخة احتياطية" onPress={onRestore} />
      </Group>
      <T size={14} color={c.dim} style={{ marginHorizontal: 8, marginBottom: 20 }}>النسخة ملف واحد فيه كل ملفاتك وعلاماتها وملاحظاتها. احفظه في Google Drive أو iCloud، واستعده من أي هاتف.</T>
      <Group style={{ marginBottom: 10 }}>
        <Row first label="الملفات" value={String(books.length)} />
        <Row label="المساحة المستخدمة" value={sizeText(books.reduce((a, b) => a + b.size, 0))} />
        <Row danger label="حذف كل الملفات من التطبيق" onPress={onWipe} />
      </Group>
      <T size={14} color={c.dim} style={{ marginHorizontal: 8, marginBottom: 30 }}>ملفاتك محفوظة على هذا الجهاز فقط ولا تُرفع إلى أي مكان. الإنترنت مطلوب مرة واحدة لتنزيل لغة الترجمة.</T>
      <View style={{ alignItems: 'flex-start', marginHorizontal: 8 }}>
        <T size={13} color={c.dim}>Project initiated & engineered by</T>
        <T size={15} w="600" accessibilityRole="link" onPress={() => Linking.openURL('https://www.linkedin.com/in/ibrahimadeldev')}>Ibrahim Adel Elkerdawy</T>
        <T size={13} color={c.dim}>Project Lead · Backend Developer · Web Developer</T>
      </View>
    </ScrollView>
  );
}

import { BlurView } from 'expo-blur';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { ComponentRef, createContext, ReactNode, RefObject, useContext, useEffect, useRef } from 'react';
import { BackHandler, I18nManager, Platform, Pressable, PressableProps, StyleProp, StyleSheet, Text, TextProps, TextStyle, View, ViewStyle } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export const RTL = Platform.OS === 'web' || I18nManager.isRTL;
export type VRef = ComponentRef<typeof View>;
export type Mode = 'auto' | 'light' | 'dark';
export type Settings = { mode: Mode; solid: boolean; tint: 'white' | 'sepia' | 'night'; flow: 'v' | 'rtl' | 'ltr' };
export type Book = { id: string; name: string; size: number; pages: number; added: number; opened: number; page: number; fav: boolean; marks: number[]; hl: Hl[] };
export type Hl = { p: number; c: number; r: number[][]; t: string };

const light = { dark: false, bg: '#ffffff', ink: '#17120f', dim: '#6d6461', red: '#d92d20', fill: '#d92d20', card: '#ffffff', group: '#ffffffc4', soft: 'rgba(118,104,96,0.10)', line: 'rgba(58,42,34,0.12)', pill: 'rgba(58,26,18,0.09)', seg: '#ffffff', sheet: '#fdf7f4', desk: '#ebe5e1', edge: 'rgba(255,255,255,0.85)', tint: 'rgba(255,255,255,0.55)', off: '#d9cfca' };
const dark: typeof light = { dark: true, bg: '#0c0a0b', ink: '#f8f3f1', dim: '#aba19e', red: '#ff6a5a', fill: '#e5483a', card: '#1d1a1b', group: '#231f20c4', soft: 'rgba(255,255,255,0.09)', line: 'rgba(255,255,255,0.12)', pill: 'rgba(255,255,255,0.14)', seg: '#6a5f5c', sheet: '#211c1e', desk: '#0c0a0b', edge: 'rgba(255,255,255,0.20)', tint: 'rgba(42,36,38,0.55)', off: '#4b4341' };
export const palette = (d: boolean) => (d ? dark : light);
export type Colors = typeof light;

type Ctx = { c: Colors; s: Settings; set: (p: Partial<Settings>) => void; blur: RefObject<VRef | null>; toast: (m: string) => void; sheet: (el: ReactNode | null, onClose?: () => void) => void };
export const UI = createContext<Ctx>(null as unknown as Ctx);
export const useUI = () => useContext(UI);

// آخر شاشة مفتوحة تستقبل زر الرجوع في أندرويد أولًا
export function useBack(active: boolean, fn: () => void) {
  const cb = useRef(fn);
  cb.current = fn;
  useEffect(() => {
    if (!active || Platform.OS !== 'android') return;
    const s = BackHandler.addEventListener('hardwareBackPress', () => (cb.current(), true));
    return () => s.remove();
  }, [active]);
}

const font = Platform.select({ android: 'Plex', web: 'IBM Plex Sans Arabic', default: undefined });
export function T({ style, w = '400', size = 16, color, ...p }: TextProps & { w?: '400' | '500' | '600' | '700'; size?: number; color?: string; style?: StyleProp<TextStyle> }) {
  const { c } = useUI();
  return <Text maxFontSizeMultiplier={1.3} {...p} style={[{ color: color ?? c.ink, fontSize: size, lineHeight: Math.round(size * 1.5), fontWeight: w, fontFamily: font }, style]} />;
}
export const inputFont = { fontFamily: font };

export const realGlass = Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
/* زجاج: Liquid Glass الأصلي على iOS 26، وضبابية حقيقية على iOS الأقدم وأندرويد.
   في القارئ على أندرويد يرسم محرك العرض الزجاج خلف الأزرار (bare). */
export function Glass({ r = 99, style, children, bare, interactive }: { r?: number; style?: StyleProp<ViewStyle>; children?: ReactNode; bare?: boolean; interactive?: boolean }) {
  const { c, s, blur } = useUI();
  const box: ViewStyle = { borderRadius: r, borderCurve: 'continuous' };
  if (bare && Platform.OS !== 'ios') return <View style={[box, style]}>{children}</View>;
  if (s.solid) return <View style={[box, { backgroundColor: c.card, boxShadow: '0 6px 20px rgba(0,0,0,0.18)' }, style]}>{children}</View>;
  if (realGlass)
    return (
      <GlassView glassEffectStyle="regular" colorScheme={c.dark ? 'dark' : 'light'} isInteractive={interactive} style={[box, style]}>
        {children}
      </GlassView>
    );
  return (
    <View style={[box, { boxShadow: c.dark ? '0 8px 24px rgba(0,0,0,0.45)' : '0 8px 24px rgba(74,29,21,0.14)' }, style]}>
      <View style={[StyleSheet.absoluteFill, box, { overflow: 'hidden' }]} pointerEvents="none">
        <BlurView intensity={c.dark ? 45 : 40} tint={c.dark ? 'dark' : 'light'} blurTarget={blur} blurMethod="dimezisBlurViewSdk31Plus" style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, box, { backgroundColor: c.tint, borderWidth: 1, borderColor: c.edge }]} />
      </View>
      {children}
    </View>
  );
}

export const Tap = ({ style, ...p }: PressableProps & { style?: StyleProp<ViewStyle> }) => <Pressable accessibilityRole="button" {...p} style={({ pressed }) => [style, pressed && { opacity: 0.55, transform: [{ scale: 0.97 }] }]} />;

const icons: Record<string, ReactNode> = {
  books: <><Rect x="3.5" y="4" width="4.5" height="16" rx="1.2" /><Rect x="8" y="4" width="4.5" height="16" rx="1.2" /><Path d="m13.6 6.3 3.4-.9a1 1 0 0 1 1.2.7l3 11.6a1 1 0 0 1-.7 1.2l-2.6.7a1 1 0 0 1-1.2-.7z" /></>,
  heart: <Path d="M12 20S3.5 15 3.5 9.2A4.6 4.6 0 0 1 12 6.8a4.6 4.6 0 0 1 8.5 2.4C20.5 15 12 20 12 20z" />,
  gear: <><Path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><Circle cx="15" cy="7" r="2.2" /><Circle cx="9" cy="17" r="2.2" /></>,
  plus: <Path d="M12 4.5v15M4.5 12h15" />,
  find: <><Circle cx="10.5" cy="10.5" r="6.5" /><Path d="m15.5 15.5 5 5" /></>,
  dots: <Path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth={3} />,
  back: <Path d="m9 5 7 7-7 7" />,
  up: <Path d="m5 15 7-7 7 7" />,
  down: <Path d="m5 9 7 7 7-7" />,
  x: <Path d="M6 6l12 12M18 6 6 18" />,
  list: <Path d="M20 6h.01M20 12h.01M20 18h.01M4 6h12M4 12h12M4 18h12" />,
  mark: <Path d="M6.500 4.500h11V20L12 15.800 6.500 20z" />,
  sun: <><Circle cx="12" cy="12" r="4" /><Path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M18.700 5.300l-1.400 1.400M6.700 17.300l-1.400 1.400" /></>,
  pen: <Path d="m4 20 1-4.500L16 4.500l3.500 3.500L8.500 19zM13.500 7l3.500 3.500" />,
  share: <Path d="M12 15V3.500M8 7l4-3.500L16 7M7.500 11H5.500v9.500h13V11h-2" />,
  bin: <Path d="M4.500 6.500h15M9 6.500v-2h6v2M6.500 6.500 7.500 20h9l1-13.500M10 10.500v5.500M14 10.500v5.500" />,
};
export function Icon({ n, size = 24, color, fill }: { n: string; size?: number; color?: string; fill?: boolean }) {
  const { c } = useUI();
  const k = color ?? c.ink;
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? k : 'none'} stroke={k} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">{icons[n]}</Svg>;
}

export function Seg<V extends string>({ opts, v, on }: { opts: [V, string][]; v: V; on: (v: V) => void }) {
  const { c } = useUI();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: c.soft, borderRadius: 22, padding: 3 }}>
      {opts.map(([k, t]) => (
        <Pressable key={k} onPress={() => on(k)} accessibilityRole="button" accessibilityState={{ selected: v === k }} style={[{ flex: 1, minHeight: 42, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }, v === k && { backgroundColor: c.seg, boxShadow: '0 2px 8px rgba(0,0,0,0.12)' }]}>
          <T size={15} w={v === k ? '600' : '400'}>{t}</T>
        </Pressable>
      ))}
    </View>
  );
}
export function Group({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { c } = useUI();
  return <View style={[{ backgroundColor: c.group, borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: c.line, marginBottom: 20 }, style]}>{children}</View>;
}
export function Row({ icon, label, value, onPress, danger, first, end }: { icon?: string; label: string; value?: string; onPress?: () => void; danger?: boolean; first?: boolean; end?: ReactNode }) {
  const { c } = useUI();
  const st: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 18, paddingVertical: 8, borderTopWidth: first ? 0 : StyleSheet.hairlineWidth, borderColor: c.line };
  const inner = <>{icon && <Icon n={icon} color={danger ? c.red : undefined} />}<T style={{ flex: 1 }} color={danger ? c.red : undefined}>{label}</T>{value != null && <T color={c.dim}>{value}</T>}{end}</>;
  return onPress ? <Tap onPress={onPress} style={st}>{inner}</Tap> : <View style={st}>{inner}</View>;
}
export function Switch({ v, on, label }: { v: boolean; on: () => void; label: string }) {
  const { c } = useUI();
  return (
    <Pressable onPress={on} hitSlop={8} accessibilityRole="switch" accessibilityState={{ checked: v }} accessibilityLabel={label} style={{ width: 58, height: 32, borderRadius: 16, padding: 3, backgroundColor: v ? c.fill : c.off, alignItems: v ? 'flex-end' : 'flex-start' }}>
      <View style={{ width: 34, height: 26, borderRadius: 13, backgroundColor: '#fff' }} />
    </Pressable>
  );
}
export const pagesText = (n: number) => (n === 1 ? 'صفحة واحدة' : n === 2 ? 'صفحتان' : n <= 10 ? n + ' صفحات' : n + ' صفحة');
export const sizeText = (n: number) => '\u2066' + (n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB') + '\u2069';
export const percent = (b: Book) => (b.pages > 1 ? Math.round(((b.page - 1) / (b.pages - 1)) * 100) : 100);
export const norm = (t: string) => t.normalize('NFKC').toLowerCase().replace(/[\u064b-\u065f\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').trim();

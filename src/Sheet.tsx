import { BlurView } from 'expo-blur';
import { GlassView } from 'expo-glass-effect';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, Easing, KeyboardAvoidingView, PanResponder, Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { inputFont, realGlass, T, Tap, useBack, useUI } from './ui';

export function SheetHost({ el, onClosed }: { el: ReactNode | null; onClosed: () => void }) {
  const { c, s, sheet } = useUI();
  const { height } = useWindowDimensions();
  const ins = useSafeAreaInsets();
  const [shown, setShown] = useState<ReactNode | null>(null);
  const y = useRef(new Animated.Value(1)).current;
  const drag = useRef(new Animated.Value(0)).current;
  const open = el != null;
  useEffect(() => {
    if (el) {
      setShown(el);
      drag.setValue(0);
      Animated.timing(y, { toValue: 0, duration: 340, easing: Easing.bezier(0.25, 1, 0.4, 1), useNativeDriver: true }).start();
    } else Animated.timing(y, { toValue: 1, duration: 200, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(({ finished }) => { if (finished) { setShown(null); onClosed(); } });
  }, [el]);
  const close = () => sheet(null);
  useBack(open, close);
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderMove: (_, g) => drag.setValue(Math.max(0, g.dy)),
    onPanResponderRelease: (_, g) => (g.dy > 80 || g.vy > 0.8 ? sheet(null) : Animated.spring(drag, { toValue: 0, useNativeDriver: true }).start()),
  })).current;
  if (!shown) return null;
  const box: ViewStyle = { borderRadius: 36, borderCurve: 'continuous', overflow: 'hidden' };
  const body = (
    <>
      <View {...pan.panHandlers} style={{ height: 30, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: c.dim, opacity: 0.5 }} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" bounces={false} contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: Math.max(18, ins.bottom) }}>{shown}</ScrollView>
    </>
  );
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={open ? 'auto' : 'none'}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#0006', opacity: y.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>
        <Pressable style={{ flex: 1 }} onPress={close} accessibilityLabel="إغلاق" />
      </Animated.View>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end', padding: 8 }} pointerEvents="box-none">
        <Animated.View accessibilityViewIsModal style={{ width: '100%', maxWidth: 520, alignSelf: 'center', maxHeight: height * 0.8, transform: [{ translateY: Animated.add(drag, y.interpolate({ inputRange: [0, 1], outputRange: [0, height * 0.85] })) }] }}>
          {realGlass && !s.solid ? (
            <GlassView glassEffectStyle="regular" colorScheme={c.dark ? 'dark' : 'light'} tintColor={c.dark ? '#211c1e99' : '#fffaf899'} style={box}>{body}</GlassView>
          ) : (
            <View style={[box, { backgroundColor: Platform.OS === 'ios' && !s.solid ? 'transparent' : c.sheet, borderWidth: 1, borderColor: c.edge }]}>
              {Platform.OS === 'ios' && !s.solid && <BlurView intensity={90} tint={c.dark ? 'systemThickMaterialDark' : 'systemThickMaterialLight'} style={StyleSheet.absoluteFill} />}
              {body}
            </View>
          )}
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

export function Prompt({ title, note, value = '', yes, kind = 'text', onOk }: { title: string; note?: string; value?: string; yes: string; kind?: 'text' | 'number' | 'password'; onOk: (v: string) => void }) {
  const { c } = useUI();
  const [v, setV] = useState(value);
  const go = () => v && onOk(v);
  return (
    <>
      <T size={21} w="700">{title}</T>
      {!!note && <T color={c.dim} style={{ marginTop: 4 }}>{note}</T>}
      <TextInput autoFocus selectTextOnFocus value={v} onChangeText={setV} onSubmitEditing={go} accessibilityLabel={title} keyboardType={kind === 'number' ? 'number-pad' : 'default'} secureTextEntry={kind === 'password'} autoCapitalize="none" autoCorrect={false} style={[inputFont, { height: 52, borderRadius: 26, backgroundColor: c.soft, color: c.ink, paddingHorizontal: 20, fontSize: 17, marginVertical: 14 }]} />
      <Tap onPress={go} style={{ height: 52, borderRadius: 26, backgroundColor: c.fill, alignItems: 'center', justifyContent: 'center' }}><T w="600" color="#fff">{yes}</T></Tap>
    </>
  );
}

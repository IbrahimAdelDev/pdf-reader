import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';
import { prepareEngine, rootUri } from './fs';

export type Msg = { t: string; [k: string]: any };
export type EngineRef = { run: (fn: string, ...args: unknown[]) => void };

// WebView محلي يعرض صفحات الـ PDF فقط، وباقي الواجهة React Native
export const Engine = forwardRef<EngineRef, { onMsg: (m: Msg) => void; bg: string }>(({ onMsg, bg }, ref) => {
  const web = useRef<WebView<{}>>(null);
  const [uri] = useState(prepareEngine);
  const [key, setKey] = useState(0);
  useImperativeHandle(ref, () => ({
    run: (fn, ...args) => web.current?.injectJavaScript(`E.${fn}(...${JSON.stringify(args).replace(/\u2028|\u2029/g, ' ')});true;`),
  }));
  const crashed = () => {
    onMsg({ t: 'crash' });
    setKey(k => k + 1);
  };
  return (
    <WebView<{}>
      key={key}
      ref={web}
      source={{ uri }}
      style={[StyleSheet.absoluteFill, { backgroundColor: bg }]}
      originWhitelist={['file://*', 'about:*']}
      allowingReadAccessToURL={rootUri}
      allowFileAccess
      allowFileAccessFromFileURLs
      allowUniversalAccessFromFileURLs
      javaScriptEnabled
      setSupportMultipleWindows={false}
      onMessage={e => {
        try {
          onMsg(JSON.parse(e.nativeEvent.data));
        } catch {}
      }}
      onContentProcessDidTerminate={crashed}
      onRenderProcessGone={crashed}
      bounces={false}
      overScrollMode="never"
      scrollEnabled={false}
      contentInsetAdjustmentBehavior="never"
      automaticallyAdjustContentInsets={false}
      textZoom={100}
      dataDetectorTypes="none"
      showsVerticalScrollIndicator={false}
    />
  );
});

import { requireNativeModule } from 'expo';

export type Voice = { id: string; lang: string; name?: string; quality: number; network: boolean; missing: boolean };
export type Say = { id: string; text: string; lang: string; voice?: string; rate: number };
export type TtsEvent = { type: 'start' | 'done' | 'range' | 'error' | 'interrupted'; id: string; start: number; end: number };
type Native = {
  voices(): Promise<Voice[]>;
  speak(items: Say[], flush: boolean): Promise<void>;
  stop(): Promise<void>;
  voiceSettings(): Promise<void>;
  hasModel(lang: string): Promise<boolean>;
  translate(texts: string[], from: string, to: string): Promise<string[]>;
  scan(limit: number): Promise<string[]>;
  crc32(uri: string): Promise<number>;
  addListener(name: 'onTts', f: (e: TtsEvent) => void): { remove(): void };
};
export const native = requireNativeModule<Native>('ReaderNative');

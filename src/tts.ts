import { Capacitor, registerPlugin } from '@capacitor/core';

interface NativeTtsPlugin {
  speak(options: { text: string; rate?: number }): Promise<{ ok: boolean; id?: string; reason?: string }>;
  stop(): Promise<{ ok: boolean }>;
  addListener(
    eventName: 'ttsDone',
    listenerFunc: (data: { id?: string; error?: boolean }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

const NativeTts = registerPlugin<NativeTtsPlugin>('NativeTts');

export interface SpeakResult {
  ok: boolean;
  message?: string;
}

/** Normalize Japanese flashcard/quiz text for natural offline TTS pronunciation. */
export function prepareJapaneseSpeechText(raw: string): string {
  return raw
    .replace(/\[[^\]]+\]/g, '') // strip ruby [furigana] if present
    .replace(/[【】「」『』]/g, '')
    .replace(/\s*[≈＝=]\s*/g, '、')
    .replace(/[〜~]/g, '')
    .replace(/[（(]\s*[）)]|_{2,}|＿{2,}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

let activeKey: string | null = null;
let activeNativeUtteranceId: string | null = null;
let nativeListenerAttached = false;
let speakSeq = 0;
const listeners = new Set<(key: string | null) => void>();

function setActiveKey(next: string | null) {
  activeKey = next;
  for (const fn of listeners) fn(next);
}

export function subscribeTtsState(fn: (speakingKey: string | null) => void): () => void {
  listeners.add(fn);
  fn(activeKey);
  return () => {
    listeners.delete(fn);
  };
}

export async function stopJapaneseSpeech(): Promise<void> {
  speakSeq += 1;
  activeNativeUtteranceId = null;
  setActiveKey(null);
  if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('NativeTts')) {
    try {
      await NativeTts.stop();
    } catch {
      // ignore
    }
    return;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

function pickJapaneseVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const jaVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('ja'));
  if (jaVoices.length === 0) return null;
  return jaVoices.find((v) => v.localService) ?? jaVoices[0];
}

/**
 * Speak Japanese text 100% offline using Android TextToSpeech (native APK)
 * or Web Speech API (PC browser). Tapping the same key toggles playback off.
 */
export async function speakJapanese(params: {
  key: string;
  text: string;
  rate?: number;
}): Promise<SpeakResult> {
  if (activeKey === params.key) {
    await stopJapaneseSpeech();
    return { ok: true };
  }

  const clean = prepareJapaneseSpeechText(params.text);
  if (!clean) return { ok: false, message: 'Không có nội dung tiếng Nhật để đọc.' };
  const rate = params.rate ?? 0.95;
  const mySeq = ++speakSeq;

  if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('NativeTts')) {
    if (!nativeListenerAttached) {
      nativeListenerAttached = true;
      NativeTts.addListener('ttsDone', (ev) => {
        if (!ev.id || ev.id === activeNativeUtteranceId) {
          activeNativeUtteranceId = null;
          setActiveKey(null);
        }
      }).catch(() => {});
    }

    setActiveKey(params.key);
    try {
      const res = await NativeTts.speak({ text: clean, rate });
      if (res.reason === 'superseded' || res.reason === 'stopped' || mySeq !== speakSeq) {
        return { ok: true };
      }
      if (res.ok) {
        activeNativeUtteranceId = res.id ?? null;
        return { ok: true };
      }
      setActiveKey(null);
      if (res.reason === 'missing_ja_voice') {
        return {
          ok: false,
          message:
            'Máy Android này chưa tải giọng tiếng Nhật. Mở Cài đặt → Chuyển văn bản sang giọng nói (Google Speech Services) để tải gói tiếng Nhật offline.',
        };
      }
      if (res.reason === 'no_engine') {
        return {
          ok: false,
          message:
            'Thiết bị Android này chưa cài bộ đọc giọng nói (TTS). Trên điện thoại thật có Google Speech Services sẽ tự đọc tiếng Nhật offline.',
        };
      }
      return { ok: false, message: 'Không phát được giọng đọc tiếng Nhật trên thiết bị này.' };
    } catch {
      if (mySeq !== speakSeq) return { ok: true };
      setActiveKey(null);
      return { ok: false, message: 'Không gọi được bộ đọc giọng nói Android.' };
    }
  }

  // PC / Browser Web Speech API
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return { ok: false, message: 'Trình duyệt này không hỗ trợ phát âm offline.' };
  }

  const synth = window.speechSynthesis;
  if (synth.speaking || synth.pending) synth.cancel();

  const utter = new SpeechSynthesisUtterance(clean);
  utter.lang = 'ja-JP';
  utter.rate = rate;
  const voice = pickJapaneseVoice(synth.getVoices());
  if (voice) utter.voice = voice;

  setActiveKey(params.key);
  utter.onend = () => {
    if (mySeq === speakSeq && activeKey === params.key) setActiveKey(null);
  };
  utter.onerror = () => {
    if (mySeq === speakSeq && activeKey === params.key) setActiveKey(null);
  };
  synth.speak(utter);
  return { ok: true };
}

import { Capacitor, registerPlugin } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import type { ThemeMode } from './theme';

interface SystemThemeNativePlugin {
  setTheme(options: { dark: boolean }): Promise<void>;
}

const SystemTheme = registerPlugin<SystemThemeNativePlugin>('SystemTheme');
const IS_NATIVE = Capacitor.isNativePlatform();

/** Keep native Android StatusBar & NavigationBar locked 1:1 with Light/Dark theme (Android 10-15). */
export function syncNativeStatusBar(mode: ThemeMode): void {
  if (!IS_NATIVE) return;
  const dark = mode === 'dark';
  if (Capacitor.isPluginAvailable('SystemTheme')) {
    void SystemTheme.setTheme({ dark }).catch(() => {});
    return;
  }
  const color = dark ? '#0f172a' : '#f9fafb';
  const style = dark ? Style.Dark : Style.Light;
  void StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
  void StatusBar.setBackgroundColor({ color }).catch(() => {});
  void StatusBar.setStyle({ style }).catch(() => {});
}

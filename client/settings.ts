export interface SettingsData { sens: number; accel: boolean; fov: number; quality: string; master: number; sfx: number; music: number; shake: number; bob: number; invert: boolean; numbers: boolean; holdSneak: boolean; seenHelp: boolean }
const DEF: SettingsData = { sens: 1.6, accel: false, fov: 84, quality: 'auto', master: 0.8, sfx: 1, music: 0.55, shake: 1, bob: 1, invert: false, numbers: true, holdSneak: true, seenHelp: false };
export class Settings {
  v: SettingsData; onChange: (k: keyof SettingsData) => void = () => {};
  constructor() { let o = {}; try { o = JSON.parse(localStorage.getItem('knell.settings') ?? '{}') as object; } catch { /* a broken record means defaults */ } this.v = { ...DEF, ...o }; }
  put<K extends keyof SettingsData>(k: K, v: SettingsData[K]) { this.v[k] = v; try { localStorage.setItem('knell.settings', JSON.stringify(this.v)); } catch { /* private mode */ } this.onChange(k); }
}

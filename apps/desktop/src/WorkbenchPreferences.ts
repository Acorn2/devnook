import { useState } from 'react';
import type { Appearance } from './Appearance';
import { activeAtmosphere, readAtmosphere, readPinGroups, type Atmosphere } from './WorkbenchModel';

export function usePreference<T>(key: string, decode: (raw: unknown) => T, legacyKey?: string) {
  const [stored, setStored] = useState(() => {
    try {
      const raw = localStorage.getItem(key) ?? (legacyKey && localStorage.getItem(legacyKey));
      return { value: decode(JSON.parse(raw ?? 'null')), failed: false };
    } catch {
      return { value: decode(null), failed: true };
    }
  });
  function change(value: T) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      setStored({ value, failed: false });
    } catch {
      setStored({ value, failed: true });
    }
  }
  return { ...stored, change };
}
export function useAtmosphere(appearance: Appearance) {
  const saved = usePreference('devnook.atmosphere.v2', readAtmosphere, 'devnook.atmosphere');
  const value = activeAtmosphere(saved.value, appearance);
  return {
    value,
    failed: saved.failed,
    toggle: () => saved.change({ ...saved.value, enabled: !saved.value.enabled }),
    change: ({ scene, lightning, ...levels }: Atmosphere) => {
      if (scene === 'rain') saved.change({ ...saved.value, rain: { ...levels, lightning } });
      if (scene === 'snow') saved.change({ ...saved.value, snow: levels });
    },
  };
}
export const useShortcutGroups = () =>
  usePreference('devnook.shortcutGroups.v1', readPinGroups, 'devnook.shortcuts');
export type ShortcutGroups = ReturnType<typeof useShortcutGroups>;

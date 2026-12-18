import AsyncStorage from '@react-native-async-storage/async-storage';
import { createDefaultSettings } from '../domain/defaults';
import { createSampleData } from '../domain/sampleData';
import { AppSettings, DayOverride, PunchRecord } from '../domain/types';

const KEYS = {
  PUNCHES: '@eponto/punches_v1',
  OVERRIDES: '@eponto/overrides_v1',
  SETTINGS: '@eponto/settings_v1',
  INITIALIZED: '@eponto/initialized_v1',
};

export interface PersistedState {
  punches: PunchRecord[];
  overrides: Record<string, DayOverride>;
  settings: AppSettings;
  isSampleSeeded: boolean;
}

export async function loadPersistedState(): Promise<PersistedState> {
  const defaults = createDefaultSettings();
  try {
    const [initialized, punchesRaw, overridesRaw, settingsRaw] =
      await Promise.all([
        AsyncStorage.getItem(KEYS.INITIALIZED),
        AsyncStorage.getItem(KEYS.PUNCHES),
        AsyncStorage.getItem(KEYS.OVERRIDES),
        AsyncStorage.getItem(KEYS.SETTINGS),
      ]);

    if (!initialized) {
      // First run: seed sample anchored on today's real [ePonto] 08:30 collector 110
      const sample = createSampleData();
      await Promise.all([
        AsyncStorage.setItem(KEYS.INITIALIZED, '1'),
        AsyncStorage.setItem(KEYS.PUNCHES, JSON.stringify(sample.punches)),
        AsyncStorage.setItem(KEYS.OVERRIDES, JSON.stringify(sample.overrides)),
        AsyncStorage.setItem(KEYS.SETTINGS, JSON.stringify(defaults)),
      ]);
      return {
        punches: sample.punches,
        overrides: sample.overrides,
        settings: defaults,
        isSampleSeeded: true,
      };
    }

    const punches: PunchRecord[] = punchesRaw ? JSON.parse(punchesRaw) : [];
    const overrides: Record<string, DayOverride> = overridesRaw
      ? JSON.parse(overridesRaw)
      : {};
    const savedSettings: Partial<AppSettings> = settingsRaw
      ? JSON.parse(settingsRaw)
      : {};

    const settings: AppSettings = {
      ...defaults,
      ...savedSettings,
      scheduledAbsences: Array.isArray(savedSettings.scheduledAbsences)
        ? savedSettings.scheduledAbsences
        : [],
      proSaude: {
        ...defaults.proSaude,
        ...(savedSettings.proSaude ?? {}),
        dependents: Array.isArray(savedSettings.proSaude?.dependents)
          ? savedSettings.proSaude.dependents
          : [],
        tableHistory:
          Array.isArray(savedSettings.proSaude?.tableHistory) &&
          savedSettings.proSaude.tableHistory.length > 0
            ? savedSettings.proSaude.tableHistory
            : defaults.proSaude.tableHistory,
      },
      workWindow: {
        ...defaults.workWindow,
        ...(savedSettings.workWindow ?? {}),
      },
      notifications: {
        ...defaults.notifications,
        ...(savedSettings.notifications ?? {}),
      },
      gmail: {
        ...defaults.gmail,
        ...(savedSettings.gmail ?? {}),
      },
    };

    const isSampleSeeded = punches.some((p) => p.id.startsWith('sample_'));
    return { punches, overrides, settings, isSampleSeeded };
  } catch {
    return {
      punches: [],
      overrides: {},
      settings: defaults,
      isSampleSeeded: false,
    };
  }
}

export async function savePunches(punches: PunchRecord[]): Promise<void> {
  await AsyncStorage.setItem(KEYS.PUNCHES, JSON.stringify(punches));
}

export async function saveOverrides(
  overrides: Record<string, DayOverride>,
): Promise<void> {
  await AsyncStorage.setItem(KEYS.OVERRIDES, JSON.stringify(overrides));
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await AsyncStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
}

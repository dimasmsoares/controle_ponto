import * as Haptics from 'expo-haptics';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, AppStateStatus, Platform } from 'react-native';
import {
  createDefaultSettings,
  formatClock,
  parseClockToMinutes,
  toDateKey,
  toMonthKey,
} from '../domain/defaults';
import { mergePunches, parsePunchesFromText } from '../domain/emailParser';
import {
  calculateLivePredictions,
  consolidateDay,
  consolidateMonth,
} from '../domain/epontoEngine';
import { createSampleData } from '../domain/sampleData';
import {
  AppSettings,
  DayConsolidation,
  DayOverride,
  LivePredictions,
  MonthConsolidation,
  PunchRecord,
} from '../domain/types';
import { GmailSyncResult, syncEpontoFromGmail } from '../services/gmailSync';
import {
  configureNotifications,
  rescheduleDailyNotifications,
} from '../services/notifications';
import {
  loadPersistedState,
  saveOverrides,
  savePunches,
  saveSettings,
} from '../services/storage';

interface AppContextValue {
  ready: boolean;
  now: Date;
  todayKey: string;
  nowMinutes: number;
  punches: PunchRecord[];
  overrides: Record<string, DayOverride>;
  settings: AppSettings;
  isSampleSeeded: boolean;
  syncing: boolean;
  scheduledNotificationCount: number;
  selectedMonthKey: string;
  setSelectedMonthKey: (monthKey: string) => void;
  todayConsolidation: DayConsolidation;
  currentMonthConsolidation: MonthConsolidation;
  selectedMonthConsolidation: MonthConsolidation;
  livePredictions: LivePredictions;
  syncNow: () => Promise<GmailSyncResult>;
  addManualPunch: (
    date: string,
    time: string,
    collector?: string,
    note?: string,
  ) => boolean;
  deletePunch: (id: string) => void;
  importFromEmailText: (text: string) => { found: number; added: number };
  upsertDayOverride: (override: DayOverride) => void;
  updateSettings: (updater: (prev: AppSettings) => AppSettings) => void;
  loadSampleDataset: () => void;
  clearAllPunches: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [punches, setPunches] = useState<PunchRecord[]>([]);
  const [overrides, setOverrides] = useState<Record<string, DayOverride>>({});
  const [settings, setSettings] = useState<AppSettings>(() =>
    createDefaultSettings(),
  );
  const [syncing, setSyncing] = useState(false);
  const [scheduledNotificationCount, setScheduledNotificationCount] =
    useState(0);
  const [selectedMonthKey, setSelectedMonthKey] = useState(() =>
    toMonthKey(new Date()),
  );

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const punchesRef = useRef(punches);
  punchesRef.current = punches;

  useEffect(() => {
    configureNotifications();
    loadPersistedState().then((loaded) => {
      setPunches(loaded.punches);
      setOverrides(loaded.overrides);
      setSettings(loaded.settings);
      setReady(true);
    });
  }, []);

  // Tick every 15 seconds so live worked time & break timer stay accurate
  useEffect(() => {
    const id = setInterval(() => {
      setNow(new Date());
    }, 15000);
    return () => clearInterval(id);
  }, []);

  const todayKey = useMemo(() => toDateKey(now), [now]);
  const currentMonthKey = useMemo(() => toMonthKey(now), [now]);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const todayPunches = useMemo(
    () => punches.filter((p) => p.date === todayKey),
    [punches, todayKey],
  );

  const todayConsolidation = useMemo(
    () =>
      consolidateDay(todayKey, todayPunches, overrides[todayKey], settings, {
        isToday: true,
        nowMinutes,
      }),
    [todayKey, todayPunches, overrides, settings, nowMinutes],
  );

  const currentMonthConsolidation = useMemo(
    () =>
      consolidateMonth(
        currentMonthKey,
        punches,
        overrides,
        settings,
        todayKey,
        nowMinutes,
      ),
    [currentMonthKey, punches, overrides, settings, todayKey, nowMinutes],
  );

  const selectedMonthConsolidation = useMemo(
    () =>
      selectedMonthKey === currentMonthKey
        ? currentMonthConsolidation
        : consolidateMonth(
            selectedMonthKey,
            punches,
            overrides,
            settings,
            todayKey,
            nowMinutes,
          ),
    [
      selectedMonthKey,
      currentMonthKey,
      currentMonthConsolidation,
      punches,
      overrides,
      settings,
      todayKey,
      nowMinutes,
    ],
  );

  const monthBeforeTodayBalanceWithSobreaviso = useMemo(() => {
    const jo = currentMonthConsolidation.joBalanceUpToYesterdayMinutes;
    if (settings.sobreavisoEnabled && settings.sobreavisoAlwaysCredited !== false) {
      return jo;
    }
    const sob =
      currentMonthConsolidation.sobreavisoAvailableUpToYesterdayMinutes;
    return jo < 0 ? Math.min(0, jo + sob) : jo;
  }, [
    currentMonthConsolidation,
    settings.sobreavisoEnabled,
    settings.sobreavisoAlwaysCredited,
  ]);

  const livePredictions = useMemo(
    () =>
      calculateLivePredictions(
        todayKey,
        todayPunches,
        overrides[todayKey],
        monthBeforeTodayBalanceWithSobreaviso,
        settings,
        nowMinutes,
      ),
    [
      todayKey,
      todayPunches,
      overrides,
      monthBeforeTodayBalanceWithSobreaviso,
      settings,
      nowMinutes,
    ],
  );

  // Reschedule local notifications when today's punches or notification prefs change
  const todayPunchSignature = useMemo(
    () => todayPunches.map((p) => `${p.id}:${p.minutes}`).join('|'),
    [todayPunches],
  );

  useEffect(() => {
    if (!ready) return;
    rescheduleDailyNotifications(livePredictions, settings).then((count) => {
      setScheduledNotificationCount(count);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, todayPunchSignature, settings.notifications, settings.workWindow, settings.regime]);

  const updateSettings = useCallback(
    (updater: (prev: AppSettings) => AppSettings) => {
      setSettings((prev) => {
        const next = updater(prev);
        saveSettings(next).catch(() => {});
        return next;
      });
    },
    [],
  );

  const syncNow = useCallback(async (): Promise<GmailSyncResult> => {
    setSyncing(true);
    try {
      const result = await syncEpontoFromGmail(settingsRef.current.gmail);
      if (result.ok) {
        // Remove sample punches automatically once real email punches arrive
        const basePunches =
          result.punches.length > 0
            ? punchesRef.current.filter((p) => !p.id.startsWith('sample_'))
            : punchesRef.current;

        const { merged, addedCount } = mergePunches(basePunches, result.punches);
        setPunches(merged);
        await savePunches(merged);

        const message =
          addedCount > 0
            ? `${addedCount} nova(s) marcação(ões) importada(s) do Gmail!`
            : result.rawEmailCount > 0
              ? `Sincronizado (${result.rawEmailCount} e-mails verificados, tudo em dia).`
              : 'Conectado ao Gmail, mas nenhum e-mail "[ePonto] Marcação" encontrado no período.';

        updateSettings((prev) => ({
          ...prev,
          gmail: {
            ...prev.gmail,
            lastSyncAt: new Date().toISOString(),
            lastSyncStatus: 'ok',
            lastSyncMessage: message,
          },
        }));

        if (Platform.OS !== 'web') {
          Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Success,
          ).catch(() => {});
        }
        return { ...result, message };
      }

      updateSettings((prev) => ({
        ...prev,
        gmail: {
          ...prev.gmail,
          lastSyncAt: new Date().toISOString(),
          lastSyncStatus: 'error',
          lastSyncMessage: result.message,
        },
      }));
      return result;
    } finally {
      setSyncing(false);
    }
  }, [updateSettings]);

  // Auto-sync when returning to foreground if Gmail is configured
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') {
        setNow(new Date());
        const g = settingsRef.current.gmail;
        const hasCreds =
          (g.mode === 'apps_script' && Boolean(g.appsScriptUrl.trim())) ||
          (g.mode === 'gmail_api' && Boolean(g.gmailAccessToken.trim()));
        if (g.autoSyncOnForeground && hasCreds) {
          syncNow().catch(() => {});
        }
      }
    });
    return () => sub.remove();
  }, [syncNow]);

  const addManualPunch = useCallback(
    (date: string, time: string, collector?: string, note?: string): boolean => {
      const mins = parseClockToMinutes(time);
      if (mins === null) return false;
      const formattedTime = formatClock(mins);
      const newPunch: PunchRecord = {
        id: `manual_${date}_${formattedTime.replace(':', '')}_${Date.now()}`,
        date,
        time: formattedTime,
        minutes: mins,
        collector: collector?.trim() || undefined,
        source: 'manual',
        note: note?.trim() || undefined,
      };
      setPunches((prev) => {
        const next = [...prev, newPunch].sort((a, b) =>
          a.date !== b.date
            ? a.date.localeCompare(b.date)
            : a.minutes - b.minutes,
        );
        savePunches(next).catch(() => {});
        return next;
      });
      if (Platform.OS !== 'web') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      }
      return true;
    },
    [],
  );

  const deletePunch = useCallback((id: string) => {
    setPunches((prev) => {
      const next = prev.filter((p) => p.id !== id);
      savePunches(next).catch(() => {});
      return next;
    });
  }, []);

  const importFromEmailText = useCallback((text: string) => {
    const parsed = parsePunchesFromText(text);
    if (parsed.length === 0) return { found: 0, added: 0 };

    let added = 0;
    setPunches((prev) => {
      const { merged, addedCount } = mergePunches(prev, parsed);
      added = addedCount;
      savePunches(merged).catch(() => {});
      return merged;
    });
    return { found: parsed.length, added };
  }, []);

  const upsertDayOverride = useCallback((override: DayOverride) => {
    setOverrides((prev) => {
      const next = { ...prev, [override.date]: override };
      saveOverrides(next).catch(() => {});
      return next;
    });
  }, []);

  const loadSampleDataset = useCallback(() => {
    const sample = createSampleData(new Date());
    setPunches(sample.punches);
    setOverrides(sample.overrides);
    savePunches(sample.punches).catch(() => {});
    saveOverrides(sample.overrides).catch(() => {});
  }, []);

  const clearAllPunches = useCallback(() => {
    setPunches([]);
    setOverrides({});
    savePunches([]).catch(() => {});
    saveOverrides({}).catch(() => {});
  }, []);

  const isSampleSeeded = useMemo(
    () => punches.some((p) => p.id.startsWith('sample_')),
    [punches],
  );

  const value: AppContextValue = {
    ready,
    now,
    todayKey,
    nowMinutes,
    punches,
    overrides,
    settings,
    isSampleSeeded,
    syncing,
    scheduledNotificationCount,
    selectedMonthKey,
    setSelectedMonthKey,
    todayConsolidation,
    currentMonthConsolidation,
    selectedMonthConsolidation,
    livePredictions,
    syncNow,
    addManualPunch,
    deletePunch,
    importFromEmailText,
    upsertDayOverride,
    updateSettings,
    loadSampleDataset,
    clearAllPunches,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

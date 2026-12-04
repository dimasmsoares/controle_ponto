import * as IntentLauncher from 'expo-intent-launcher';
import * as Notifications from 'expo-notifications';
import { Linking, Platform } from 'react-native';
import { formatClock, formatDuration } from '../domain/defaults';
import { AlarmStyle, AppSettings, LivePredictions } from '../domain/types';

export const ALARM_CATEGORY_ID = 'eponto-alarm-actions';
export const ACTION_DISMISS = 'dismiss';
export const ACTION_SNOOZE_5M = 'snooze_5m';

const CHANNELS: Record<AlarmStyle, string> = {
  alarm_loud: 'eponto-alarm-loud-v2',
  vibrate_strong: 'eponto-alarm-vibrate-v2',
  gentle: 'eponto-alarm-gentle-v2',
};

const STRONG_VIBRATION = [0, 700, 250, 700, 250, 700, 250, 900];
const GENTLE_VIBRATION = [0, 250, 200, 250];

let handlerConfigured = false;
let channelsReady = false;

export function configureNotifications(): void {
  if (handlerConfigured || Platform.OS === 'web') return;
  handlerConfigured = true;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

async function setupChannelsAndCategories(): Promise<void> {
  if (channelsReady || Platform.OS === 'web') return;
  channelsReady = true;

  // Interactive actions (appear on Android shade AND on Samsung Galaxy Watch / Wear OS!)
  try {
    await Notifications.setNotificationCategoryAsync(ALARM_CATEGORY_ID, [
      {
        identifier: ACTION_DISMISS,
        buttonTitle: 'OK, entendi',
        options: { opensAppToForeground: false },
      },
      {
        identifier: ACTION_SNOOZE_5M,
        buttonTitle: 'Adiar 5 min',
        options: { opensAppToForeground: false },
      },
    ]);
  } catch {
    // Ignore if category registration is unsupported
  }

  if (Platform.OS !== 'android') return;

  // 1. Loud Alarm Channel: dedicated alarm.wav on ALARM audio stream + strong vibration
  await Notifications.setNotificationChannelAsync(CHANNELS.alarm_loud, {
    name: 'Alarme e-Ponto (Som + Vibração Forte)',
    description:
      'Alarme chamativo de alta prioridade com toque de alarme e vibração longa (espelha no Galaxy Watch).',
    importance: Notifications.AndroidImportance.MAX,
    sound: 'alarm.wav',
    audioAttributes: {
      usage: Notifications.AndroidAudioUsage.ALARM,
      contentType: Notifications.AndroidAudioContentType.SONIFICATION,
    },
    enableVibrate: true,
    vibrationPattern: STRONG_VIBRATION,
    enableLights: true,
    lightColor: '#0F766E',
    bypassDnd: true,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });

  // 2. Strong Vibrate-Only Channel (ideal for quiet office + Galaxy Watch buzz!)
  await Notifications.setNotificationChannelAsync(CHANNELS.vibrate_strong, {
    name: 'Alarme e-Ponto (Somente Vibração Forte)',
    description:
      'Vibração intensa e prolongada sem som alto (espelha no Galaxy Watch).',
    importance: Notifications.AndroidImportance.MAX,
    sound: null,
    enableVibrate: true,
    vibrationPattern: STRONG_VIBRATION,
    enableLights: true,
    lightColor: '#0F766E',
    bypassDnd: true,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });

  // 3. Gentle Standard Channel
  await Notifications.setNotificationChannelAsync(CHANNELS.gentle, {
    name: 'Alertas e-Ponto (Suave)',
    importance: Notifications.AndroidImportance.HIGH,
    sound: 'default',
    enableVibrate: true,
    vibrationPattern: GENTLE_VIBRATION,
    lightColor: '#0F766E',
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
}

export async function ensureNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    configureNotifications();
    await setupChannelsAndCategories();

    const existing = await Notifications.getPermissionsAsync();
    if (existing.status === 'granted') return true;

    const requested = await Notifications.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowSound: true,
        allowBadge: true,
      },
    });
    return requested.status === 'granted';
  } catch {
    return false;
  }
}

function getChannelAndSound(style: AlarmStyle): {
  channelId: string;
  sound: string | boolean;
  vibrate: number[];
} {
  if (style === 'vibrate_strong') {
    return {
      channelId: CHANNELS.vibrate_strong,
      sound: false,
      vibrate: STRONG_VIBRATION,
    };
  }
  if (style === 'gentle') {
    return {
      channelId: CHANNELS.gentle,
      sound: 'default',
      vibrate: GENTLE_VIBRATION,
    };
  }
  return {
    channelId: CHANNELS.alarm_loud,
    sound: 'alarm.wav',
    vibrate: STRONG_VIBRATION,
  };
}

/**
 * Schedules a single alarm event — and if `insistentRepeat` is enabled, also
 * schedules 2 reinforcement pulses (+20s and +40s) sharing the same `groupKey`.
 */
async function scheduleAlarmBurst(
  triggerAtDate: Date,
  groupKey: string,
  title: string,
  body: string,
  settings: AppSettings,
): Promise<boolean> {
  const nowMs = Date.now();
  const deltaMs = triggerAtDate.getTime() - nowMs;
  if (deltaMs <= 500 || deltaMs > 16 * 60 * 60 * 1000) return false;

  const style: AlarmStyle = settings.notifications.alarmStyle ?? 'alarm_loud';
  const insistent = settings.notifications.insistentRepeat !== false;
  const { channelId, sound, vibrate } = getChannelAndSound(style);

  const offsetsSec = insistent ? [0, 20, 40] : [0];

  for (let i = 0; i < offsetsSec.length; i += 1) {
    const fireDate = new Date(triggerAtDate.getTime() + offsetsSec[i] * 1000);
    const burstTitle = i === 0 ? `⏰ ${title}` : `🔔 ${title} (${i + 1}/3)`;

    await Notifications.scheduleNotificationAsync({
      content: {
        title: burstTitle,
        body,
        sound,
        vibrate,
        priority: Notifications.AndroidNotificationPriority.MAX,
        categoryIdentifier: ALARM_CATEGORY_ID,
        interruptionLevel: 'timeSensitive',
        data: {
          isAlarm: true,
          groupKey,
          baseTitle: title,
          baseBody: body,
          burstIndex: i,
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: fireDate,
        channelId: Platform.OS === 'android' ? channelId : undefined,
      },
    });
  }

  return true;
}

async function scheduleAtClockToday(
  targetMinutes: number,
  nowMinutes: number,
  groupKey: string,
  title: string,
  body: string,
  settings: AppSettings,
): Promise<boolean> {
  const deltaMinutes = targetMinutes - nowMinutes;
  if (deltaMinutes <= 0 || deltaMinutes > 16 * 60) return false;
  const triggerDate = new Date(Date.now() + deltaMinutes * 60 * 1000);
  return scheduleAlarmBurst(triggerDate, groupKey, title, body, settings);
}

/**
 * Cancels any pending reinforcement repeats belonging to `groupKey`
 * (called immediately when the user taps "OK, entendi" or "Adiar 5 min"
 * on the phone OR on the Samsung Galaxy Watch).
 */
export async function cancelAlarmGroup(groupKey: string): Promise<void> {
  if (Platform.OS === 'web' || !groupKey) return;
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const req of scheduled) {
      const data = req.content.data as Record<string, unknown> | undefined;
      if (data?.groupKey === groupKey) {
        await Notifications.cancelScheduledNotificationAsync(req.identifier);
      }
    }
  } catch {
    // Best-effort cleanup
  }
}

/**
 * Snoozes an alarm for 5 minutes (callable from phone modal or Galaxy Watch button!).
 */
export async function scheduleSnooze5m(
  title: string,
  body: string,
  settings: AppSettings,
): Promise<void> {
  if (Platform.OS === 'web') return;
  const granted = await ensureNotificationPermissions();
  if (!granted) return;

  const fireAt = new Date(Date.now() + 5 * 60 * 1000);
  await scheduleAlarmBurst(
    fireAt,
    `snooze_${Date.now()}`,
    `${title} (Adiado 5m)`,
    body,
    settings,
  );
}

/**
 * Cancels previously scheduled daily alarms and schedules fresh ones
 * based on today's live predictions.
 */
export async function rescheduleDailyNotifications(
  predictions: LivePredictions,
  settings: AppSettings,
): Promise<number> {
  if (Platform.OS === 'web') return 0;
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (!settings.notifications.enabled) return 0;

    const granted = await ensureNotificationPermissions();
    if (!granted) return 0;

    let scheduledEventCount = 0;
    const now = predictions.nowMinutes;

    // 1. 30-min meal break completed
    if (
      settings.notifications.breakComplete30m &&
      predictions.state === 'on_break' &&
      predictions.breakReadyAtMinutes !== undefined &&
      !predictions.hasValidMealBreak
    ) {
      const ok = await scheduleAtClockToday(
        predictions.breakReadyAtMinutes,
        now,
        'break_30m',
        'Intervalo de 30 min concluído!',
        `Você completou ${settings.breakMinMinutes} min válidos (após ${formatClock(settings.breakEarliestMinutes)}). Já pode bater o retorno no coletor.`,
        settings,
      );
      if (ok) scheduledEventCount += 1;
    }

    // 2. Warning before hitting 7h10 without a break
    if (
      settings.notifications.before7h10Warning &&
      predictions.state === 'working' &&
      !predictions.hasValidMealBreak &&
      predictions.limit7h10AtMinutes !== undefined
    ) {
      const warnAt =
        predictions.limit7h10AtMinutes -
        Math.max(5, settings.notifications.before7h10Minutes);
      const ok = await scheduleAtClockToday(
        warnAt,
        now,
        'limit_7h10',
        'ALERTA: Limite de 7h10 sem intervalo!',
        `Às ${formatClock(predictions.limit7h10AtMinutes)} você atinge 7h10 corridas. Saia até lá ou faça pausa ≥30 min para evitar bloqueio (-08h00).`,
        settings,
      );
      if (ok) scheduledEventCount += 1;
    }

    // 3. 7h00 sobreaviso / in-person target
    if (
      settings.notifications.target7h00 &&
      settings.sobreavisoEnabled &&
      predictions.state === 'working' &&
      predictions.exitFor7h00AtMinutes !== undefined
    ) {
      const sobreavisoTarget =
        settings.dailyExpectedMinutes - settings.sobreavisoDailyMinutes;
      const ok = await scheduleAtClockToday(
        predictions.exitFor7h00AtMinutes,
        now,
        'target_7h00',
        `Hora de sair! Meta de ${formatDuration(sobreavisoTarget)} atingida`,
        `Você completou ${formatDuration(sobreavisoTarget)} presenciais (+${formatDuration(settings.sobreavisoDailyMinutes)} sobreaviso = saldo zerado).`,
        settings,
      );
      if (ok) scheduledEventCount += 1;
    }

    // 4. Full daily expected hours (e.g. 8h00)
    if (
      settings.notifications.targetFullDay &&
      predictions.state === 'working' &&
      predictions.exitForFullDayAtMinutes !== undefined &&
      !predictions.exitForFullDayAssumesFutureBreak
    ) {
      const ok = await scheduleAtClockToday(
        predictions.exitForFullDayAtMinutes,
        now,
        'target_full',
        `Jornada de ${formatDuration(settings.dailyExpectedMinutes)} completa!`,
        `Você completou ${formatDuration(settings.dailyExpectedMinutes)} presenciais hoje (${formatClock(predictions.exitForFullDayAtMinutes)}).`,
        settings,
      );
      if (ok) scheduledEventCount += 1;
    }

    // 5. End of work window warning (15 min before)
    if (
      settings.notifications.beforeWindowEnd &&
      predictions.state === 'working'
    ) {
      const warnWindow = settings.workWindow.endMinutes - 15;
      const ok = await scheduleAtClockToday(
        warnWindow,
        now,
        'window_end',
        'Fim da janela autorizada em 15 min',
        `Sua janela termina às ${formatClock(settings.workWindow.endMinutes)}. Horas após esse horário exigem autorização da chefia.`,
        settings,
      );
      if (ok) scheduledEventCount += 1;
    }

    return scheduledEventCount;
  } catch {
    return 0;
  }
}

/**
 * Fires a real loud test alarm in 3 seconds so the user can test
 * phone ringing/vibration AND Samsung Galaxy Watch mirroring immediately!
 */
export async function sendTestNotification(
  settings: AppSettings,
): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const granted = await ensureNotificationPermissions();
  if (!granted) return false;

  const fireAt = new Date(Date.now() + 3000);
  await scheduleAlarmBurst(
    fireAt,
    `test_alarm_${Date.now()}`,
    'Teste de Alarme Meu e-Ponto',
    'Alarme de alta prioridade ativo no celular e no Galaxy Watch! Toque em "OK, entendi" ou "Adiar 5 min".',
    settings,
  );
  return true;
}

/**
 * Opens Android's native Clock app (Samsung Clock on Galaxy phones!) pre-filled
 * with the exact hour, minute, and label. Samsung Clock alarms natively ring
 * full-screen on BOTH the Galaxy A56 and the paired Samsung Galaxy Watch!
 */
export async function createNativeClockAlarm(
  minutesFromMidnight: number,
  label: string,
): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    const clamped = ((Math.round(minutesFromMidnight) % 1440) + 1440) % 1440;
    const hour = Math.floor(clamped / 60);
    const minutes = clamped % 60;

    await IntentLauncher.startActivityAsync('android.intent.action.SET_ALARM', {
      extra: {
        'android.intent.extra.alarm.HOUR': hour,
        'android.intent.extra.alarm.MINUTES': minutes,
        'android.intent.extra.alarm.MESSAGE': label,
        'android.intent.extra.alarm.VIBRATE': true,
        'android.intent.extra.alarm.SKIP_UI': false,
      },
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Opens Samsung Galaxy Wearable app (or falls back to Android app notification settings)
 * so the user can enable "Meu e-Ponto" mirroring on their Galaxy Watch in 1 tap.
 */
export async function openGalaxyWearableSettings(): Promise<'wearable' | 'settings'> {
  if (Platform.OS === 'android') {
    try {
      await IntentLauncher.startActivityAsync('android.intent.action.MAIN', {
        packageName: 'com.samsung.android.app.watchmanager',
      });
      return 'wearable';
    } catch {
      // Fall through to app notification settings
    }
    try {
      await IntentLauncher.startActivityAsync(
        'android.settings.APP_NOTIFICATION_SETTINGS',
        {
          extra: {
            'android.provider.extra.APP_PACKAGE': 'br.leg.camara.meueponto',
          },
        },
      );
      return 'settings';
    } catch {
      // Fallback
    }
  }
  await Linking.openSettings();
  return 'settings';
}

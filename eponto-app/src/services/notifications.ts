import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { formatClock, formatDuration } from '../domain/defaults';
import { AppSettings, LivePredictions } from '../domain/types';

const ANDROID_CHANNEL_ID = 'eponto-alerts';

let handlerConfigured = false;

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

export async function ensureNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    configureNotifications();
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
        name: 'Alertas do e-Ponto',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 200, 250],
        lightColor: '#0F766E',
      });
    }

    const existing = await Notifications.getPermissionsAsync();
    if (existing.status === 'granted') return true;

    const requested = await Notifications.requestPermissionsAsync();
    return requested.status === 'granted';
  } catch {
    return false;
  }
}

async function scheduleAtClockToday(
  targetMinutes: number,
  nowMinutes: number,
  title: string,
  body: string,
): Promise<boolean> {
  const deltaMinutes = targetMinutes - nowMinutes;
  if (deltaMinutes <= 0 || deltaMinutes > 16 * 60) return false;

  const triggerDate = new Date(Date.now() + deltaMinutes * 60 * 1000);
  await Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      sound: true,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: triggerDate,
      channelId: Platform.OS === 'android' ? ANDROID_CHANNEL_ID : undefined,
    },
  });
  return true;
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

    let scheduledCount = 0;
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
        'Intervalo de 30 min concluído',
        `Você completou ${settings.breakMinMinutes} min válidos (após ${formatClock(settings.breakEarliestMinutes)}). Já pode bater o retorno no coletor!`,
      );
      if (ok) scheduledCount += 1;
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
        'Atenção: limite de 7h10 sem intervalo!',
        `Às ${formatClock(predictions.limit7h10AtMinutes)} você atinge 7h10 corridas. Saia até lá ou faça pausa de ≥30 min para evitar bloqueio (-08h00).`,
      );
      if (ok) scheduledCount += 1;
    }

    // 3. 7h00 sobreaviso target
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
        `Meta de ${formatDuration(sobreavisoTarget)} (Sobreaviso) atingida`,
        `Você já cumpriu ${formatDuration(sobreavisoTarget)} hoje (1h coberta pelo sobreaviso).`,
      );
      if (ok) scheduledCount += 1;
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
        `Jornada de ${formatDuration(settings.dailyExpectedMinutes)} completa!`,
        `Você completou sua carga horária integral hoje (${formatClock(predictions.exitForFullDayAtMinutes)}).`,
      );
      if (ok) scheduledCount += 1;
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
        'Fim da janela autorizada em 15 min',
        `Sua janela de trabalho termina às ${formatClock(settings.workWindow.endMinutes)}. Horas após esse horário exigem autorização da chefia.`,
      );
      if (ok) scheduledCount += 1;
    }

    return scheduledCount;
  } catch {
    return 0;
  }
}

export async function sendTestNotification(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const granted = await ensureNotificationPermissions();
  if (!granted) return false;

  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Meu e-Ponto — Alerta ativo!',
      body: 'Notificações configuradas: avisaremos sobre 30 min de intervalo, limite 7h10 e horários de saída.',
      sound: true,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 2,
      channelId: Platform.OS === 'android' ? ANDROID_CHANNEL_ID : undefined,
    },
  });
  return true;
}

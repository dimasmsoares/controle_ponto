import { Ionicons } from '@expo/vector-icons';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  SafeAreaProvider,
  SafeAreaView,
} from 'react-native-safe-area-context';
import {
  ActiveAlarmModal,
  ActiveAlarmPayload,
} from './src/components/ActiveAlarmModal';
import { BankScreen } from './src/screens/BankScreen';
import { CalendarScreen } from './src/screens/CalendarScreen';
import { RemunerationScreen } from './src/screens/RemunerationScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { TodayScreen } from './src/screens/TodayScreen';
import {
  ACTION_DISMISS,
  ACTION_SNOOZE_5M,
  cancelAlarmGroup,
  scheduleSnooze5m,
} from './src/services/notifications';
import { AppProvider, useApp } from './src/state/AppContext';
import { COLORS } from './src/theme';

type TabKey = 'today' | 'calendar' | 'bank' | 'salary' | 'settings';

const TABS: Array<{
  key: TabKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconActive: keyof typeof Ionicons.glyphMap;
}> = [
  { key: 'today', label: 'Hoje', icon: 'time-outline', iconActive: 'time' },
  {
    key: 'calendar',
    label: 'Mês',
    icon: 'calendar-outline',
    iconActive: 'calendar',
  },
  {
    key: 'bank',
    label: 'Banco',
    icon: 'wallet-outline',
    iconActive: 'wallet',
  },
  {
    key: 'salary',
    label: 'Salário',
    icon: 'cash-outline',
    iconActive: 'cash',
  },
  {
    key: 'settings',
    label: 'Config',
    icon: 'settings-outline',
    iconActive: 'settings',
  },
];

function MainShell() {
  const { ready, settings } = useApp();
  const [activeTab, setActiveTab] = useState<TabKey>('today');
  const [activeAlarm, setActiveAlarm] = useState<ActiveAlarmPayload | null>(
    null,
  );
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    if (Platform.OS === 'web') return;

    // Fired while app is in foreground -> show full-screen pulsing alarm modal
    const recvSub = Notifications.addNotificationReceivedListener((notif) => {
      const data = notif.request.content.data as
        | Record<string, unknown>
        | undefined;
      if (data?.isAlarm) {
        setActiveAlarm({
          groupKey: String(data.groupKey ?? ''),
          title: String(data.baseTitle ?? notif.request.content.title ?? 'Alarme'),
          body: String(data.baseBody ?? notif.request.content.body ?? ''),
        });
      }
    });

    // Fired when user taps notification or Watch/Phone action buttons ("OK, entendi" / "Adiar 5 min")
    const respSub = Notifications.addNotificationResponseReceivedListener(
      async (response) => {
        const data = response.notification.request.content.data as
          | Record<string, unknown>
          | undefined;
        const groupKey = String(data?.groupKey ?? '');
        const baseTitle = String(
          data?.baseTitle ??
            response.notification.request.content.title ??
            'Alarme e-Ponto',
        );
        const baseBody = String(
          data?.baseBody ?? response.notification.request.content.body ?? '',
        );

        if (groupKey) {
          await cancelAlarmGroup(groupKey);
        }

        if (response.actionIdentifier === ACTION_DISMISS) {
          setActiveAlarm(null);
          return;
        }

        if (response.actionIdentifier === ACTION_SNOOZE_5M) {
          setActiveAlarm(null);
          await scheduleSnooze5m(baseTitle, baseBody, settingsRef.current);
          return;
        }

        // Default tap on notification body -> dismiss pending repeats & show active alarm screen
        if (data?.isAlarm) {
          setActiveAlarm({ groupKey, title: baseTitle, body: baseBody });
        }
      },
    );

    return () => {
      recvSub.remove();
      respSub.remove();
    };
  }, []);

  if (!ready) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.loadingText}>Carregando Meu e-Ponto...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar style="dark" />
      <View style={styles.content}>
        {activeTab === 'today' && (
          <TodayScreen onOpenSettings={() => setActiveTab('settings')} />
        )}
        {activeTab === 'calendar' && <CalendarScreen />}
        {activeTab === 'bank' && <BankScreen />}
        {activeTab === 'salary' && <RemunerationScreen />}
        {activeTab === 'settings' && <SettingsScreen />}
      </View>

      <View style={styles.tabBar}>
        {TABS.map((t) => {
          const active = activeTab === t.key;
          return (
            <Pressable
              key={t.key}
              style={styles.tabItem}
              onPress={() => setActiveTab(t.key)}
            >
              <Ionicons
                name={active ? t.iconActive : t.icon}
                size={23}
                color={active ? COLORS.primary : COLORS.textMuted}
              />
              <Text
                style={[styles.tabLabel, active && styles.tabLabelActive]}
              >
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ActiveAlarmModal
        alarm={activeAlarm}
        onDismiss={() => {
          if (activeAlarm?.groupKey) {
            cancelAlarmGroup(activeAlarm.groupKey).catch(() => {});
          }
          setActiveAlarm(null);
        }}
        onSnooze5m={() => {
          if (activeAlarm) {
            if (activeAlarm.groupKey) {
              cancelAlarmGroup(activeAlarm.groupKey).catch(() => {});
            }
            scheduleSnooze5m(
              activeAlarm.title,
              activeAlarm.body,
              settingsRef.current,
            ).catch(() => {});
          }
          setActiveAlarm(null);
        }}
      />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <MainShell />
      </AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  content: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.bg,
    gap: 10,
  },
  loadingText: {
    fontSize: 14,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.card,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 8,
    paddingBottom: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  tabLabelActive: {
    color: COLORS.primary,
    fontWeight: '800',
  },
});

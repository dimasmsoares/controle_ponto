import { Ionicons } from '@expo/vector-icons';
import React, { useEffect } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  Vibration,
  View,
} from 'react-native';
import { COLORS } from '../theme';

export interface ActiveAlarmPayload {
  groupKey: string;
  title: string;
  body: string;
}

interface ActiveAlarmModalProps {
  alarm: ActiveAlarmPayload | null;
  onDismiss: () => void;
  onSnooze5m: () => void;
}

export function ActiveAlarmModal({
  alarm,
  onDismiss,
  onSnooze5m,
}: ActiveAlarmModalProps) {
  useEffect(() => {
    if (!alarm || Platform.OS === 'web') return;
    // Continuous strong alarm vibration while modal is visible
    Vibration.vibrate([0, 700, 300, 700, 300], true);
    return () => {
      Vibration.cancel();
    };
  }, [alarm]);

  return (
    <Modal
      visible={alarm !== null}
      animationType="fade"
      transparent={false}
      statusBarTranslucent
      onRequestClose={onDismiss}
    >
      <View style={styles.container}>
        <View style={styles.pulseOuter}>
          <View style={styles.pulseInner}>
            <Ionicons name="alarm" size={64} color={COLORS.white} />
          </View>
        </View>

        <Text style={styles.kicker}>ALARME MEU e-PONTO</Text>
        <Text style={styles.title}>{alarm?.title}</Text>
        <Text style={styles.body}>{alarm?.body}</Text>

        <View style={styles.actions}>
          <Pressable
            style={styles.stopBtn}
            onPress={() => {
              Vibration.cancel();
              onDismiss();
            }}
          >
            <Ionicons name="checkmark-circle" size={24} color={COLORS.primaryDark} />
            <Text style={styles.stopBtnText}>OK, PARAR ALARME</Text>
          </Pressable>

          <Pressable
            style={styles.snoozeBtn}
            onPress={() => {
              Vibration.cancel();
              onSnooze5m();
            }}
          >
            <Ionicons name="time-outline" size={20} color={COLORS.white} />
            <Text style={styles.snoozeBtnText}>Adiar 5 minutos</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.primaryDark,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 28,
  },
  pulseOuter: {
    width: 152,
    height: 152,
    borderRadius: 76,
    backgroundColor: 'rgba(52, 211, 153, 0.22)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 28,
  },
  pulseInner: {
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: '#10B981',
    justifyContent: 'center',
    alignItems: 'center',
  },
  kicker: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.8,
    color: '#A7F3D0',
    marginBottom: 10,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: COLORS.white,
    textAlign: 'center',
    marginBottom: 12,
  },
  body: {
    fontSize: 15,
    color: '#E2E8F0',
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 40,
  },
  actions: {
    width: '100%',
    gap: 14,
  },
  stopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: COLORS.white,
    paddingVertical: 18,
    borderRadius: 18,
  },
  stopBtnText: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.primaryDark,
    letterSpacing: 0.4,
  },
  snoozeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    paddingVertical: 15,
    borderRadius: 16,
  },
  snoozeBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.white,
  },
});

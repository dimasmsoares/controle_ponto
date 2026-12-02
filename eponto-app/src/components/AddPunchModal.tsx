import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { formatClock, formatDateBR } from '../domain/defaults';
import { useApp } from '../state/AppContext';
import { COLORS } from '../theme';

interface AddPunchModalProps {
  visible: boolean;
  defaultDate: string;
  onClose: () => void;
}

export function AddPunchModal({
  visible,
  defaultDate,
  onClose,
}: AddPunchModalProps) {
  const { nowMinutes, addManualPunch, importFromEmailText } = useApp();
  const [tab, setTab] = useState<'manual' | 'email'>('manual');
  const [timeInput, setTimeInput] = useState(formatClock(nowMinutes));
  const [collector, setCollector] = useState('110');
  const [note, setNote] = useState('');
  const [emailText, setEmailText] = useState('');

  useEffect(() => {
    if (visible) {
      setTimeInput(formatClock(nowMinutes));
      setNote('');
      setEmailText('');
    }
  }, [visible, nowMinutes]);

  const handleSaveManual = () => {
    const ok = addManualPunch(defaultDate, timeInput, collector, note);
    if (!ok) {
      Alert.alert(
        'Horário inválido',
        'Informe no formato HH:MM (exemplo: 08:30 ou 17:45).',
      );
      return;
    }
    onClose();
  };

  const handleImportEmail = () => {
    if (!emailText.trim()) {
      Alert.alert('Texto vazio', 'Cole o assunto ou corpo do e-mail do e-Ponto.');
      return;
    }
    const { found, added } = importFromEmailText(emailText);
    if (found === 0) {
      Alert.alert(
        'Nenhuma marcação reconhecida',
        'Exemplo aceito:\n[ePonto] Marcação: 02/12/2026 às 08:30\nou\nMarcação registrada no coletor 110 em 02/12/2026 às 08:30',
      );
      return;
    }
    Alert.alert(
      'Importação concluída',
      `${found} marcação(ões) encontrada(s), ${added} adicionada(s).`,
    );
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Adicionar Marcação</Text>
            <Pressable onPress={onClose} hitSlop={12}>
              <Ionicons name="close" size={24} color={COLORS.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.segmentRow}>
            <Pressable
              style={[styles.segmentBtn, tab === 'manual' && styles.segmentActive]}
              onPress={() => setTab('manual')}
            >
              <Text
                style={[
                  styles.segmentText,
                  tab === 'manual' && styles.segmentTextActive,
                ]}
              >
                Manual ({formatDateBR(defaultDate)})
              </Text>
            </Pressable>
            <Pressable
              style={[styles.segmentBtn, tab === 'email' && styles.segmentActive]}
              onPress={() => setTab('email')}
            >
              <Text
                style={[
                  styles.segmentText,
                  tab === 'email' && styles.segmentTextActive,
                ]}
              >
                Colar E-mail ePonto
              </Text>
            </Pressable>
          </View>

          {tab === 'manual' ? (
            <View style={styles.form}>
              <Text style={styles.label}>Horário (HH:MM)</Text>
              <View style={styles.rowGap}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={timeInput}
                  onChangeText={setTimeInput}
                  placeholder="08:30"
                  keyboardType="numbers-and-punctuation"
                  maxLength={5}
                />
                <Pressable
                  style={styles.nowChip}
                  onPress={() => setTimeInput(formatClock(nowMinutes))}
                >
                  <Ionicons name="time-outline" size={16} color={COLORS.primary} />
                  <Text style={styles.nowChipText}>Agora</Text>
                </Pressable>
              </View>

              <Text style={styles.label}>Coletor (opcional)</Text>
              <TextInput
                style={styles.input}
                value={collector}
                onChangeText={setCollector}
                placeholder="110"
                keyboardType="number-pad"
              />

              <Text style={styles.label}>Observação (opcional)</Text>
              <TextInput
                style={styles.input}
                value={note}
                onChangeText={setNote}
                placeholder="Ex.: Esqueci o crachá / ajuste pendente"
              />

              <Pressable style={styles.primaryBtn} onPress={handleSaveManual}>
                <Text style={styles.primaryBtnText}>Salvar Marcação</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.form}>
              <Text style={styles.hint}>
                Cole um ou vários assuntos/corpos de e-mail do e-Ponto (inclusive
                redirecionados FW:/ENC:).
              </Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={emailText}
                onChangeText={setEmailText}
                placeholder={
                  '[ePonto] Marcação: 02/12/2026 às 12:15\nMarcação registrada no coletor 110 em 02/12/2026 às 12:15'
                }
                multiline
                textAlignVertical="top"
              />
              <Pressable style={styles.primaryBtn} onPress={handleImportEmail}>
                <Text style={styles.primaryBtnText}>Ler e Importar</Text>
              </Pressable>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 32,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.text,
  },
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.bg,
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
  },
  segmentActive: {
    backgroundColor: COLORS.card,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  segmentTextActive: {
    color: COLORS.primary,
  },
  form: {
    gap: 10,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  hint: {
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 18,
  },
  rowGap: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  input: {
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    color: COLORS.text,
    backgroundColor: COLORS.cardAlt,
  },
  textArea: {
    minHeight: 110,
    fontSize: 13,
  },
  nowChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryLight,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
  },
  nowChipText: {
    color: COLORS.primary,
    fontWeight: '700',
    fontSize: 13,
  },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 15,
  },
});

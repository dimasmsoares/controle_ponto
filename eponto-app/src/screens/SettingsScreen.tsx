import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  applyRegimePreset,
  formatClock,
  formatMinutesSigned,
  parseClockToMinutes,
  REGIME_PRESETS,
} from '../domain/defaults';
import { RegimeType } from '../domain/types';
import {
  APPS_SCRIPT_CODE,
  APPS_SCRIPT_STEPS,
  OUTLOOK_RULE_STEPS,
} from '../services/appsScriptTemplate';
import { sendTestNotification } from '../services/notifications';
import { useApp } from '../state/AppContext';
import { COLORS, SHADOW } from '../theme';

function parseSignedHHMM(input: string): number | null {
  const trimmed = input.trim().replace('h', ':');
  const m = trimmed.match(/^([+-]?)(\d{1,3}):(\d{2})$/);
  if (!m) return null;
  const sign = m[1] === '-' ? -1 : 1;
  const hours = Number(m[2]);
  const mins = Number(m[3]);
  if (mins > 59) return null;
  return sign * (hours * 60 + mins);
}

function formatSignedHHMM(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+';
  const abs = Math.abs(Math.round(minutes));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `${sign}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function SettingsScreen() {
  const {
    settings,
    syncing,
    syncNow,
    updateSettings,
    loadSampleDataset,
    clearAllPunches,
  } = useApp();

  const [showGuide, setShowGuide] = useState(false);
  const [winStart, setWinStart] = useState(
    formatClock(settings.workWindow.startMinutes),
  );
  const [winEnd, setWinEnd] = useState(
    formatClock(settings.workWindow.endMinutes),
  );
  const [prevBancoText, setPrevBancoText] = useState(
    formatSignedHHMM(settings.previousBancoMinutes),
  );
  const [prevDeficitText, setPrevDeficitText] = useState(
    formatSignedHHMM(settings.previousMonthDeficitMinutes),
  );

  useEffect(() => {
    setWinStart(formatClock(settings.workWindow.startMinutes));
    setWinEnd(formatClock(settings.workWindow.endMinutes));
    setPrevBancoText(formatSignedHHMM(settings.previousBancoMinutes));
    setPrevDeficitText(formatSignedHHMM(settings.previousMonthDeficitMinutes));
  }, [
    settings.workWindow.startMinutes,
    settings.workWindow.endMinutes,
    settings.previousBancoMinutes,
    settings.previousMonthDeficitMinutes,
  ]);

  const handleCopyScript = async () => {
    await Clipboard.setStringAsync(APPS_SCRIPT_CODE);
    Alert.alert(
      'Script copiado!',
      'Cole em https://script.google.com (Novo projeto), troque o SECRET_TOKEN e implante como App da Web.',
    );
  };

  const handleTestSync = async () => {
    const res = await syncNow();
    Alert.alert(res.ok ? 'Gmail sincronizado!' : 'Erro na sincronização', res.message);
  };

  const handleSaveWindowAndBanco = () => {
    const ws = parseClockToMinutes(winStart);
    const we = parseClockToMinutes(winEnd);
    const pb = parseSignedHHMM(prevBancoText);
    const pd = parseSignedHHMM(prevDeficitText);

    if (ws === null || we === null || we <= ws) {
      Alert.alert(
        'Janela inválida',
        'Informe início e fim no formato HH:MM (ex.: 07:00 e 19:00).',
      );
      return;
    }
    if (pb === null || pd === null) {
      Alert.alert(
        'Saldo inválido',
        'Use o formato +HH:MM ou -HH:MM (ex.: +12:30 ou -02:00).',
      );
      return;
    }

    updateSettings((prev) => ({
      ...prev,
      workWindow: { startMinutes: ws, endMinutes: we },
      previousBancoMinutes: pb,
      previousMonthDeficitMinutes: Math.min(0, pd),
    }));
    Alert.alert(
      'Salvo!',
      `Janela ${formatClock(ws)}–${formatClock(we)} e saldo anterior ${formatMinutesSigned(pb)} atualizados.`,
    );
  };

  const handleTestNotification = async () => {
    const ok = await sendTestNotification();
    if (!ok) {
      Alert.alert(
        'Permissão necessária',
        'Permita notificações para o app nas configurações do celular.',
      );
    } else {
      Alert.alert('Agendada!', 'Uma notificação de teste chegará em 2 segundos.');
    }
  };

  const handleClear = () => {
    Alert.alert(
      'Limpar todas as marcações?',
      'Isso apagará os registros salvos localmente (não apaga nada no seu Gmail).',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Limpar tudo', style: 'destructive', onPress: clearAllPunches },
      ],
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <Text style={styles.pageTitle}>Configurações</Text>

      {/* Gmail Integration */}
      <View style={[styles.card, SHADOW]}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>Conexão Outlook → Gmail</Text>
          <Ionicons name="mail-outline" size={20} color={COLORS.primary} />
        </View>

        <View style={styles.segmentRow}>
          <Pressable
            style={[
              styles.segBtn,
              settings.gmail.mode === 'apps_script' && styles.segBtnActive,
            ]}
            onPress={() =>
              updateSettings((p) => ({
                ...p,
                gmail: { ...p.gmail, mode: 'apps_script' },
              }))
            }
          >
            <Text
              style={[
                styles.segText,
                settings.gmail.mode === 'apps_script' && styles.segTextActive,
              ]}
            >
              Apps Script (Recomendado)
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.segBtn,
              settings.gmail.mode === 'gmail_api' && styles.segBtnActive,
            ]}
            onPress={() =>
              updateSettings((p) => ({
                ...p,
                gmail: { ...p.gmail, mode: 'gmail_api' },
              }))
            }
          >
            <Text
              style={[
                styles.segText,
                settings.gmail.mode === 'gmail_api' && styles.segTextActive,
              ]}
            >
              Gmail API Token
            </Text>
          </Pressable>
        </View>

        {settings.gmail.mode === 'apps_script' ? (
          <View style={styles.form}>
            <Text style={styles.label}>URL do Google Apps Script (/exec)</Text>
            <TextInput
              style={styles.input}
              value={settings.gmail.appsScriptUrl}
              onChangeText={(v) =>
                updateSettings((p) => ({
                  ...p,
                  gmail: { ...p.gmail, appsScriptUrl: v },
                }))
              }
              placeholder="https://script.google.com/macros/s/.../exec"
              autoCapitalize="none"
              autoCorrect={false}
            />

            <Text style={styles.label}>Token Secreto (SECRET_TOKEN)</Text>
            <TextInput
              style={styles.input}
              value={settings.gmail.appsScriptToken}
              onChangeText={(v) =>
                updateSettings((p) => ({
                  ...p,
                  gmail: { ...p.gmail, appsScriptToken: v },
                }))
              }
              placeholder="Sua senha definida no Apps Script"
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
            />
          </View>
        ) : (
          <View style={styles.form}>
            <Text style={styles.label}>OAuth2 Access Token (gmail.readonly)</Text>
            <TextInput
              style={styles.input}
              value={settings.gmail.gmailAccessToken}
              onChangeText={(v) =>
                updateSettings((p) => ({
                  ...p,
                  gmail: { ...p.gmail, gmailAccessToken: v },
                }))
              }
              placeholder="ya29.a0..."
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
            />
          </View>
        )}

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>
            Sincronizar automaticamente ao abrir o app
          </Text>
          <Switch
            value={settings.gmail.autoSyncOnForeground}
            onValueChange={(v) =>
              updateSettings((p) => ({
                ...p,
                gmail: { ...p.gmail, autoSyncOnForeground: v },
              }))
            }
            trackColor={{ true: COLORS.primary }}
          />
        </View>

        <View style={styles.btnRow}>
          <Pressable
            style={[styles.primaryBtn, { flex: 1 }]}
            onPress={handleTestSync}
            disabled={syncing}
          >
            {syncing ? (
              <ActivityIndicator size="small" color={COLORS.white} />
            ) : (
              <Ionicons name="sync" size={16} color={COLORS.white} />
            )}
            <Text style={styles.primaryBtnText}>
              {syncing ? 'Sincronizando...' : 'Testar e Sincronizar'}
            </Text>
          </Pressable>
        </View>

        {settings.gmail.lastSyncMessage ? (
          <Text
            style={[
              styles.syncStatus,
              {
                color:
                  settings.gmail.lastSyncStatus === 'ok'
                    ? COLORS.success
                    : COLORS.danger,
              },
            ]}
          >
            {settings.gmail.lastSyncMessage}
          </Text>
        ) : null}

        {/* Expandable Setup Guide */}
        <Pressable
          style={styles.guideToggle}
          onPress={() => setShowGuide((s) => !s)}
        >
          <Ionicons
            name="help-circle-outline"
            size={18}
            color={COLORS.primary}
          />
          <Text style={styles.guideToggleText}>
            {showGuide
              ? 'Ocultar guia de configuração (Outlook + Gmail)'
              : 'Ver passo a passo: Regra Outlook + Apps Script'}
          </Text>
          <Ionicons
            name={showGuide ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={COLORS.primary}
          />
        </Pressable>

        {showGuide && (
          <View style={styles.guideBox}>
            <Text style={styles.guideHeading}>
              Parte 1 — Regra no Outlook do trabalho
            </Text>
            {OUTLOOK_RULE_STEPS.map((s, i) => (
              <Text key={i} style={styles.guideStep}>
                {s}
              </Text>
            ))}

            <Text style={[styles.guideHeading, { marginTop: 10 }]}>
              Parte 2 — Ponte gratuita no seu Gmail (2 min)
            </Text>
            {APPS_SCRIPT_STEPS.map((s, i) => (
              <Text key={i} style={styles.guideStep}>
                {s}
              </Text>
            ))}

            <Pressable style={styles.copyBtn} onPress={handleCopyScript}>
              <Ionicons name="copy-outline" size={16} color={COLORS.primary} />
              <Text style={styles.copyBtnText}>
                Copiar Código do Google Apps Script
              </Text>
            </Pressable>
          </View>
        )}
      </View>

      {/* Regime & Jornada */}
      <View style={[styles.card, SHADOW, { marginTop: 14 }]}>
        <Text style={styles.cardTitle}>Perfil de Jornada no e-Ponto</Text>
        <View style={{ gap: 8 }}>
          {(Object.keys(REGIME_PRESETS) as RegimeType[]).map((key) => {
            const preset = REGIME_PRESETS[key];
            const active = settings.regime === key;
            return (
              <Pressable
                key={key}
                style={[styles.regimeCard, active && styles.regimeCardActive]}
                onPress={() =>
                  updateSettings((prev) => applyRegimePreset(prev, key))
                }
              >
                <View style={styles.rowBetween}>
                  <Text
                    style={[
                      styles.regimeTitle,
                      active && { color: COLORS.primaryDark },
                    ]}
                  >
                    {preset.label}
                  </Text>
                  <Ionicons
                    name={active ? 'radio-button-on' : 'radio-button-off'}
                    size={19}
                    color={active ? COLORS.primary : COLORS.textMuted}
                  />
                </View>
                <Text style={styles.regimeDesc}>{preset.description}</Text>
              </Pressable>
            );
          })}
        </View>

        {settings.sobreavisoEnabled && (
          <View style={[styles.switchRow, { marginTop: 10 }]}>
            <Text style={styles.switchLabel}>
              Sobreaviso sempre creditado (meta 7h presencial; excedente vai ao
              banco)
            </Text>
            <Switch
              value={settings.sobreavisoAlwaysCredited !== false}
              onValueChange={(v) =>
                updateSettings((p) => ({ ...p, sobreavisoAlwaysCredited: v }))
              }
              trackColor={{ true: COLORS.primary }}
            />
          </View>
        )}
      </View>

      {/* Work Window & Previous Banco */}
      <View style={[styles.card, SHADOW, { marginTop: 14 }]}>
        <Text style={styles.cardTitle}>Janela de Trabalho & Saldo Anterior</Text>
        <Text style={styles.helperText}>
          Informe sua janela definida no e-Ponto e o saldo consolidado do mês
          anterior para a prévia bater 100%.
        </Text>

        <View style={styles.twoCol}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Início da janela</Text>
            <TextInput
              style={styles.input}
              value={winStart}
              onChangeText={setWinStart}
              placeholder="07:00"
              maxLength={5}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Fim da janela</Text>
            <TextInput
              style={styles.input}
              value={winEnd}
              onChangeText={setWinEnd}
              placeholder="19:00"
              maxLength={5}
            />
          </View>
        </View>

        <View style={[styles.twoCol, { marginTop: 10 }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Banco mês anterior</Text>
            <TextInput
              style={styles.input}
              value={prevBancoText}
              onChangeText={setPrevBancoText}
              placeholder="+00:00"
              maxLength={7}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Débito mês anterior</Text>
            <TextInput
              style={styles.input}
              value={prevDeficitText}
              onChangeText={setPrevDeficitText}
              placeholder="-00:00"
              maxLength={7}
            />
          </View>
        </View>

        <Pressable
          style={[styles.primaryBtn, { marginTop: 12 }]}
          onPress={handleSaveWindowAndBanco}
        >
          <Text style={styles.primaryBtnText}>Salvar Janela e Saldos</Text>
        </Pressable>
      </View>

      {/* Notifications */}
      <View style={[styles.card, SHADOW, { marginTop: 14 }]}>
        <Text style={styles.cardTitle}>Notificações e Alarmes</Text>

        <View style={styles.switchRow}>
          <Text style={[styles.switchLabel, { fontWeight: '700' }]}>
            Ativar notificações locais
          </Text>
          <Switch
            value={settings.notifications.enabled}
            onValueChange={(v) =>
              updateSettings((p) => ({
                ...p,
                notifications: { ...p.notifications, enabled: v },
              }))
            }
            trackColor={{ true: COLORS.primary }}
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>
            Aviso quando completar 30 min de intervalo
          </Text>
          <Switch
            value={settings.notifications.breakComplete30m}
            onValueChange={(v) =>
              updateSettings((p) => ({
                ...p,
                notifications: { ...p.notifications, breakComplete30m: v },
              }))
            }
            trackColor={{ true: COLORS.primary }}
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>
            Alerta 15 min antes de atingir 7h10 sem pausa
          </Text>
          <Switch
            value={settings.notifications.before7h10Warning}
            onValueChange={(v) =>
              updateSettings((p) => ({
                ...p,
                notifications: { ...p.notifications, before7h10Warning: v },
              }))
            }
            trackColor={{ true: COLORS.primary }}
          />
        </View>

        {settings.sobreavisoEnabled && (
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>
              Aviso ao atingir meta de 7h00 (sobreaviso)
            </Text>
            <Switch
              value={settings.notifications.target7h00}
              onValueChange={(v) =>
                updateSettings((p) => ({
                  ...p,
                  notifications: { ...p.notifications, target7h00: v },
                }))
              }
              trackColor={{ true: COLORS.primary }}
            />
          </View>
        )}

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>
            Aviso ao completar jornada integral (8h00)
          </Text>
          <Switch
            value={settings.notifications.targetFullDay}
            onValueChange={(v) =>
              updateSettings((p) => ({
                ...p,
                notifications: { ...p.notifications, targetFullDay: v },
              }))
            }
            trackColor={{ true: COLORS.primary }}
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>
            Aviso 15 min antes do fim da janela
          </Text>
          <Switch
            value={settings.notifications.beforeWindowEnd}
            onValueChange={(v) =>
              updateSettings((p) => ({
                ...p,
                notifications: { ...p.notifications, beforeWindowEnd: v },
              }))
            }
            trackColor={{ true: COLORS.primary }}
          />
        </View>

        <Pressable
          style={[styles.copyBtn, { marginTop: 10 }]}
          onPress={handleTestNotification}
        >
          <Ionicons
            name="notifications-outline"
            size={16}
            color={COLORS.primary}
          />
          <Text style={styles.copyBtnText}>Testar Notificação (em 2s)</Text>
        </Pressable>
      </View>

      {/* Data / Demo Controls */}
      <View style={[styles.card, SHADOW, { marginTop: 14 }]}>
        <Text style={styles.cardTitle}>Dados Locais & Teste</Text>
        <View style={styles.btnRow}>
          <Pressable
            style={[styles.copyBtn, { flex: 1 }]}
            onPress={() => {
              loadSampleDataset();
              Alert.alert(
                'Exemplo carregado',
                'Marcação de 08:30 (Coletor 110) carregada para hoje.',
              );
            }}
          >
            <Text style={styles.copyBtnText}>Carregar Exemplo</Text>
          </Pressable>
          <Pressable style={styles.dangerBtn} onPress={handleClear}>
            <Text style={styles.dangerBtnText}>Limpar Tudo</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 16, paddingBottom: 36 },
  pageTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: COLORS.text,
    marginBottom: 14,
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    padding: 16,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.text,
    marginBottom: 10,
  },
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.bg,
    borderRadius: 12,
    padding: 4,
    marginBottom: 12,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
  },
  segBtnActive: {
    backgroundColor: COLORS.card,
  },
  segText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  segTextActive: {
    color: COLORS.primary,
  },
  form: { gap: 8 },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  helperText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    lineHeight: 17,
    marginBottom: 10,
  },
  input: {
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.text,
    backgroundColor: COLORS.cardAlt,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    gap: 10,
  },
  switchLabel: {
    flex: 1,
    fontSize: 13,
    color: COLORS.text,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: COLORS.primary,
    paddingVertical: 12,
    borderRadius: 12,
  },
  primaryBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 14,
  },
  syncStatus: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 8,
  },
  guideToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  guideToggleText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  guideBox: {
    marginTop: 10,
    backgroundColor: COLORS.cardAlt,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  guideHeading: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.text,
    marginBottom: 6,
  },
  guideStep: {
    fontSize: 12,
    color: COLORS.textSecondary,
    lineHeight: 18,
    marginBottom: 4,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryLight,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 12,
    marginTop: 8,
  },
  copyBtnText: {
    color: COLORS.primaryDark,
    fontWeight: '700',
    fontSize: 13,
  },
  regimeCard: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 11,
    backgroundColor: COLORS.cardAlt,
  },
  regimeCardActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
  },
  regimeTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.text,
  },
  regimeDesc: {
    fontSize: 11.5,
    color: COLORS.textSecondary,
    marginTop: 3,
    lineHeight: 16,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  dangerBtn: {
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: COLORS.dangerBg,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
  },
  dangerBtnText: {
    color: COLORS.danger,
    fontWeight: '700',
    fontSize: 13,
  },
});

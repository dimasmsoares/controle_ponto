# Meu e-Ponto — Controle de Carga Horária (Câmara dos Deputados)

Aplicativo multiplataforma **Android e iOS** (React Native + Expo + TypeScript) para controle da carga horária baseado nos e-mails automáticos `[ePonto] Marcação` da Câmara dos Deputados.

## Funcionalidades

- **Leitura automática via Outlook → Gmail**:
  - Suporta os e-mails padrão (`[ePonto] Marcação: DD/MM/AAAA às HH:MM` e `Marcação registrada no coletor <NNN> em ...`), inclusive quando redirecionados/encaminhados (`FW:`, `ENC:`, `Fwd:`).
  - **Modo recomendado (grátis, sem servidor externo)**: Google Apps Script pessoal em [`integracao/gmail-apps-script.gs`](./integracao/gmail-apps-script.gs).
  - **Modo alternativo**: Gmail REST API com OAuth2 Access Token.
- **Regras fiéis ao e-Ponto (Ato da Mesa nº 24/2015, Portaria nº 186/2015 e Ato da Mesa nº 192/2017)**:
  - **Regime de Sobreaviso** (padrão: Efetivo 40h com 5h/sem de sobreaviso = 1h/dia útil; também suporta 40h sem sobreaviso, 30h médico/fisio e jornada reduzida).
  - **Intervalo obrigatório de alimentação**: exigido acima de **7h10**, mínimo de **30 minutos**, válido apenas **a partir das 10h00** (e fora da sessão noturna). Alerta antes de atingir 7h10 e cronômetro ao vivo para não retornar antes dos 30 min.
  - **Janela de trabalho autorizada** (padrão 07:00–19:00, configurável) com sinalização de período fora da janela.
  - **Banco de Horas** com prévia acumulada e medidores de glosa para os limites **+24h/mês** e **+48h total**.
  - **Abonos** (Saúde até 3h/dia sem gerar banco de horas; Trabalho), **feriados/férias/recesso/licenças** e **sessão noturna**.
- **Notificações locais inteligentes**:
  - Aviso ao completar **30 min de intervalo**;
  - Alerta **15 min antes de atingir 7h10** sem pausa;
  - Aviso ao atingir **7h00 (sobreaviso)** e **8h00 (jornada integral)**;
  - Aviso **15 min antes do fim da janela autorizada**.

## Como rodar no celular (Android / iOS)

```bash
cd eponto-app
npm install
npm run android   # Android conectado via USB (Expo Go)
npm run ios       # iOS (Expo Go / Simulador)
```

## Testes do motor de regras

```bash
cd eponto-app
npm run typecheck
npm test
```

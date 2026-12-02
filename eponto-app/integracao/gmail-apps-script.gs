/**
 * PONTE GMAIL -> APP MEU e-PONTO (Câmara dos Deputados)
 *
 * COMO IMPLANTAR (2 minutos, 100% gratuito na sua conta Gmail):
 * 1. Acesse https://script.google.com logado no seu Gmail pessoal.
 * 2. Clique em "Novo projeto" e cole TODO este código.
 * 3. Altere SECRET_TOKEN abaixo para uma senha aleatória sua (ex.: "ponto-2026-x9k2").
 * 4. Clique em "Implantar" -> "Nova implantação":
 *      - Tipo: "App da Web"
 *      - Executar como: "Eu (seu e-mail)"
 *      - Quem pode acessar: "Qualquer pessoa" (protegido pelo seu SECRET_TOKEN)
 * 5. Autorize o acesso somente leitura ao Gmail quando solicitado.
 * 6. Copie a "URL do app da Web" (termina em /exec) e cole nas Configurações do app!
 */

var SECRET_TOKEN = 'TROQUE-POR-SUA-SENHA-SECRETA';

function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};
    if (!params.token || params.token !== SECRET_TOKEN) {
      return jsonResponse({ ok: false, error: 'Token inválido ou ausente.' });
    }

    var days = parseInt(params.days || '45', 10);
    if (isNaN(days) || days < 1) days = 45;
    if (days > 180) days = 180;

    // Busca e-mails originais ou redirecionados pelo Outlook (FW:, ENC:, Fwd:)
    var query = 'subject:"[ePonto] Marcação" newer_than:' + days + 'd';
    var threads = GmailApp.search(query, 0, 200);
    var emails = [];

    for (var i = 0; i < threads.length; i++) {
      var messages = threads[i].getMessages();
      for (var j = 0; j < messages.length; j++) {
        var msg = messages[j];
        emails.push({
          id: msg.getId(),
          subject: msg.getSubject() || '',
          body: (msg.getPlainBody() || '').slice(0, 1200),
          receivedAt: msg.getDate().toISOString()
        });
      }
    }

    return jsonResponse({
      ok: true,
      count: emails.length,
      fetchedAt: new Date().toISOString(),
      emails: emails
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Opcional: selecione esta função no editor e clique em "Executar"
 * para testar se o Gmail está encontrando seus e-mails do e-Ponto.
 */
function testarLocalmente() {
  var threads = GmailApp.search('subject:"[ePonto] Marcação" newer_than:60d', 0, 20);
  Logger.log('Threads encontradas: ' + threads.length);
  for (var i = 0; i < threads.length; i++) {
    var msg = threads[i].getMessages()[0];
    Logger.log(msg.getSubject() + ' | ' + msg.getPlainBody().slice(0, 100));
  }
}

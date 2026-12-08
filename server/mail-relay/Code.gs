/**
 * Gənc+ mail relay: a Google Apps Script web app that sends the site's letters from this
 * Gmail account. The server reaches it over HTTPS (port 443), which works on hosts that
 * block SMTP ports, such as Render's free plan.
 *
 * Set up once, signed in as the Gmail account that should send the letters:
 * 1. script.google.com → New project → replace the code with this file → Save.
 * 2. Project Settings (gear) → Script Properties → Add: SECRET = the same long random value
 *    as MAIL_RELAY_SECRET on the server.
 * 3. Run `authorize` once in the editor and allow access to Gmail.
 * 4. Deploy → New deployment → type Web app → Execute as: Me, Who has access: Anyone → Deploy.
 * 5. Put the web app URL (ends in /exec) into MAIL_RELAY_URL on the server.
 *
 * Only requests that carry the secret are sent. Consumer Gmail accounts may send to 100
 * recipients a day this way.
 */

function doPost(e) {
  var secret = PropertiesService.getScriptProperties().getProperty('SECRET');
  var data;
  try {
    data = JSON.parse(e.postData.contents);
  } catch (err) {
    return reply({ ok: false, error: 'Bad request' });
  }
  if (!secret || data.secret !== secret) return reply({ ok: false, error: 'Forbidden' });
  if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(data.to || '')) return reply({ ok: false, error: 'Bad recipient' });
  if (!data.subject || !(data.text || data.html)) return reply({ ok: false, error: 'Empty letter' });

  try {
    // GmailApp, not MailApp: MailApp letters carry an "autogen-java…@google.com" Message-ID
    // that Gmail's filters associate with abused scripts, so they land in spam. GmailApp sends
    // through the mailbox itself, like a letter written in Gmail (it also shows up in Sent).
    var options = { name: String(data.name || 'Gənc+') };
    if (data.html) options.htmlBody = String(data.html);
    if (data.replyTo) options.replyTo = String(data.replyTo);
    GmailApp.sendEmail(data.to, String(data.subject), String(data.text || ''), options);
    return reply({ ok: true, left: MailApp.getRemainingDailyQuota() });
  } catch (err) {
    return reply({ ok: false, error: String((err && err.message) || err) });
  }
}

/** Opening the URL in a browser shows that the relay is up, without sending anything. */
function doGet() {
  return reply({ ok: true, relay: 'Gənc+', left: MailApp.getRemainingDailyQuota() });
}

/** Run once from the editor so Google asks for the Gmail permission. */
function authorize() {
  GmailApp.getAliases();
  Logger.log('Letters left today: ' + MailApp.getRemainingDailyQuota());
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

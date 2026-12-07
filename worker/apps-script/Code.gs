/**
 * Munich Business Society: Zu- und Absagen aus dem Event-Sheet verschicken.
 *
 * Gehört in das Sheet "Munich Business Society Event-Anmeldungen"
 * (Erweiterungen > Apps Script). Einrichtung: siehe worker/README.md.
 * Das gemeinsame Geheimnis steht NICHT hier, sondern in den
 * Skripteigenschaften unter DECISION_SECRET.
 */
const TAB = 'Events';
const ENDPOINT = 'https://mbs-website.nicrporter.workers.dev/event-decision';
const HEADERS = ['Eingang', 'Status', 'Event-ID', 'Event', 'Event-Datum', 'Mitglied/Gast',
  'Vorname', 'Nachname', 'E-Mail', 'Telefon', 'Hochschule', 'Niveau', 'Studiengang',
  'Fachsemester', 'Sprache', 'Anmelde-ID', 'Mail'];
const COL = {};
HEADERS.forEach((name, i) => { COL[name] = i; });

const ERRORS = {
  invalid_id: 'Anmelde-ID ist ungültig',
  invalid_language: 'Sprache muss "de" oder "en" sein',
  invalid_email: 'E-Mail-Adresse ist ungültig',
  invalid_previous: 'Spalte "Mail" wurde von Hand geändert',
  event_unknown: 'Event-ID steht nicht in der veröffentlichten Event-Liste',
  event_past: 'Event ist schon vorbei',
  email_failed: 'Resend konnte die Mail nicht verschicken'
};

function onOpen() {
  SpreadsheetApp.getUi().createMenu('MBS Events')
    .addItem('Zu- und Absagen senden …', 'sendDecisions')
    .addSeparator()
    .addItem('Spalten einrichten', 'setUpColumns')
    .addToUi();
}

/** Einmalig: ergänzt die Spalten O bis Q. Vorhandene Daten bleiben unverändert. */
function setUpColumns() {
  const ui = SpreadsheetApp.getUi();
  const sheet = getSheet_();
  if (sheet.getMaxColumns() < HEADERS.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), HEADERS.length - sheet.getMaxColumns());
  }
  const range = sheet.getRange(1, 1, 1, HEADERS.length);
  const current = range.getDisplayValues()[0];
  // "Geschlecht" war die alte, nie benutzte Spalte O. Nur ersetzen, wenn sie leer ist.
  const oldColumn = COL['Sprache'];
  if (current[oldColumn] === 'Geschlecht') {
    const rows = sheet.getLastRow() - 1;
    const used = rows > 0 && sheet.getRange(2, oldColumn + 1, rows, 1).getDisplayValues().some(r => r[0]);
    if (used) {
      ui.alert('In der Spalte "Geschlecht" stehen noch Daten. Bitte zuerst prüfen und löschen.');
      return;
    }
    current[oldColumn] = '';
  }
  const wrong = HEADERS.filter((name, i) => current[i] !== name && !(i >= oldColumn && !current[i]));
  if (wrong.length) {
    ui.alert('Diese Spalten fehlen oder stehen an der falschen Stelle: ' + wrong.join(', '));
    return;
  }
  range.setValues([HEADERS]).setFontWeight('bold');
  ui.alert('Die Spalten sind eingerichtet.');
}

function sendDecisions() {
  const ui = SpreadsheetApp.getUi();
  const secret = PropertiesService.getScriptProperties().getProperty('DECISION_SECRET');
  if (!secret) {
    ui.alert('Das Geheimnis DECISION_SECRET fehlt in den Skripteigenschaften.');
    return;
  }
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(1000)) {
    ui.alert('Der Versand läuft gerade schon. Bitte kurz warten.');
    return;
  }
  try {
    const sheet = getSheet_();
    const header = sheet.getRange(1, 1, 1, HEADERS.length).getDisplayValues()[0];
    if (HEADERS.some((name, i) => header[i] !== name)) {
      ui.alert('Die Spalten stimmen nicht. Bitte "MBS Events > Spalten einrichten" ausführen.');
      return;
    }
    addMissingIds_(sheet);
    const plan = findPending(readRows_(sheet));
    if (!plan.pending.length) {
      ui.alert('Keine neuen Zu- oder Absagen.' + problemText_(plan.problems));
      return;
    }
    const answer = ui.alert('Zu- und Absagen senden?', summary(plan.pending) +
      problemText_(plan.problems) + '\n\nJetzt verschicken? Das lässt sich nicht rückgängig machen.',
      ui.ButtonSet.YES_NO);
    if (answer !== ui.Button.YES) return;

    const result = sendAll_(sheet, plan.pending, secret);
    ui.alert('Fertig', result.sent + ' von ' + plan.pending.length + ' Mails verschickt.' +
      (result.stopped ? '\n\nAbgebrochen: ' + result.stopped : '') +
      problemText_(result.problems), ui.ButtonSet.OK);
  } finally {
    lock.releaseLock();
  }
}

/** Wählt aus, wer eine Mail bekommt. Wer diese Entscheidung schon hat, bekommt keine. */
function findPending(rows) {
  const decided = rows.filter(r => r.status === 'zugesagt' || r.status === 'abgesagt');
  const count = (list, key) => list.reduce((all, r) => {
    all[key(r)] = (all[key(r)] || 0) + 1;
    return all;
  }, {});
  const person = r => r.eventId + '|' + r.email.toLowerCase();
  const people = count(decided, person);
  const ids = count(rows, r => r.id);

  const pending = [];
  const problems = [];
  decided.forEach(r => {
    if (r.mail.split(' ')[0] === r.status) return; // schon verschickt
    if (ids[r.id] > 1) problems.push(label_(r) + ': Anmelde-ID kommt doppelt vor');
    else if (people[person(r)] > 1) {
      problems.push(label_(r) + ': mehrfach für dieses Event angemeldet. Nur eine Zeile darf "zugesagt" oder "abgesagt" sein, die anderen auf "offen" setzen');
    } else pending.push(r);
  });
  return { pending, problems };
}

/** Text für die Sicherheitsfrage: Zahlen je Event, Änderungen extra. */
function summary(pending) {
  const events = {};
  pending.forEach(r => {
    const e = events[r.eventId] || (events[r.eventId] = { title: r.event, zugesagt: 0, abgesagt: 0, changed: 0 });
    e[r.status]++;
    if (r.mail) e.changed++;
  });
  return Object.keys(events).map(id => {
    const e = events[id];
    return e.title + ' (' + id + ')\n  Zusagen: ' + e.zugesagt + '\n  Absagen: ' + e.abgesagt +
      (e.changed ? '\n  Achtung: ' + e.changed + ' davon haben schon die andere Entscheidung bekommen' : '');
  }).join('\n\n');
}

function sendAll_(sheet, pending, secret) {
  const started = Date.now();
  const problems = [];
  let sent = 0;
  for (const planned of pending) {
    // Apps Script bricht nach 6 Minuten ab, deshalb vorher selbst aufhören.
    if (Date.now() - started > 5 * 60 * 1000) {
      return { sent, problems, stopped: 'Zeitlimit erreicht. Bitte noch einmal starten, der Rest wird dann verschickt.' };
    }
    // Zeile neu lesen: Sie kann inzwischen sortiert oder geändert worden sein.
    const now = readRows_(sheet).filter(r => r.id === planned.id);
    const same = now.length === 1 &&
      ['status', 'mail', 'email', 'eventId', 'lang'].every(key => now[0][key] === planned[key]);
    if (!same) {
      problems.push(label_(planned) + ': wurde gerade geändert, nicht verschickt');
      continue;
    }

    let code;
    let error;
    try {
      const response = UrlFetchApp.fetch(ENDPOINT, {
        method: 'post',
        contentType: 'application/json',
        headers: { Authorization: 'Bearer ' + secret },
        payload: JSON.stringify({
          id: planned.id, status: planned.status, eventId: planned.eventId,
          email: planned.email, lang: planned.lang, previous: planned.mail
        }),
        followRedirects: false,
        muteHttpExceptions: true
      });
      code = response.getResponseCode();
      try { error = JSON.parse(response.getContentText()).error; } catch (e) { /* keine JSON-Antwort */ }
    } catch (e) {
      return { sent, problems, stopped: 'Keine Verbindung zum Worker. Bitte innerhalb von 24 Stunden noch einmal starten, dann geht keine Mail doppelt raus.' };
    }

    if (code === 401) return { sent, problems, stopped: 'Das Geheimnis fehlt im Worker oder stimmt nicht überein.' };
    if (code === 429) return { sent, problems, stopped: 'Das Mail-Limit bei Resend ist erreicht. Bitte später noch einmal starten.' };
    if (code === 200) {
      const row = readRows_(sheet).filter(r => r.id === planned.id)[0];
      if (!row) {
        return { sent: sent + 1, problems, stopped: label_(planned) + ': Mail verschickt, aber die Zeile wurde währenddessen gelöscht.' };
      }
      sheet.getRange(row.row, COL['Mail'] + 1).setValue(planned.status + ' ' +
        Utilities.formatDate(new Date(), 'Europe/Berlin', 'yyyy-MM-dd HH:mm:ss'));
      SpreadsheetApp.flush();
      sent++;
    } else {
      problems.push(label_(planned) + ': ' + (ERRORS[error] || 'Fehler ' + code));
    }
    Utilities.sleep(600); // Resend erlaubt nur wenige Mails pro Sekunde
  }
  return { sent, problems };
}

/** Von Hand eingetragene Zeilen haben noch keine Anmelde-ID. */
function addMissingIds_(sheet) {
  readRows_(sheet).filter(r => !r.id && r.email).forEach(r => {
    sheet.getRange(r.row, COL['Anmelde-ID'] + 1).setValue(Utilities.getUuid());
  });
  SpreadsheetApp.flush();
}

function readRows_(sheet) {
  const count = sheet.getLastRow() - 1;
  if (count < 1) return [];
  return sheet.getRange(2, 1, count, HEADERS.length).getDisplayValues().map((v, i) => {
    const cell = name => v[COL[name]].trim();
    return {
      row: i + 2, status: cell('Status'), eventId: cell('Event-ID'), event: cell('Event'),
      name: cell('Vorname') + ' ' + cell('Nachname'), email: cell('E-Mail'),
      lang: cell('Sprache') || 'de', id: cell('Anmelde-ID'), mail: cell('Mail')
    };
  });
}

function getSheet_() {
  const sheet = SpreadsheetApp.getActive().getSheetByName(TAB);
  if (!sheet) throw new Error('Der Tab "' + TAB + '" fehlt.');
  return sheet;
}

function label_(r) {
  return 'Zeile ' + r.row + ' (' + r.name + ')';
}

function problemText_(problems) {
  if (!problems.length) return '';
  const more = problems.length > 10 ? '\n… und ' + (problems.length - 10) + ' weitere' : '';
  return '\n\nNicht verschickt:\n- ' + problems.slice(0, 10).join('\n- ') + more;
}

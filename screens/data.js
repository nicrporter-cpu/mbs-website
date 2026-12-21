/* Isar Case Club content, bilingual (English EN-GB + German, du-form).
 *
 * MBS_CONTENT.en and MBS_CONTENT.de hold every string for all ten pages, plus
 * nav labels, UI chrome (buttons, footer, newsletter, dialog, form labels and
 * validation) and page titles. The React app renders whichever language is
 * active; the header's DE/EN tab toggles it in place and remembers the choice.
 *
 * `icon` values are design-system Icon names, not emoji. See screens/_patches.jsx.
 * A bracket ([X], [date], [University]) is a board placeholder the copy deck says
 * must not be invented; it renders through the .mbs-ph style so it stays visibly
 * a fill-in in both languages.
 *
 * Shared, language-neutral facts (domain, event dates, icon names) are the same
 * in both trees on purpose, so the two stay in lock-step.
 */

const MBS_DOMAIN = 'munichbusinesssociety.com';

/* Munich universities for the join form, proper nouns, so only the trailing
   "other" option is localised. */
const MBS_UNIVERSITIES = [
  'Ludwig-Maximilians-Universität (LMU)',
  'Technische Universität München (TUM)',
  'Hochschule München (HM)',
  'Hochschule Fresenius',
  'Munich Business School',
  'International School of Management (ISM)',
  'IESE Business School München',
  'IU Internationale Hochschule',
  'Hochschule Macromedia',
  'Universität der Bundeswehr München'
];

/* Events are edited in events.json at the repo root (see "Posting an event" in
 * the README). build/build.py checks that file and generates screens/events.js
 * for the site and worker/src/events.js for the form backend. */
const MBS_EVENTS = window.MBS_EVENT_LIST || [];

function mbsEvents(lang) {
  const locale = lang === 'de' ? 'de-DE' : 'en-GB';
  const free = lang === 'de' ? 'Kostenlos' : 'Free';
  const places = lang === 'de' ? ' Plätze' : ' places';
  return MBS_EVENTS.slice().sort((a, b) => a.iso.localeCompare(b.iso)).map(e => {
    const d = new Date(e.iso + 'T00:00:00');
    return {
      id: e.id, iso: e.iso, time: e.time, location: e.location, address: e.address || '',
      access: e.access, registration: e.registration,
      ...e[lang],
      day: String(d.getDate()),
      month: d.toLocaleDateString(locale, { month: 'short' }),
      monthLong: d.toLocaleDateString(locale, { month: 'long' }),
      weekday: d.toLocaleDateString(locale, { weekday: 'long' }),
      date: d.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }),
      capacity: e.capacity ? e.capacity + places : '',
      price: free
    };
  });
}

/* 'open' | 'full' | 'closed'. "Today" is Munich's date, whatever the visitor's
   time zone. Anything other than an explicit 'open' or 'full' counts as closed. */
window.MBS_EVENT_STATE = function (ev) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Berlin' });
  if (ev.iso < today) return 'closed';
  return ev.registration === 'open' || ev.registration === 'full' ? ev.registration : 'closed';
};

/* Impressum and Datenschutzerklärung, board draft text, German only (the
 * legally operative language for a Munich e.V.; not run through the EN/DE
 * switch). Shared verbatim by both language trees below, same as MBS_DOMAIN
 * and MBS_UNIVERSITIES. A `[...]` run is a board fill-in, same convention as
 * everywhere else on the site. It renders through .mbs-ph in screens/
 * ImpressumScreen.jsx and DatenschutzScreen.jsx. Brackets can nest (an
 * instruction that quotes an example sentence which itself has a `[X]`
 * inside it); the renderer walks bracket depth rather than a flat regex so
 * that still comes out as one placeholder, not a broken one.
 *
 * build/build.py also reads these constants and writes them into
 * impressum/index.html and datenschutz/index.html as static HTML, so the text
 * is readable without JavaScript. Keep each one a plain template literal
 * (no ${...}, no backslashes); the build stops if it cannot read them. */
const MBS_LEGAL_IMPRESSUM_SUBTITLE = `Angaben gemäß § 5 DDG (Digitale-Dienste-Gesetz)`;

const MBS_LEGAL_IMPRESSUM = `
### Munich Business Society e.V.

Asternstraße 3
82152 Krailling
Deutschland

Der Isar Case Club ist ein Format der Munich Business Society e.V.

### Vertreten durch den Vorstand

Nicholas Porter, 1. Vorsitzender
Martijn Mooren, 2. Vorsitzender
Lennart Neumeier, Schatzmeister

### Kontakt

E-Mail: munichbusinesssociety@gmail.com
Telefon: +49 151 54209559

### Registereintrag

Eintragung im Vereinsregister
Registergericht: Amtsgericht München
Registernummer: VR 211795

### Umsatzsteuer-Identifikationsnummer

Beantragt.

### Gemeinnützigkeit

Die Anerkennung der Gemeinnützigkeit ist beantragt.

### Verbraucherstreitbeilegung (§ 36 VSBG)

Wir sind nicht bereit und nicht verpflichtet, an einem Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.

### Haftung für Inhalte

Als Diensteanbieter sind wir gemäß § 7 Abs. 1 DDG für eigene Inhalte auf diesen Seiten nach den allgemeinen Gesetzen verantwortlich. Nach §§ 8 bis 10 DDG sind wir als Diensteanbieter jedoch nicht verpflichtet, übermittelte oder gespeicherte fremde Informationen zu überwachen oder nach Umständen zu forschen, die auf eine rechtswidrige Tätigkeit hinweisen. Verpflichtungen zur Entfernung oder Sperrung der Nutzung von Informationen nach den allgemeinen Gesetzen bleiben hiervon unberührt. Eine diesbezügliche Haftung ist jedoch erst ab dem Zeitpunkt der Kenntnis einer konkreten Rechtsverletzung möglich. Bei Bekanntwerden von entsprechenden Rechtsverletzungen werden wir diese Inhalte umgehend entfernen.

### Haftung für Links

Unser Angebot enthält Links zu externen Websites Dritter, auf deren Inhalte wir keinen Einfluss haben. Deshalb können wir für diese fremden Inhalte auch keine Gewähr übernehmen. Für die Inhalte der verlinkten Seiten ist stets der jeweilige Anbieter oder Betreiber der Seiten verantwortlich. Die verlinkten Seiten wurden zum Zeitpunkt der Verlinkung auf mögliche Rechtsverstöße überprüft. Rechtswidrige Inhalte waren zum Zeitpunkt der Verlinkung nicht erkennbar. Eine permanente inhaltliche Kontrolle der verlinkten Seiten ist jedoch ohne konkrete Anhaltspunkte einer Rechtsverletzung nicht zumutbar. Bei Bekanntwerden von Rechtsverletzungen werden wir derartige Links umgehend entfernen.

### Urheberrecht

Die durch die Seitenbetreiber erstellten Inhalte und Werke auf diesen Seiten unterliegen dem deutschen Urheberrecht. Die Vervielfältigung, Bearbeitung, Verbreitung und jede Art der Verwertung außerhalb der Grenzen des Urheberrechtes bedürfen der schriftlichen Zustimmung des jeweiligen Autors bzw. Erstellers.
`;

const MBS_LEGAL_DATENSCHUTZ = `
## Datenschutz auf einen Blick

### Allgemeine Hinweise

Die folgenden Hinweise geben einen einfachen Überblick darüber, was mit Ihren personenbezogenen Daten passiert, wenn Sie diese Website besuchen. Personenbezogene Daten sind alle Daten, mit denen Sie persönlich identifiziert werden können. Ausführliche Informationen zum Thema Datenschutz entnehmen Sie der Datenschutzerklärung unter diesem Text.

### Datenerfassung auf dieser Website

### Wer ist verantwortlich für die Datenerfassung auf dieser Website?

Die Datenverarbeitung auf dieser Website erfolgt durch den Websitebetreiber, Munich Business Society e.V. Die Kontaktdaten können Sie dem Impressum dieser Website entnehmen.

### Wie erfassen wir Ihre Daten?

Ihre Daten werden zum einen dadurch erhoben, dass Sie uns diese mitteilen, etwa über das Kontaktformular, eine Mitgliedsbewerbung, die Beitrittserklärung, die Anmeldung zu einer Veranstaltung oder die Anmeldung zum Newsletter. Bei Veranstaltungen können außerdem Fotos und Videos entstehen. Andere Daten werden automatisch oder nach Ihrer Einwilligung beim Websitebesuch durch unsere IT-Systeme erfasst. Das sind vor allem technische Daten (z. B. Internetbrowser, Betriebssystem, Uhrzeit des Seitenaufrufs). Die Erfassung dieser Daten erfolgt automatisch, sobald Sie diese Website betreten.

### Wofür nutzen wir Ihre Daten?

Ein Teil der Daten wird erhoben, um eine fehlerfreie Bereitstellung der Website zu gewährleisten. Weitere Daten können zur Bearbeitung Ihrer Kontakt-, Mitglieds- oder Bewerbungsanfrage oder Ihrer Veranstaltungsanmeldung sowie zur anonymisierten, statistischen Analyse der Websitenutzung verwendet werden.

### Welche Rechte haben Sie bezüglich Ihrer Daten?

Sie haben jederzeit das Recht, unentgeltlich Auskunft über Herkunft, Empfänger und Zweck Ihrer gespeicherten personenbezogenen Daten zu erhalten. Sie haben außerdem ein Recht, die Berichtigung, Sperrung oder Löschung dieser Daten zu verlangen sowie ein Recht auf Einschränkung der Verarbeitung und ein Beschwerderecht bei der zuständigen Aufsichtsbehörde. Hierzu sowie zu weiteren Fragen zum Thema Datenschutz können Sie sich jederzeit unter der im Impressum angegebenen Adresse an uns wenden.

### Analyse-Tools und Tools von Drittanbietern

Diese Website nutzt Cloudflare Web Analytics zur anonymisierten, statistischen Auswertung der Websitenutzung. Das Tool setzt keine Cookies, speichert keine Kennungen auf Ihrem Gerät und erstellt keine individuellen Nutzerprofile. Einzelheiten finden Sie unten im Abschnitt „Cloudflare Web Analytics".

## Allgemeine Hinweise und Pflichtinformationen

### Datenschutz

Wir nehmen den Schutz Ihrer persönlichen Daten sehr ernst. Wir behandeln Ihre personenbezogenen Daten vertraulich und entsprechend der gesetzlichen Datenschutzvorschriften sowie dieser Datenschutzerklärung.

### Hinweis zur verantwortlichen Stelle

Die verantwortliche Stelle für die Datenverarbeitung auf dieser Website ist:

Munich Business Society e.V.
Asternstraße 3
82152 Krailling
Deutschland
E-Mail: munichbusinesssociety@gmail.com

Vertreten durch den Vorstand: Nicholas Porter (1. Vorsitzender), Martijn Mooren (2. Vorsitzender), Lennart Neumeier (Schatzmeister)

Verantwortliche Stelle ist die natürliche oder juristische Person, die allein oder gemeinsam mit anderen über die Zwecke und Mittel der Verarbeitung von personenbezogenen Daten entscheidet.

### Widerruf Ihrer Einwilligung zur Datenverarbeitung

Viele Datenverarbeitungsvorgänge sind nur mit Ihrer ausdrücklichen Einwilligung möglich (z. B. Newsletter-Anmeldung, Cookie-Einwilligung). Sie können eine bereits erteilte Einwilligung jederzeit widerrufen. Die Rechtmäßigkeit der bis zum Widerruf erfolgten Datenverarbeitung bleibt vom Widerruf unberührt.

### Widerspruchsrecht gegen die Datenerhebung in besonderen Fällen sowie gegen Direktwerbung (Art. 21 DSGVO)

Werden personenbezogene Daten auf Grundlage von Art. 6 Abs. 1 lit. e oder f DSGVO verarbeitet, haben Sie jederzeit das Recht, aus Gründen, die sich aus Ihrer besonderen Situation ergeben, gegen die Verarbeitung Widerspruch einzulegen. Werden Ihre personenbezogenen Daten verarbeitet, um Direktwerbung zu betreiben, so haben Sie das Recht, jederzeit Widerspruch gegen die Verarbeitung einzulegen, die sich auf diese Direktwerbung bezieht.

### Beschwerderecht bei der zuständigen Aufsichtsbehörde

Im Falle datenschutzrechtlicher Verstöße steht Ihnen ein Beschwerderecht bei der zuständigen Aufsichtsbehörde zu. Für Bayern zuständig ist das Bayerische Landesamt für Datenschutzaufsicht (BayLDA), Promenade 18, 91522 Ansbach.

### Recht auf Datenübertragbarkeit

Sie haben das Recht, Daten, die wir auf Grundlage Ihrer Einwilligung oder in Erfüllung eines Vertrags automatisiert verarbeiten, an sich oder an einen Dritten in einem gängigen, maschinenlesbaren Format aushändigen zu lassen (Art. 20 DSGVO).

### SSL- bzw. TLS-Verschlüsselung

Diese Seite nutzt aus Sicherheitsgründen und zum Schutz der Übertragung vertraulicher Inhalte eine SSL- bzw. TLS-Verschlüsselung. Eine verschlüsselte Verbindung erkennen Sie daran, dass die Adresszeile des Browsers von "http://" auf "https://" wechselt.

### Auskunft, Löschung und Berichtigung

Sie haben im Rahmen der geltenden gesetzlichen Bestimmungen jederzeit das Recht auf unentgeltliche Auskunft über Ihre gespeicherten personenbezogenen Daten, deren Herkunft und Empfänger und den Zweck der Datenverarbeitung und ggf. ein Recht auf Berichtigung oder Löschung dieser Daten.

### Recht auf Einschränkung der Verarbeitung

Sie haben das Recht, die Einschränkung der Verarbeitung Ihrer personenbezogenen Daten zu verlangen, u. a. wenn Sie die Richtigkeit der bei uns gespeicherten Daten bestreiten oder wenn Sie statt einer Löschung die Einschränkung der Verarbeitung verlangen.

### Widerspruch gegen Werbe-E-Mails

Der Nutzung von im Rahmen der Impressumspflicht veröffentlichten Kontaktdaten zur Übersendung von nicht ausdrücklich angeforderter Werbung und Informationsmaterialien wird hiermit widersprochen. Wir behalten uns ausdrücklich rechtliche Schritte im Falle der unverlangten Zusendung von Werbeinformationen vor, etwa durch Spam-E-Mails.

## Datenerfassung auf dieser Website

### Cookies und Speicherung auf Ihrem Endgerät

Diese Website setzt keine Cookies. Wenn Sie die Sprache der Website (Deutsch oder Englisch) umstellen, speichern wir diese Auswahl im lokalen Speicher Ihres Browsers (Local Storage), damit die Seite beim nächsten Aufruf in Ihrer Sprache erscheint. Dieser Eintrag enthält nur das Sprachkürzel, wird nicht an uns übertragen und kann jederzeit über die Einstellungen Ihres Browsers gelöscht werden. Die Speicherung ist für den von Ihnen ausdrücklich gewünschten Dienst unbedingt erforderlich (§ 25 Abs. 2 Nr. 2 TDDDG) und bedarf daher keiner Einwilligung. Das von uns eingesetzte Analysetool Cloudflare Web Analytics speichert ebenfalls nichts auf Ihrem Endgerät (siehe unten, „Cloudflare Web Analytics"). Ein Cookie-Banner ist deshalb nicht erforderlich.

### Hosting und Server-Log-Dateien

Diese Website wird über GitHub Pages bereitgestellt, einen Dienst der GitHub, Inc., 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, USA.

Bei jedem Aufruf unserer Website erfasst GitHub automatisch Informationen, die Ihr Browser übermittelt, insbesondere Ihre IP-Adresse, Datum und Uhrzeit des Abrufs, die aufgerufene Seite, Browsertyp und -version, das verwendete Betriebssystem und die Referrer-URL. Diese Daten sind technisch erforderlich, um Ihnen die Website anzuzeigen und ihre Sicherheit zu gewährleisten. Wir selbst haben keinen Zugriff auf diese Daten und führen sie nicht mit anderen Datenquellen zusammen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an der sicheren und fehlerfreien Bereitstellung der Website). Wie lange GitHub diese Daten speichert, richtet sich nach der Datenschutzerklärung von GitHub: https://docs.github.com/de/site-policy/privacy-policies/github-general-privacy-statement

Da GitHub seinen Sitz in den USA hat, werden dabei Daten in die USA übermittelt. Die Übermittlung stützt sich auf den Angemessenheitsbeschluss der EU-Kommission zum EU-US Data Privacy Framework, unter dem GitHub zertifiziert ist, sowie ergänzend auf die EU-Standardvertragsklauseln.

### Verarbeitung der Formulare auf dieser Website

Für das Bewerbungsformular, die Anmeldung zu Veranstaltungen, das Kontaktformular und die Newsletter-Anmeldung nutzen wir folgende Dienstleister. Mit ihnen bestehen Verträge zur Auftragsverarbeitung nach Art. 28 DSGVO; sie verarbeiten Ihre Daten nur nach unserer Weisung.

Cloudflare Workers und Cloudflare R2 (Cloudflare, Inc., 101 Townsend St, San Francisco, CA 94107, USA): Ihre Formulareingaben werden an einen bei Cloudflare betriebenen Server-Dienst übertragen, dort geprüft und an die unten genannten Dienste weitergeleitet. Dabei verarbeitet Cloudflare auch technische Verbindungsdaten, insbesondere Ihre IP-Adresse, den Zeitpunkt der Übertragung und Angaben zu Ihrem Browser. Das ist erforderlich, um die Formulare bereitzustellen und vor Missbrauch zu schützen. Rechtsgrundlage ist insoweit Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an der sicheren Bereitstellung der Formulare). Wir speichern Ihre IP-Adresse nicht zusammen mit Ihren Formulareingaben. Damit unser tägliches Kontingent an E-Mails nicht von Einzelnen aufgebraucht werden kann, zählen wir außerdem, wie viele automatische E-Mails wir an eine Adresse senden. Dazu speichern wir bei Cloudflare einen Prüfwert (SHA-256-Hash) Ihrer E-Mail-Adresse, nicht die Adresse selbst, zusammen mit dem Datum und der Anzahl. Diese Einträge löschen wir spätestens am folgenden Tag. Rechtsgrundlage ist ebenfalls Art. 6 Abs. 1 lit. f DSGVO. Dateien, die Sie mit einer Mitgliedsbewerbung hochladen (Lebenslauf, Immatrikulationsbescheinigung), werden im Speicherdienst Cloudflare R2 abgelegt. Sie sind nicht öffentlich abrufbar, sondern nur für den Vorstand zugänglich.

Google Sheets im Rahmen von Google Workspace (Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Irland): Die Inhalte der Formulare werden in Tabellen gespeichert, auf die nur der Vorstand Zugriff hat. Anmeldungen zu Veranstaltungen speichern wir in einer eigenen Tabelle. Bei Mitgliedsbewerbungen enthält die jeweilige Tabelle außerdem Verweise auf die hochgeladenen Dateien.

Resend (Plus Five Five, Inc., 2261 Market Street #5039, San Francisco, CA 94114, USA): Über diesen Dienst versenden wir eine Benachrichtigung über Ihre Eingabe an unser Vereinspostfach sowie eine automatische Eingangsbestätigung an die von Ihnen angegebene E-Mail-Adresse. Kopien dieser E-Mails können bei Resend gespeichert werden; die Benachrichtigung liegt außerdem in unserem Vereinspostfach. Nach einer Newsletter-Anmeldung versenden wir über Resend nur die Bestätigungs-E-Mail an die angegebene Adresse; eine Benachrichtigung an unser Vereinspostfach erfolgt nicht. Auch Zu- und Absagen zu Veranstaltungen versenden wir über Resend; sie werden aus unserer Tabelle heraus über den genannten Server-Dienst bei Cloudflare ausgelöst. Bei Anmeldungen zu Veranstaltungen enthält die Benachrichtigung nur die Veranstaltung, Ihren Namen und einen Link zur Tabelle.

Unser Vereinspostfach wird ebenfalls über Google Workspace geführt (Google Ireland Limited, Anschrift wie oben).

Bei Cloudflare, Google und Resend kann eine Übermittlung von Daten in die USA nicht ausgeschlossen werden. Sie stützt sich auf den Angemessenheitsbeschluss der EU-Kommission zum EU-US Data Privacy Framework, unter dem alle drei Anbieter zertifiziert sind, sowie ergänzend auf die EU-Standardvertragsklauseln.

Zum Schutz vor automatisierten Spam-Einsendungen enthalten die Formulare ein für Menschen unsichtbares Feld und eine Zeitprüfung. Dafür werden keine zusätzlichen Daten über Sie erhoben und keine Dienste Dritter (etwa reCAPTCHA) eingebunden.

### Kontaktformular

Wenn Sie uns über das Kontaktformular schreiben, verarbeiten wir Ihren Namen, Ihre E-Mail-Adresse, die von Ihnen gewählte Angabe „Ich bin …" und Ihre Nachricht, um Ihre Anfrage zu beantworten und für mögliche Anschlussfragen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO, soweit Ihre Anfrage mit einer Mitgliedschaft oder einer Zusammenarbeit zusammenhängt, und im Übrigen Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an der Beantwortung von Anfragen). Wir löschen die Daten, sobald Ihre Anfrage abschließend bearbeitet ist, spätestens 12 Monate nach dem letzten Kontakt, sofern keine gesetzlichen Aufbewahrungspflichten entgegenstehen.

### Anfrage per E-Mail oder Telefon

Wenn Sie uns per E-Mail oder Telefon kontaktieren, verarbeiten wir Ihre Anfrage einschließlich der dabei mitgeteilten personenbezogenen Daten zur Bearbeitung Ihres Anliegens. Rechtsgrundlage und Speicherdauer entsprechen denen beim Kontaktformular.

### Mitgliedsbewerbung

Wenn Sie sich über unser Bewerbungsformular um eine Mitgliedschaft bewerben, verarbeiten wir die von Ihnen angegebenen Daten: Vor- und Nachname, E-Mail-Adresse, Hochschule, Studienniveau, Studiengang, bevorzugte Sprache, Ihre Motivation und Ihre fachlichen Interessen sowie Ihren Lebenslauf und Ihre Immatrikulationsbescheinigung. Wir nutzen diese Daten, um Ihre Bewerbung zu prüfen, Sie zu einem Kennenlerngespräch einzuladen und über die Aufnahme zu entscheiden. Wenn Sie in Ihrer Bewerbung Interesse an einer Rolle im Verein angeben, verwenden wir die Angaben auch für diese Auswahl.

Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Maßnahmen zur Anbahnung der Mitgliedschaft auf Ihre Anfrage). Werden Sie aufgenommen, gelten die Angaben im Abschnitt „Mitgliederverwaltung". Kommt keine Mitgliedschaft zustande, löschen wir Ihre Angaben und hochgeladenen Dateien spätestens 6 Monate nach Abschluss des Auswahlverfahrens.

### Anmeldung zu Veranstaltungen

Wenn Sie sich über unsere Website zu einer Veranstaltung anmelden, verarbeiten wir die Veranstaltung, für die Sie sich anmelden, Ihren Vor- und Nachnamen, Ihre E-Mail-Adresse, Ihre Angabe, ob Sie Mitglied oder Gast sind, Hochschule, Studienniveau, Studiengang und Fachsemester sowie, falls angegeben, Ihre Telefonnummer.

Die Angabe Ihrer Telefonnummer ist freiwillig. Die übrigen Angaben sind weder gesetzlich noch vertraglich vorgeschrieben. Ohne sie können wir Ihre Anmeldung aber nicht bearbeiten.

Wir nutzen Ihren Namen, Ihre E-Mail-Adresse und Ihre Angabe zur Mitgliedschaft, um Ihre Anmeldung zu prüfen, Plätze zu vergeben und Sie über die Veranstaltung zu informieren. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO. Wenn Sie Ihre Telefonnummer angeben, nutzen wir sie nur, um Sie bei kurzfristigen Änderungen zu erreichen. Die Angaben zu Ihrem Studium nutzen wir, um die Veranstaltung zu planen und Gruppen zusammenzustellen. Rechtsgrundlage ist jeweils Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an der Planung und Durchführung unserer Veranstaltungen).

Außerdem speichern wir den Zeitpunkt Ihrer Anmeldung, die dabei verwendete Sprache, eine zufällig erzeugte Anmelde-ID, den Status Ihrer Anmeldung und den Zeitpunkt der letzten Zu- oder Absage. So können wir Ihnen die Zu- oder Absage in der richtigen Sprache und nicht versehentlich doppelt schicken. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO.

Wir löschen die Anmeldedaten spätestens 6 Monate nach der Veranstaltung, sofern keine gesetzlichen Aufbewahrungspflichten entgegenstehen.

### Mitgliederverwaltung

Wenn Sie Mitglied bei Munich Business Society e.V. werden, verarbeiten wir die Angaben aus Ihrer Beitrittserklärung und dem Aufnahmeverfahren (Vor- und Nachname, Geburtsdatum, Kontaktdaten, Hochschule, Studiengang, Semester, voraussichtliches Studienende und ggf. weitere in der Satzung vorgesehene Angaben) zur Begründung und Durchführung der Mitgliedschaft. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO in Verbindung mit der Vereinssatzung sowie, soweit gesetzlich vorgeschrieben, Art. 6 Abs. 1 lit. c DSGVO. Die Mitgliedsdaten speichern wir in Google Workspace (Google Ireland Limited, Anschrift wie oben); Zugriff hat nur der Vorstand. Ihre Bewerbungsangaben und die mit der Bewerbung hochgeladenen Dateien (Lebenslauf, Immatrikulationsbescheinigung) bewahren wir nach der Aufnahme ebenfalls für die Dauer der Mitgliedschaft auf; die Dateien liegen dabei weiterhin bei Cloudflare R2 (siehe „Verarbeitung der Formulare auf dieser Website"). Die Daten werden für die Dauer der Mitgliedschaft gespeichert und danach gelöscht, soweit keine gesetzlichen Aufbewahrungsfristen (z. B. nach § 147 AO) entgegenstehen.

### Messenger-Gruppen

Mit Ihrer Einwilligung nutzen wir Ihre Mobilnummer, um Sie in interne Mitgliedergruppen bei WhatsApp (WhatsApp Ireland Limited) aufzunehmen. Ihre Nummer und Ihr Profilname sind dort für die anderen Gruppenmitglieder sichtbar. Eine Übermittlung von Daten in die USA ist dabei nicht ausgeschlossen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. a DSGVO. Die Teilnahme ist freiwillig: Alle Vereinsinformationen erhalten Mitglieder auch per E-Mail. Sie können die Einwilligung jederzeit widerrufen; wir entfernen Sie dann aus den Gruppen.

### Fotos und Videos bei Veranstaltungen

Bei unseren Veranstaltungen fertigen wir Fotos und Videos an, um über die Vereinsarbeit zu berichten. Aufnahmen, auf denen Personen erkennbar sind, veröffentlichen wir auf unserer Website sowie auf Instagram und LinkedIn nur mit Einwilligung (Art. 6 Abs. 1 lit. a DSGVO). Auf diesen Plattformen sind die Inhalte öffentlich abrufbar und werden von den Betreibern nach deren eigenen Bedingungen verarbeitet. Nach einem Widerruf veröffentlichen wir keine neuen Aufnahmen mehr und entfernen bereits veröffentlichte Beiträge, soweit uns das möglich ist.

## Newsletter

Wenn Sie sich für unseren Newsletter anmelden, schicken wir Ihnen zuerst eine E-Mail mit einem Bestätigungslink (Double-Opt-in-Verfahren). Erst wenn Sie auf der verlinkten Seite auf „Anmeldung bestätigen" klicken, nehmen wir Ihre Adresse in die Verteilerliste auf. So stellen wir sicher, dass sich niemand mit einer fremden E-Mail-Adresse anmeldet. Der Link ist 48 Stunden gültig. Bestätigen Sie nicht, speichern wir Ihre Adresse nicht in unserer Verteilerliste; sie ist dann nur in der Bestätigungs-E-Mail und im Versandprotokoll von Resend enthalten (ein angegebener Name nur im Bestätigungslink dieser E-Mail).

Mit der Bestätigung speichern wir Ihre E-Mail-Adresse, den Zeitpunkt der Anmeldung, den Zeitpunkt der Bestätigung, die Sprache, in der Sie sich angemeldet haben, die Fassung des Einwilligungstexts, dem Sie zugestimmt haben, einen Prüfwert (Hash) Ihrer E-Mail-Adresse und, falls Sie ihn angeben, Ihren Namen. Die Angabe des Namens ist freiwillig; wir nutzen ihn, um Sie im Newsletter persönlich anzusprechen. Diese Angaben dienen als Nachweis Ihrer Einwilligung. Wir nutzen Ihre Adresse, um Sie über neue Veranstaltungen und Bewerbungsphasen zu informieren. Rechtsgrundlage ist Ihre Einwilligung (Art. 6 Abs. 1 lit. a DSGVO). Die Anmeldung und der Nachweis Ihrer Einwilligung werden über die im Abschnitt „Verarbeitung der Formulare auf dieser Website" genannten Dienste verarbeitet. Die Bestätigungs-E-Mail und den Newsletter versenden wir über Resend (Plus Five Five, Inc., Anschrift wie oben).

Sie können Ihre Einwilligung jederzeit mit Wirkung für die Zukunft widerrufen, über den Abmeldelink in jeder Newsletter-E-Mail oder mit einer kurzen Nachricht an munichbusinesssociety@gmail.com. Nach Ihrer Abmeldung löschen wir Ihre E-Mail-Adresse und die übrigen Angaben zu Ihrer Anmeldung aus der Verteilerliste. Damit wir Ihre Abmeldung auch später beachten können, speichern wir das Datum der Abmeldung zusammen mit einem Prüfwert (SHA-256-Hash) Ihrer E-Mail-Adresse, nicht mit der Adresse selbst, in einer Sperrliste. Der Prüfwert ist pseudonym: Wer Ihre Adresse kennt, kann ihn nachrechnen; aus dem Prüfwert allein lässt sich Ihre Adresse nicht ablesen. Rechtsgrundlage ist unser berechtigtes Interesse, Ihren Widerruf zu beachten (Art. 6 Abs. 1 lit. f DSGVO). Den Eintrag in der Sperrliste löschen wir ein Jahr nach Ihrer Abmeldung. Melden Sie sich später erneut an und bestätigen die Anmeldung, gilt das als neue Einwilligung.

## Soziale Medien

### Links zu Instagram und LinkedIn

Auf unserer Website verlinken wir auf unsere Profile bei Instagram und LinkedIn. Es handelt sich um einfache Links, nicht um eingebettete Plugins. Beim Aufruf unserer Seite werden keine Daten an Instagram oder LinkedIn übertragen. Erst wenn Sie auf einen Link klicken, gelangen Sie zur jeweiligen Plattform. Dort gelten die Datenschutzerklärungen von Meta Platforms Ireland Limited (Instagram) bzw. der LinkedIn Ireland Unlimited Company.

## Analyse-Tools und Werbung

### Cloudflare Web Analytics

Wir setzen auf dieser Website Cloudflare Web Analytics ein, einen Dienst der Cloudflare, Inc., 101 Townsend St, San Francisco, CA 94107, USA. Das Tool wertet den Websitebesuch ausschließlich aggregiert und statistisch aus (u. a. Seitenaufrufe, Verweisquelle, Land, Browser- und Gerätetyp). Dafür werden weder Cookies noch Local Storage noch sonstige auf Ihrem Gerät gespeicherte Kennungen verwendet; es werden keine individuellen Nutzerprofile erstellt und keine Besucher über mehrere Websites hinweg wiedererkannt.

Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an einer datensparsamen, anonymisierten Analyse der Websitenutzung). Da keine personenbezogene Profilbildung stattfindet, ist hierfür keine Einwilligung erforderlich.

Da Cloudflare seinen Sitz in den USA hat, ist eine Übermittlung von Daten in die USA nicht ausgeschlossen. Sie stützt sich auf den Angemessenheitsbeschluss der EU-Kommission zum EU-US Data Privacy Framework, unter dem Cloudflare zertifiziert ist, sowie ergänzend auf die EU-Standardvertragsklauseln aus dem Data Processing Addendum von Cloudflare.

### etracker

Wir setzen außer Cloudflare Web Analytics keine weiteren Analyse- oder Tracking-Tools ein, insbesondere kein etracker.

### Google AdSense

Wir schalten auf dieser Website keine Werbung Dritter und setzen kein Google AdSense ein.

## Schriftarten

Die auf dieser Website verwendeten Schriftarten werden lokal von unserem eigenen Webspace geladen. Beim Aufruf der Seite wird keine Verbindung zu Servern von Google oder anderen Schriftanbietern hergestellt.

## Disclaimer

Die auf dieser Website sowie im Rahmen von Veranstaltungen von Munich Business Society e.V. bereitgestellten Inhalte, einschließlich der Beiträge externer Gastredner:innen bei Guest-Speaker-Formaten und Case Nights, dienen ausschließlich der Information und dem Erfahrungsaustausch. Sie stellen keine rechtliche, steuerliche, finanzielle oder sonstige professionelle Beratung dar und begründen keinen Anspruch auf bestimmte Ergebnisse, insbesondere nicht auf eine Anstellung, ein Praktikum oder einen sonstigen wirtschaftlichen Erfolg. Meinungsäußerungen von Gastredner:innen und Partnerunternehmen geben deren eigene Auffassung wieder und nicht notwendigerweise die des Vereins.
`;

window.MBS_CONTENT = {

  /* ═══════════════════════════ ENGLISH ═══════════════════════════ */
  en: {
    label: 'EN',
    dir: 'ltr',
    locale: 'en-GB',
    brand: {
      name: 'Isar Case Club', short: 'ICC', domain: MBS_DOMAIN,
      tagline: 'The case club for every Munich university.',
      metaDescription: "Munich's first cross-university case club.",
      footerDescriptor: 'ICC, the free cross-university case club for students in Munich.'
    },
    nav: [
      { id: 'home', label: 'Home' },
      { id: 'about', label: 'About' },
      { id: 'calendar', label: 'Events' },
      { id: 'team', label: 'Team' },
      { id: 'membership', label: 'Membership' },
      { id: 'companies', label: 'For Companies' },
      { id: 'contact', label: 'Contact' }
    ],
    ui: {
      join: 'Apply', apply: 'Apply for membership →', aboutArrow: "About us →", menuOpen: 'Open menu', menuClose: 'Close menu',
      skip: 'Skip to content', home: 'Isar Case Club, home', langLabel: 'Language',
      dialog: { about: 'About this event', expect: 'What to expect', who: "Who's it for?",
        cta: 'Register now →', close: 'Close dialog',
        full: 'Fully booked', closed: 'Registration closed', members: 'Members only' },
      inPrep: 'in preparation',
      social: [
        { label: 'LinkedIn', icon: 'linkedin', href: 'https://www.linkedin.com/company/munichbusinesssociety' },
        { label: 'Instagram', icon: 'instagram', href: 'https://www.instagram.com/munichbusinesssociety/' },
        { label: 'Email us', icon: 'mail', href: 'mailto:munichbusinesssociety@gmail.com' }
      ],
      footerCols: [
        { title: 'ICC', items: [
          { label: 'About', to: 'about' }, { label: 'Team', to: 'team' } ] },
        { title: 'Get involved', items: [
          { label: 'Membership', to: 'membership' }, { label: 'Events', to: 'calendar' },
          { label: 'Contact', to: 'contact' } ] },
        { title: 'Companies', items: [
          { label: 'For Companies', to: 'companies' } ] },
        { title: 'Legal', items: [
          { label: 'Imprint', to: 'impressum' }, { label: 'Privacy policy', to: 'datenschutz' } ] }
      ],
      newsletter: {
        h: "We'll email you when the next event is set",
        body: 'One short email as soon as the next date is confirmed, so you never miss an event. Plus news on application phases. Unsubscribe at any time.',
        namePlaceholder: 'Your name (optional)', srName: 'Your name (optional)',
        placeholder: 'Your email', srEmail: 'Your email', btn: 'Keep me posted', sending: 'Sending…',
        done: 'Almost done. Check your inbox and click the link in the email to confirm your signup. The link works for 48 hours.',
        err: 'Please enter a valid email address.',
        consent: "I've read the ", consentLink: 'privacy policy', consentEnd: ' and agree to receive the newsletter. I can unsubscribe at any time.',
        errConsent: 'Please agree to the privacy policy to sign up.',
        sendError: 'Something went wrong. Please email us directly at munichbusinesssociety@gmail.com instead.',
        rateLimited: 'Too many attempts in a short time. Please wait a minute and try again.',
        dailyLimit: "We can't send any more emails today. Please try again tomorrow.",
        outdated: 'This page is out of date. Please reload it and try again.'
      },
      copyright: '© 2026 ICC · Isar Case Club is a format of Munich Business Society e.V.'
    },
    title: { home: "Munich's first cross-university case club", about: 'About', network: 'The Network',
      whatwedo: 'What We Do', calendar: 'Events', membership: 'Membership', companies: 'For Companies', team: 'Team',
      join: 'Apply for membership', register: 'Event registration', contact: 'Contact', impressum: 'Impressum', datenschutz: 'Datenschutzerklärung',
      newsletter: 'Newsletter', unsubscribe: 'Unsubscribe from the newsletter' },

    legal: { impressum: MBS_LEGAL_IMPRESSUM, impressumSubtitle: MBS_LEGAL_IMPRESSUM_SUBTITLE,
      datenschutz: MBS_LEGAL_DATENSCHUTZ },

    /* /newsletter/ (confirm a signup) and /newsletter/unsubscribe/, see
       screens/NewsletterScreen.jsx and worker/src/newsletter.js. */
    newsletterPage: {
      label: 'Newsletter',
      confirmTitle: 'Confirm your newsletter signup',
      confirmText: 'Click the button to confirm that you want to receive the Isar Case Club newsletter at this address:',
      confirmBtn: 'Confirm signup', confirming: 'Confirming…',
      confirmedTitle: "You're on the list",
      confirmedText: "Thanks for confirming. We'll email you as soon as the next event is set. You can unsubscribe at any time.",
      alreadyText: 'This address is already confirmed. There is nothing else to do.',
      unsubTitle: 'Unsubscribe from the newsletter',
      unsubText: 'Click the button to stop receiving the Isar Case Club newsletter at this address:',
      unsubBtn: 'Unsubscribe', unsubscribing: 'Unsubscribing…',
      unsubDoneTitle: "You're unsubscribed",
      unsubDoneText: "We've received your request and will remove your address from the newsletter list. If you change your mind, you can sign up again at any time in the footer of any page.",
      errMissing: 'This page needs the link from your email. Please open the link from the email again.',
      errInvalid: "This link isn't valid. It may have been cut off when it was copied. Please open the link from the email again.",
      errExpired: 'This link has expired. Confirmation links work for 48 hours. Please sign up again in the footer of any page.',
      errVersion: 'This link belongs to an older version of our signup form. Please sign up again in the footer of any page.',
      errUnsubscribed: 'This address was unsubscribed after this link was sent, so the link no longer works. To get the newsletter again, please sign up again in the footer of any page.',
      errRateLimited: 'Too many attempts in a short time. Please wait a minute and try again.',
      errSend: 'Something went wrong. Please try again in a minute, or email us at munichbusinesssociety@gmail.com.',
      privacyNote: 'How we handle your data is explained in our ', privacyLink: 'privacy policy', privacyEnd: '.'
    },

    pillars: [
      { icon: 'users', title: 'Network', tag: "Meet people you'd never sit next to.",
        text: 'Your degree gives you one lecture hall. We give you the whole city: students from every Munich university, plus alumni and professionals who are already where you want to be.' },
      { icon: 'trending', title: 'Growth', tag: "Learn what the seminar room doesn't teach.",
        text: 'Case Nights, partner workshops, Skillnights and leadership roles inside the club, all free. You practise what will count in your first job.' },
      { icon: 'target', title: 'Exposure', tag: 'Get seen where it counts.',
        text: 'Company evenings, case competitions and partner projects put you in front of recruiters and founders as a person, not a PDF in a stack of applications.' }
    ],
    values: [
      { icon: 'users', title: 'Community', text: "We open doors for each other. No cliques, no price tag, and no one member's university ranked above another's." },
      { icon: 'rocket', title: 'Ambition', text: 'We take our own development seriously and expect the same from each other.' },
      { icon: 'scale', title: 'Ownership', text: 'You own what you sign up for: a Case Night, a project, a role. Nobody chases you to follow through, and nobody else will do it for you.' }
    ],
    formats: [
      { icon: 'target', title: 'Case Night',
        text: 'Our core format. As a team you take on a business case: understand the problem, structure it, run the analysis and pitch your recommendation, all in 90 to 120 minutes. Feedback comes straight after.' },
      { icon: 'trophy', title: 'Case Competition',
        text: 'Our own cross-university competition: a preliminary round in teams, then a final in front of a jury of practitioners. If you stick with the Case Nights, you can also apply for our Competition Team and represent us at external competitions.' },
      { icon: 'building', title: 'Events & Workshops with Partners',
        text: 'A partner company brings a real case or runs a workshop from its own business, and shows you how the work is actually done there.' },
      { icon: 'mic', title: 'Guest Speaker',
        text: 'A talk from someone worth listening to, on a business topic, a specific skill, or their career path and what work looks like in their industry, with real time for questions after.' },
      { icon: 'bolt', title: 'Skillnight',
        text: 'Two hours on one skill you need to crack a case: structuring a problem, market sizing, Excel, storytelling, the stuff nobody teaches in a lecture hall.' },
      { icon: 'users', title: 'Networking Nights & Stammtisch',
        text: 'Evenings for meeting people across universities, plus a relaxed, regular get-together between Case Nights. No pitch, no programme, just good conversation.' }
    ],
    events: mbsEvents('en'),
    universities: MBS_UNIVERSITIES.concat(['Other university in Munich']),

    home: {
      heroLead: 'Case nights, workshops and partner events for students from every Munich university. Always free.',
      whyIntro: "Whichever university you study at, you can join, and it costs nothing. Apply for membership, or, if you'd like to come to an event first, register for it directly on our website. We believe anyone who can crack a case can make sense of almost any problem, whether it shows up in an interview, in a first job or when facing your next big decision.",
      seeEvents: "See what's coming up", howJoin: 'How joining works',
      whyLabel: 'Why we exist', whyTitle: 'The first cross-university case club for all of Munich',
      whyP1: "Every Munich university has strong people and its own bubble. Most case-solving and networking clubs are tied to a single university, showing one university's talent, not the whole city's. So students only ever meet their own seminar group. Good formats exist, but they tend to cost money, filter early, or cover just one narrow field.",
      whyP2: "ICC exists to close that gap: one free, cross-university case club with a broad focus on real business problems. We're deliberately not owned by one university. Whichever lecture hall you sit in, you apply on the same terms, and it never costs anything.",
      pillarsLabel: 'What you get', pillarsTitle: 'What you get out of it',
      caseTitle: 'What is a case?',
      caseText: "A case is a real or realistic question from a company. You work on it as a team, develop a solution and present it briefly at the end. You don't need any prior knowledge, just curiosity, analytical thinking and an appetite for working through problems together.",
      caseStepsLabel: 'How a case works',
      caseSteps: ['Understand the problem', 'Structure', 'Analyse', 'Pitch your recommendation'],
      formatsLabel: 'What we do', formatsTitle: 'Our six formats',
      formatsText: "Case Nights, plus Case Competitions, Events & Workshops with Partners, Guest Speakers, Skillnights and the social formats that hold the community together. Everything is free.",
      formatsLink: 'See the full programme →',
      studentH: 'Two ways to get involved, both free', studentText: 'Apply for membership: free for students from every Munich university, with a short application and interview. Or come to an event first and register for it directly.',
      eventsBtn: 'To the events →',
      companyH: "Looking for direct access to Munich's talent?", companyText: "We connect companies with business talent from every Munich university, through Case Nights, workshops and partner projects. Tell us what you have in mind and we'll find the right format together.",
      partnerBtn: 'Learn more →', companyContactBtn: 'Get in touch →'
    },
    about: {
      subtitle: 'One case club for all of Munich: student-run, free, every campus.',
      whoLabel: 'Who we are', whoTitle: 'One case club for all of Munich',
      whoDesc: 'Isar Case Club is a student-run case club that connects business-minded students across every university in Munich. We were founded by students who kept running into the same problem: the most interesting people in this city were always one campus away.',
      storyLabel: 'Our story', storyTitle: 'We started the club we were looking for',
      storyP1: "ICC started with three students, Nicholas, Martijn and Lennart, and a simple observation. Munich has students spread across many universities, but every university has its own initiatives, each covering only a single field, and almost none of them talk to each other.",
      storyP2: 'So we started it ourselves: a free, cross-university club with no home campus. Anyone in Munich can apply on the same terms, whether they study business, economics, management, or something else entirely and are heading into business anyway.',
      diffLabel: 'What makes us different', diffTitle: 'Open to every university from day one',
      different: [
        { icon: 'globe', title: 'Not an offshoot of one university', text: "Most student business clubs are an extension of one university. We're one club for all of them." },
        { icon: 'building', title: 'Built for all of Munich', text: "Our partners, speakers and venues come from Munich's business world, not from one faculty's alumni list." },
        { icon: 'briefcase', title: 'Roles with real responsibility', text: 'Become a Case Coach or Campus Lead, run a format or own a partnership. Real responsibility that belongs on your CV, with a reference.' },
        { icon: 'bulb', title: 'Real business questions', text: "Case Competitions and partner workshops built on real business questions, presented to the leadership of the company that set them." }
      ],
      valuesLabel: 'Our values', valuesTitle: 'What we stand for',
      orgLabel: "How we're organised", orgTitle: 'Run by students, built to last',
      orgText: "ICC runs on six teams. Programme & Education plans the semester's formats, socials and the business questions behind them. External Affairs looks after company contacts and new partners. Members & Growth handles membership, onboarding and campus representatives. Brand & Communication runs the website and channels. Finance & Legal looks after the money and the legal side. Operations & Infrastructure keeps the tools and infrastructure running. Every team is led by students, alongside their degrees.",
      meetTeam: 'Meet the team →'
    },
    calendarPage: {
      subtitle: 'Every Case Night, Skillnight and company evening, in one place.',
      calLabel: 'Calendar', calTitle: 'This month',
      weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      prevMonth: 'Previous month', nextMonth: 'Next month', noEvents: 'No events this month.',
      label: 'Upcoming', title: "What's on",
      empty: 'Nothing on the calendar yet. The first events are being scheduled now, check back soon or join the list to hear first.',
      emptyTitle: 'The first events are being planned',
      emptyText: 'Dates appear here as soon as they’re confirmed. Subscribe to the newsletter to hear first, or get in touch if you have a question.',
      notifyBtn: 'Notify me →', contactBtn: 'Get in touch →',
      nextLabel: 'Next event', details: 'Details & registration →', detailsOnly: 'Event details →', quick: 'Quick view',
      today: 'Today', inDays: n => n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : 'In ' + n + ' days',
      moreLabel: 'Also coming up', moreTitle: 'More dates', pastLabel: 'Past events'
    },
    network: {
      subtitle: "Isar Case Club isn't attached to a university. It's attached to a city.",
      introLabel: 'Every campus. One room.', introTitle: 'A network is worth the doors it opens',
      introDesc: "ICC isn't attached to a university. It's attached to a city. That single decision changes what membership is worth, because the value of a network is the number of doors it opens that you couldn't have opened yourself.",
      whoLabel: "Who's in the network", whoTitle: 'Four groups, one room',
      who: [
        { icon: 'users', title: 'Students, from any Munich university', text: 'Public universities, universities of applied sciences, private schools. Bachelor, master, exchange semester. Business degrees and everyone else heading into business.' },
        { icon: 'trending', title: 'Alumni and young professionals', text: "Members who've graduated stay in the network, consulting, finance, tech, industry, their own companies." },
        { icon: 'building', title: 'Partner companies', text: 'Employers hiring in Munich, from DAX names to the startups nobody has heard of yet.' },
        { icon: 'mic', title: 'Speakers and mentors', text: 'Founders, investors and operators who come in for a format and often stay in touch.' }
      ],
      uniLabel: 'Universities represented', uniTitle: 'Listed alphabetically. No ranking, ever',
      uniDesc: "Members' universities, in plain text and A–Z. Any other order would read as a hierarchy, and the whole point is that there isn't one.",
      uniNote: "Placeholder list. Replace with every university currently represented in the membership. If a member's university isn't listed yet, they'd be the first.",
      worksLabel: 'How the network works', worksTitle: 'One membership, four moves',
      steps: [
        { n: '1', title: 'Join from wherever you study', text: 'One sign-up, one membership, no campus requirement.' },
        { n: '2', title: 'Show up', text: 'Events run across the semester at venues throughout the city, not on one campus.' },
        { n: '3', title: 'Contribute', text: 'Take a role, run a format, join a project team. This is where the network stops being a mailing list.' },
        { n: '4', title: 'Stay', text: "Graduating doesn't end your membership. It moves you to the other side of it." }
      ],
      repH: 'Be the first Isar Case Club voice at your university',
      repText: "Every university in Munich should have someone in the network who makes it visible there. Campus representatives run local outreach, bring people to events and sit in on the programme planning. It's a real role with a real title, and we're actively looking for people to fill it.",
      repBtn: 'Represent your university →'
    },
    whatwedo: {
      subtitle: 'Six formats. One semester. All of Munich.',
      formatsLabel: 'The formats', formatsTitle: 'Widen your network, grow a skill, or get noticed',
      formatsDesc: 'Each one widens your network, grows a skill or gets you noticed, and all of them are free. Not a member yet but want to come to one? Register directly for the event.',
      projLabel: 'Partner projects', projTitle: 'Sometimes a company gives us a real problem',
      projText: 'Companies can get involved with us as a case workshop, a partner project, a speaker host or a Skillnight host. A case workshop brings a real business question straight to our students. A partner project is a small member team working on a defined question and presenting to the company at the end.',
      projLink: 'Companies, set up a project →',
      projCard: "Case workshop, partner project, speaker host or Skillnight host, depending on what you want to achieve together.",
      progLabel: 'Programme', progTitle: 'Coming up this semester',
      progEmpty: "Our first event is coming soon. Details will land here shortly. Get on the list and we'll email you the moment it's confirmed.",
      progNote: '',
      recapLabel: 'Event recaps', recapTitle: 'Catch up on Instagram',
      recapText: "Once we're up and running, we'll share highlights on Instagram. Follow us to stay in the loop."
    },
    membership: {
      subtitle: "Free. Every campus. Apply in a few minutes, then we'll get to know each other in a short conversation. Or come along to one of our public events to find out more about us.",
      whoLabel: 'Who can join', whoTitle: 'Apply from any university in Munich',
      whoDesc: 'If you study in Munich, you can apply, and membership is free. We review every application and let you know our decision. We don’t filter by university, by grade average, or by whether your programme has “business” in the title. We look for talent, curiosity and commitment.',
      canJoin: [
        'Enrolled at any university or university of applied sciences in the Munich area.',
        'Any degree level, bachelor, master, MBA, exchange semester, doctorate.',
        'Any subject. You don’t need to study business to be heading into it.',
        'Comfortable in English or German. Our events run in both; we speak whatever fits.'
      ],
      getLabel: 'What you get', getTitle: 'What membership gives you',
      get: [
        { icon: 'star', title: 'Access to every format', text: 'Every Case Night, Skillnight, partner event and the rest of the programme, from day one.' },
        { icon: 'users', title: 'A network across every Munich university', text: 'And, as the club grows, alumni working in consulting, finance, tech and industry.' },
        { icon: 'briefcase', title: 'A role, if you want one', text: 'Become a Case Coach or Campus Lead, run a format, own a partnership. Real responsibility that belongs on your CV, with a reference.' },
        { icon: 'trophy', title: 'Hands-on experience', text: 'Real cases at every Case Night and in every Case Competition.' },
        { icon: 'globe', title: 'Inspiring community', text: 'People who challenge you, support you, and stay connected for years.' }
      ],
      processLabel: 'How you join', processTitle: 'From application to full member',
      process: [
        { title: 'Meet us first, if you like', text: "Want to see what we're like before you apply? Register for an event on our website and come along as a guest. Already sure? Then apply online straight away. The form only takes a few minutes if you have your CV and certificate of enrollment ready. We'll also ask for your details, your degree, the subject areas you're interested in and what you're hoping to get out of Isar Case Club." },
        { title: 'Interview', text: "Relaxed, to get to know each other. We want to hear about you, your degree and why ICC, and you can ask us anything about the club. You don't need to prepare a case." },
        { title: 'Admission decision', text: "After the interviews we decide together and let everyone know, whether it's a yes or a no." },
        { title: 'Full member right away', text: "Once you're in, you're a full member from day one: every format is open to you, you get to know the other members, and you can take on a role if you want one. No fee, and a vote at the next general meeting." }
      ],
      expectLabel: 'What we expect', expectTitle: 'Show up. Contribute. Behave well',
      expectText: "Show up to a few things a semester. Contribute something at some point, an idea, an evening, a contact, a project. Treat everyone the way you'd want to be treated. One of them might be hiring you in a few years.",
      feeLabel: 'The cost', feeValue: '0 €', feePer: 'always, for students',
      feeText: "Membership is free and always will be. We're funded by sponsors, partners and in-kind support, not by charging the students we're here for.",
      ctaH: 'Ready to apply?', ctaText: "It takes a few minutes and costs nothing. We review every application and you'll hear back within a few days.",
      faqLabel: 'Still deciding?', faqTitle: 'Questions students ask before joining',
      faqItems: [
        { q: 'What does it cost?', a: "Nothing. Membership is 100% free. We review every application and let you know our decision. We're funded by sponsors and partners, not by charging students." },
        { q: 'How much time does it take?', a: 'As much as you give it. The minimum is showing up to a few events a semester. Members who take a role typically spend two to four hours a week on it.' },
        { q: "I don't study a business-related subject. Can I still join?", a: "Yes. We want students from engineering, law, computer science and every other subject who are heading into business. What matters is that you're serious about it." },
        { q: "I'm here for one exchange semester. Is it worth joining?", a: 'Yes, absolutely. It costs nothing, and the network stays with you when you leave the city.' },
        { q: 'What is a case?', a: "A case is a real or realistic question from a company. You work on it as a team, develop a solution and present it briefly at the end. You don't need any prior knowledge, just curiosity, analytical thinking and an appetite for working through problems together." }
      ]
    },
    companies: {
      subtitle: 'Reach every Munich university through one conversation.',
      whyLabel: 'Why work with the Isar Case Club', whyTitle: 'Talent from every Munich university',
      whyDesc: 'ICC is built and run entirely by students, volunteering their time, free for every student at every Munich university. Your support, as a sponsor, partner or through in-kind contributions, makes that possible, and puts you in front of driven young talent.',
      packBtn: 'Get the partner pack →', callBtn: 'Book a call',
      whyGridLabel: 'The value', whyGridTitle: 'What you get out of it',
      why: [
        { icon: 'target', title: 'Direct access to top talent', text: 'Meet engaged, capable students before the regular application season opens, a case competition shows you how people think, present and work in a team, in real time.' },
        { icon: 'bulb', title: 'New ideas for your real questions', text: 'Students from different disciplines bring independent perspectives to your current challenges, from market entry and marketing to sustainability.' },
        { icon: 'scale', title: 'Support that goes where it should', text: 'As a non-profit association, we put every contribution entirely into educational formats. That keeps ICC free for every student.' }
      ],
      waysLabel: 'Ways to work together', waysTitle: 'Four ways to work together',
      ways: [
        { icon: 'mic', title: 'Speaker Events', text: 'Your expertise, our audience. You run a Guest Speaker session, Skillnight or company evening with us, reaching engaged students from across Munich, not just one university.' },
        { icon: 'trophy', title: 'Case Events', text: 'Teams of students solve a real question from your company and present the results to your leadership. You see how someone thinks, structures and presents, long before the interview.' },
        { icon: 'briefcase', title: 'Partner Projects', text: 'A defined piece of work with a small member team and a documented deliverable.' },
        { icon: 'star', title: 'Insight Events', text: 'You give our students a look at your day-to-day work. You also get visibility on our website and in the newsletter, and a direct line to our members for open roles.' }
      ],
      partnersLabel: 'Founding partners', partnersTitle: 'Be one of our first partners',
      partnersDesc: "We're choosing our founding partners now. You'd shape our first partner events and workshops with us, rather than slot into a programme someone else already designed.",
      partnersBtn: 'Talk to us about it →',
      faqLabel: 'Questions companies ask', faqTitle: 'Before you reach out',
      faqItems: [
        { q: 'How do companies get involved?', a: "As an event or workshop partner, a Case Competition host, through a partner project, or an insight partnership. Reach out and we'll find the format that fits." },
        { q: 'What does a partnership cost?', a: "You decide what you want to offer our students, from know-how and your time to financial backing. Together, we'll figure out what works best for you." }
      ],
      closeH: 'Get in touch',
      closeText: "Interested, or want to meet Munich's talent early? Get in touch and we'll reply within a week.",
      emailBtn: 'Contact the partnerships team →'
    },
    team: {
      subtitle: 'Built and run entirely by students, alongside their degrees.',
      whoTitle: 'Founding team and current board',
      whoDesc: 'The board leads the club, and six teams do the work. Every team is open to members who want to help shape it.',
      ctaH: 'Want to get involved?', ctaText: 'Apply for membership and tell us in your application which team you’d like to join.',
      boardTitle: 'The Board',
      board: [
        { name: 'Nicholas Porter', role: 'Chairman', initials: 'NP', description: 'Programme & Education, External Affairs', photoSrc: '/assets/team-nicholas-porter.jpg' },
        { name: 'Martijn Mooren', role: 'Deputy Chairman', initials: 'MM', description: 'Members & Growth, Brand & Communication', photoSrc: '/assets/team-martijn-mooren.jpg' },
        { name: 'Lennart Neumeier', role: 'Treasurer', initials: 'LN', description: 'Finance & Legal, Operations & Infrastructure', photoSrc: '/assets/team-lennart-neumeier.jpg', photoStyle: { transform: 'scale(1.2) translateX(3.5%)' } }
      ],
      teamsLabel: 'Teams', teamsTitle: 'Our six teams',
      teams: [
        { icon: 'star', title: 'Programme & Education', text: "Plans the semester's calendar of Case Nights, Case Competitions, Skillnights and socials, develops the business questions and learning content behind each one, and makes sure every format runs on the night." },
        { icon: 'briefcase', title: 'External Affairs', text: 'Owns every company and university relationship from first contact to a successful collaboration, keeps those partnerships running smoothly day to day, and makes sure each collaboration actually delivers for both sides.' },
        { icon: 'users', title: 'Members & Growth', text: 'Runs membership from first application to full onboarding, and grows our reach through campus representatives at every university.' },
        { icon: 'globe', title: 'Brand & Communication', text: 'Owns the website, social channels, newsletter and visual design, and makes sure the way we look and sound stays consistent everywhere someone encounters us.' },
        { icon: 'scale', title: 'Finance & Legal', text: "Looks after the association's finances, budgets and sponsorship money, and handles the legal side, from the association register to contracts and data protection." },
        { icon: 'building', title: 'Operations & Infrastructure', text: 'Keeps the tools and infrastructure we all rely on running smoothly and handles everything unglamorous in the background, so the other teams can focus on their own work.' }
      ]
    },
    faq: {
      subtitle: 'The questions students ask before joining.',
      label: 'FAQ', title: 'Before you show up',
      items: [
        { q: 'Which university is Isar Case Club part of?', a: "None, deliberately. ICC is a cross-university case club. Students from every university in Munich apply on identical terms. We're not a faculty initiative and no single school owns us." },
        { q: "I don't study a business-related subject. Can I still join?", a: "Yes. We want students from engineering, law, computer science and every other subject who are heading into business. What matters is that you're serious about it." },
        { q: 'Is everything in German or English?', a: 'Both. Events run in whichever language suits the room and the speaker; written communication about an event is in the language of that event.' },
        { q: 'How much time does it take?', a: 'As much as you give it. The minimum is showing up to a few events a semester. Members who take a role typically spend two to four hours a week on it.' },
        { q: 'What does it cost?', a: "Nothing. Membership is 100% free. We review every application and let you know our decision. We're funded by sponsors and partners, not by charging students." },
        { q: "I'm here for one exchange semester. Is it worth joining?", a: 'Yes, absolutely. It costs nothing, and the network stays with you when you leave the city.' },
        { q: 'Do I need to be in my first year?', a: 'No. Whether you’re in your first bachelor semester or finishing your master’s thesis, you’re welcome. That mix is what makes it work.' },
        { q: 'Can I come to something before I join?', a: "Yes. Register as a guest directly for the event and we'll email you to let you know whether you have a place. If an event is for members only, it says so." },
        { q: 'How do companies get involved?', a: 'Through the For Companies page. We work with employers on events, case challenges and projects, and share their openings with members.' }
      ],
      stillText: 'Still weighing it up? Register for an event and come along before you decide.',
      joinBtn: 'Get on the list →', seeBtn: "See what's coming up"
    },
    join: {
      subtitle: "Free. We review every application and invite a shortlist to a short interview.",
      required: { firstname: 'Please add your first name.', lastname: 'Please add your last name.',
        email: 'Please add your email address.', university: 'Please choose your university.',
        level: 'Please choose your degree level.', studyprogram: 'Please choose your degree programme.',
        language: 'Please choose your preferred language.', motivation: 'Tell us in a line or two what you\'re after.',
        interests: 'Please add at least one subject area.', cv: 'Please upload your CV.',
        enrollment: 'Please upload your certificate of enrollment.' },
      errEmail: "That email address doesn't look complete. Please check it.",
      errOne: 'One field still needs your attention.', errMany: 'fields still need your attention.',
      submitting: 'Sending…',
      sendError: "Something went wrong sending this. Please email us directly at munichbusinesssociety@gmail.com instead.",
      rateLimited: 'Too many attempts in a short time. Please wait a minute and try again.',
      fileErrors: {
        cv: 'Please upload your CV as a PDF file.',
        enrollment: 'Please upload the certificate as a PDF, JPG or PNG file.',
        too_large: 'This file is larger than 10 MB. Please upload a smaller one.'
      },
      f: { firstname: 'First name', lastname: 'Last name', email: 'Email address', university: 'University', level: 'Degree level',
        studyprogram: 'Degree programme', language: 'Preferred language', motivation: 'What are you hoping to get out of Isar Case Club?',
        interests: "Subject areas you'd like to see in the club", cv: 'CV / résumé', enrollment: 'Certificate of enrollment' },
      ph: { firstname: 'Your first name', lastname: 'Your last name', email: 'Your email address',
        university: 'Choose your university', level: 'Choose your level',
        studyprogram: 'Choose your degree programme', language: 'Choose your preferred language',
        motivation: 'A line or two is enough.',
        interests: 'Your interests' },
      help: { cv: 'PDF, a page or two.',
        enrollment: "Your Immatrikulationsbescheinigung, so we can confirm you're currently a student. You can black out your date of birth, address and student number, as we only need your name, university and current semester." },
      levels: ['Bachelor', 'Master', 'MBA', 'Doctorate / PhD', 'Exchange semester', 'Leave of absence semester', 'Other'],
      /* Grouped so the list matches "any subject": business first, every other
         field after it, and a catch-all that sits outside both groups. */
      studyPrograms: [
        { group: 'Business & economics', items: ['Business Administration (BWL)', 'International Business', 'Business Informatics',
          'Industrial Engineering & Management', 'Economics (VWL)', 'Business Law', 'Finance & Accounting',
          'Business Psychology', 'Management', 'Marketing'] },
        { group: 'Other fields', items: ['Engineering', 'Computer Science', 'Mathematics & Statistics', 'Natural Sciences',
          'Law', 'Medicine & Health', 'Social Sciences & Psychology', 'Humanities & Languages', 'Architecture & Design'] }
      ],
      studyProgramOther: 'Other degree programme',
      languages: ['German', 'English', 'Either / no preference'],
      note: "We review every application and get back to you within a few days. If you're shortlisted, we invite you to a short interview before the final decision. Say so in the message above if you'd like a role, such as Case Coach or Campus Lead, and we'll get back to you about that separately.",
      privacy: 'You can find out how we process your data in our ', privacyLink: 'privacy policy', privacyEnd: '.',
      submit: 'Send application →',
      successTitle: "Your application is in",
      successA: "We review every application and you'll receive our decision within a few days. Want to come to an event in the meantime? Just register for it on our website.",
      another: 'Submit another application',
      faqLabel: 'Before you apply', faqTitle: 'Questions people ask before applying',
      faqItems: [
        { q: 'Can I come to something before I join?', a: "Yes. Register as a guest directly for the event and we'll email you to let you know whether you have a place. If an event is for members only, it says so." },
        { q: 'Do I need to be in my first year?', a: 'No. Whether you’re in your first bachelor semester or finishing your master’s thesis, you’re welcome. That mix is what makes it work.' },
        { q: 'Is everything in German or English?', a: 'Both. Events run in whichever language suits the room and the speaker; written communication about an event is in the language of that event.' },
        { q: 'Do I need experience with cases?', a: "No. You don't need any prior knowledge, just curiosity, analytical thinking and an appetite for working on solutions together." }
      ]
    },
    register: {
      subtitle: 'Choose your event, fill in the form, and we confirm your place by email.',
      pickLabel: 'Open for registration', pickTitle: 'Which event would you like to come to?',
      noneTitle: 'No event is open for registration right now',
      noneText: 'New dates appear on the events page. Subscribe to the newsletter to hear first.',
      unknown: "We couldn't find that event. These are open at the moment:",
      fullTitle: 'This event is fully booked', closedTitle: 'Registration for this event is closed',
      stateText: 'Have a look at our other events.',
      allEvents: 'All events →', change: 'Choose another event',
      membersNote: 'This event is for members only. Not a member yet? ', membersLink: 'Apply for membership',
      f: { membership: 'Are you a member of Isar Case Club?', phone: 'Phone number (optional)',
        semester: 'Current semester of study' },
      ph: { phone: '+49 …', choose: 'Please choose' },
      help: { phone: 'Only for short-notice changes to the event.' },
      membership: [['Mitglied', "Yes, I'm a member"], ['Gast', "No, I'd like to come as a guest"]],
      semesterMore: '13 or higher', semesterNone: 'Not applicable',
      required: { membership: 'Please tell us whether you are a member.',
        semester: 'Please choose your current semester.' },
      errPhone: "That phone number doesn't look right. Please check it.",
      errMembers: 'This event is for members only.',
      note: "This isn't a confirmed place yet. We check every registration and email you to let you know whether you have a place.",
      submit: 'Send registration →',
      problems: {
        event_unknown: "We couldn't find this event. Please reload the page and try again.",
        event_full: 'This event is now fully booked, so we could not accept your registration.',
        event_closed: 'Registration for this event is now closed.',
        event_members_only: 'This event is for members only.',
        rate_limited: 'Too many attempts in a short time. Please wait a minute and try again.'
      },
      page: { back: '← All events', cta: 'Register now →', about: 'What it’s about', topics: 'What we’ll talk about',
        plus: 'Plus', schedule: 'Schedule', scheduleNote: 'Times may still shift slightly.', speaker: 'Speaker',
        who: 'Who it’s for', venue: 'Venue', route: 'Plan your route →', faq: 'Questions & answers',
        glance: 'At a glance', date: 'Date', time: 'Time', place: 'Venue',
        formLabel: 'Registration', formTitle: 'Save your place', formDesc: 'Takes two minutes. We check every registration and email you to let you know whether you have a place.',
        closedNote: 'Registration for this event is closed.' },
      successTitle: 'Your registration is in',
      successText: "This isn't a confirmed place yet. We'll email you to let you know whether you have a place."
    },
    contact: {
      subtitle: "Questions? Whether you're a student, a company or just curious.",
      label: 'Ask us anything', title: 'Ask us anything',
      descA: "Whether you're a student weighing up joining, a company thinking about a partnership, or someone with an idea for a format. Write to us. We'll get back to you as soon as possible.",
      inbox: { label: 'Email us', addr: 'munichbusinesssociety@gmail.com', note: 'One inbox for everything: membership, partnerships and anything else.' },
      formLabel: 'Send a message', formTitle: 'We read every message',
      formText: "Tell us who you are and what you're after. We read every message and reply quickly.",
      findLabel: 'Find us', findText: 'We meet across Munich rather than on one campus. Venues are listed with each event.',
      follow: 'Follow: ',
      f: { firstname: 'First name', lastname: 'Last name', email: 'Email', role: "I'm a…", message: 'Your message' },
      ph: { firstname: 'Your first name', lastname: 'Your last name', email: 'Your email address', message: "What's on your mind?" },
      roles: [ { v: 'student', label: 'Student' }, { v: 'company', label: 'Company' }, { v: 'founder', label: 'Entrepreneur' }, { v: 'other', label: 'Other' } ],
      send: 'Send it →', direct: 'Or write to us directly at munichbusinesssociety@gmail.com.',
      errFirstname: 'Please add your first name.', errLastname: 'Please add your last name.', errEmail: "That email address doesn't look complete. Please check it.", errMsg: 'Please add a message.',
      sending: 'Sending…',
      sendError: "Something went wrong sending this. Please email us directly at munichbusinesssociety@gmail.com instead.",
      rateLimited: 'Too many attempts in a short time. Please wait a minute and try again.',
      sentTitle: 'Message sent', sentA: "We'll come back to you as soon as possible."
    }
  },

  /* ═══════════════════════════ DEUTSCH ═══════════════════════════ */
  de: {
    label: 'DE',
    dir: 'ltr',
    locale: 'de-DE',
    brand: {
      name: 'Isar Case Club', short: 'ICC', domain: MBS_DOMAIN,
      tagline: 'Der Case Club für alle Münchner Hochschulen.',
      metaDescription: 'Münchens erster hochschulübergreifender Case Club.',
      footerDescriptor: 'ICC, der kostenlose hochschulübergreifende Case Club für Studierende in München.'
    },
    nav: [
      { id: 'home', label: 'Start' },
      { id: 'about', label: 'Über uns' },
      { id: 'calendar', label: 'Termine' },
      { id: 'team', label: 'Team' },
      { id: 'membership', label: 'Mitgliedschaft' },
      { id: 'companies', label: 'Für Unternehmen' },
      { id: 'contact', label: 'Kontakt' }
    ],
    ui: {
      join: 'Bewerben', apply: 'Jetzt bewerben →', aboutArrow: 'Über uns →', menuOpen: 'Menü öffnen', menuClose: 'Menü schließen',
      skip: 'Zum Inhalt springen', home: 'Isar Case Club, zur Startseite', langLabel: 'Sprache',
      dialog: { about: 'Über diese Veranstaltung', expect: 'Was dich erwartet', who: 'Für wen ist das?',
        cta: 'Jetzt anmelden →', close: 'Dialog schließen',
        full: 'Ausgebucht', closed: 'Anmeldung geschlossen', members: 'Nur für Mitglieder' },
      inPrep: 'in Vorbereitung',
      social: [
        { label: 'LinkedIn', icon: 'linkedin', href: 'https://www.linkedin.com/company/munichbusinesssociety' },
        { label: 'Instagram', icon: 'instagram', href: 'https://www.instagram.com/munichbusinesssociety/' },
        { label: 'Schreib uns', icon: 'mail', href: 'mailto:munichbusinesssociety@gmail.com' }
      ],
      footerCols: [
        { title: 'ICC', items: [
          { label: 'Über uns', to: 'about' }, { label: 'Team', to: 'team' } ] },
        { title: 'Mitmachen', items: [
          { label: 'Mitgliedschaft', to: 'membership' }, { label: 'Termine', to: 'calendar' },
          { label: 'Kontakt', to: 'contact' } ] },
        { title: 'Unternehmen', items: [
          { label: 'Für Unternehmen', to: 'companies' } ] },
        { title: 'Rechtliches', items: [
          { label: 'Impressum', to: 'impressum' }, { label: 'Datenschutz', to: 'datenschutz' } ] }
      ],
      newsletter: {
        h: 'Wir schreiben dir, sobald das nächste Event feststeht',
        body: 'Eine kurze E-Mail, sobald der nächste Termin feststeht, damit du kein Event verpasst. Dazu Infos zu Bewerbungsphasen. Abmeldung jederzeit möglich.',
        namePlaceholder: 'Dein Name (optional)', srName: 'Dein Name (optional)',
        placeholder: 'Deine E-Mail', srEmail: 'Deine E-Mail', btn: 'Halt mich auf dem Laufenden', sending: 'Wird gesendet…',
        done: 'Fast geschafft. Schau in dein Postfach und klick auf den Link in der E-Mail, um deine Anmeldung zu bestätigen. Der Link ist 48 Stunden gültig.',
        err: 'Bitte gib eine gültige E-Mail-Adresse ein.',
        consent: 'Ich habe die ', consentLink: 'Datenschutzerklärung', consentEnd: ' gelesen und willige ein, den Newsletter zu erhalten. Die Einwilligung kann ich jederzeit widerrufen.',
        errConsent: 'Bitte stimme der Datenschutzerklärung zu, um dich anzumelden.',
        sendError: 'Etwas ist schiefgelaufen. Schreib uns stattdessen direkt an munichbusinesssociety@gmail.com.',
        rateLimited: 'Zu viele Versuche in kurzer Zeit. Bitte warte eine Minute und versuch es dann noch einmal.',
        dailyLimit: 'Wir können heute keine weiteren E-Mails senden. Bitte versuch es morgen noch einmal.',
        outdated: 'Diese Seite ist nicht mehr aktuell. Bitte lade sie neu und versuch es noch einmal.'
      },
      copyright: '© 2026 ICC · Der Isar Case Club ist ein Format der Munich Business Society e.V.'
    },
    title: { home: 'Münchens erster hochschulübergreifender Case Club', about: 'Über uns', network: 'Das Netzwerk',
      whatwedo: 'Was wir tun', calendar: 'Termine', membership: 'Mitgliedschaft', companies: 'Für Unternehmen', team: 'Team',
      join: 'Bewerbung zur Mitgliedschaft', register: 'Event-Anmeldung', contact: 'Kontakt', impressum: 'Impressum', datenschutz: 'Datenschutzerklärung',
      newsletter: 'Newsletter', unsubscribe: 'Vom Newsletter abmelden' },

    legal: { impressum: MBS_LEGAL_IMPRESSUM, impressumSubtitle: MBS_LEGAL_IMPRESSUM_SUBTITLE,
      datenschutz: MBS_LEGAL_DATENSCHUTZ },

    newsletterPage: {
      label: 'Newsletter',
      confirmTitle: 'Bestätige deine Newsletter-Anmeldung',
      confirmText: 'Klick auf den Button, um zu bestätigen, dass du den Newsletter des Isar Case Club an diese Adresse erhalten möchtest:',
      confirmBtn: 'Anmeldung bestätigen', confirming: 'Wird bestätigt…',
      confirmedTitle: 'Du bist auf der Liste',
      confirmedText: 'Danke für deine Bestätigung. Wir schreiben dir, sobald das nächste Event feststeht. Abmelden kannst du dich jederzeit.',
      alreadyText: 'Diese Adresse ist bereits bestätigt. Du musst nichts weiter tun.',
      unsubTitle: 'Vom Newsletter abmelden',
      unsubText: 'Klick auf den Button, um den Newsletter des Isar Case Club an diese Adresse nicht mehr zu erhalten:',
      unsubBtn: 'Abmelden', unsubscribing: 'Wird abgemeldet…',
      unsubDoneTitle: 'Du bist abgemeldet',
      unsubDoneText: 'Wir haben deine Abmeldung erhalten und nehmen deine Adresse aus der Newsletter-Liste. Wenn du es dir anders überlegst, kannst du dich jederzeit wieder im Footer jeder Seite anmelden.',
      errMissing: 'Diese Seite braucht den Link aus deiner E-Mail. Bitte öffne den Link aus der E-Mail noch einmal.',
      errInvalid: 'Dieser Link ist ungültig. Vielleicht wurde er beim Kopieren abgeschnitten. Bitte öffne den Link aus der E-Mail noch einmal.',
      errExpired: 'Dieser Link ist abgelaufen. Bestätigungslinks sind 48 Stunden gültig. Bitte melde dich im Footer jeder Seite neu an.',
      errVersion: 'Dieser Link gehört zu einer älteren Version unseres Anmeldeformulars. Bitte melde dich im Footer jeder Seite neu an.',
      errUnsubscribed: 'Diese Adresse wurde abgemeldet, nachdem der Link verschickt wurde. Deshalb gilt er nicht mehr. Wenn du den Newsletter wieder möchtest, melde dich bitte im Footer jeder Seite neu an.',
      errRateLimited: 'Zu viele Versuche in kurzer Zeit. Bitte warte eine Minute und versuch es dann noch einmal.',
      errSend: 'Etwas ist schiefgelaufen. Bitte versuch es in einer Minute noch einmal oder schreib uns an munichbusinesssociety@gmail.com.',
      privacyNote: 'Wie wir mit deinen Daten umgehen, steht in unserer ', privacyLink: 'Datenschutzerklärung', privacyEnd: '.'
    },

    pillars: [
      { icon: 'users', title: 'Netzwerk', tag: 'Triff Menschen, neben denen du sonst nie sitzt.',
        text: 'Dein Studium gibt dir einen Hörsaal. Wir geben dir die ganze Stadt: Studierende von jeder Münchner Hochschule, dazu Alumni und Profis, die schon dort sind, wo du hinwillst.' },
      { icon: 'trending', title: 'Wachstum', tag: 'Lern, was der Seminarraum nicht lehrt.',
        text: 'Case Nights, Partner-Workshops, Skillnights und Führungsrollen im Club, alles kostenlos. Du übst, was später im Job zählt.' },
      { icon: 'target', title: 'Sichtbarkeit', tag: 'Werde gesehen, wo es zählt.',
        text: 'Unternehmensabende, Case-Competitions und Partnerprojekte bringen dich als Mensch vor Recruiter und Gründer, nicht als PDF im Bewerbungsstapel.' }
    ],
    values: [
      { icon: 'users', title: 'Gemeinschaft', text: 'Wir öffnen einander Türen. Keine Cliquen, kein Preisschild, keine Hochschule über einer anderen.' },
      { icon: 'rocket', title: 'Ambition', text: 'Wir nehmen unsere eigene Entwicklung ernst und erwarten das auch voneinander.' },
      { icon: 'scale', title: 'Ownership', text: 'Du übernimmst, was du dir vornimmst: eine Case Night, ein Projekt, eine Rolle. Niemand rennt dir hinterher, und niemand macht es für dich.' }
    ],
    formats: [
      { icon: 'target', title: 'Case Night',
        text: 'Unser Kernformat. Im Team knackst du einen Business Case: Problem verstehen, strukturieren, analysieren und am Ende deine Empfehlung pitchen, alles in 90 bis 120 Minuten. Feedback gibt es direkt im Anschluss.' },
      { icon: 'trophy', title: 'Case Competition',
        text: 'Unser eigener hochschulübergreifender Wettbewerb: Vorrunde in Teams, Finale vor einer Jury aus der Praxis. Wer bei den Case Nights dranbleibt, kann sich außerdem für unser Competition Team bewerben und uns bei externen Wettbewerben vertreten.' },
      { icon: 'building', title: 'Events & Workshops mit Partnern',
        text: 'Ein Partnerunternehmen bringt einen echten Case mit oder leitet einen Workshop aus dem eigenen Geschäft und zeigt dir, wie dort wirklich gearbeitet wird.' },
      { icon: 'mic', title: 'Guest Speaker',
        text: 'Ein Impulsvortrag zu einem Wirtschaftsthema, einem konkreten Skill oder zu Karrierewegen und Einblicken in verschiedene Branchen, mit Zeit für echte Fragen danach.' },
      { icon: 'bolt', title: 'Skillnight',
        text: 'Zwei Stunden zu einer Fähigkeit, die du zum Lösen von Cases brauchst: Probleme strukturieren, Market Sizing, Excel, Storytelling, Dinge, die dir kein Seminar beibringt.' },
      { icon: 'users', title: 'Networking-Abende & Stammtisch',
        text: 'Abende zum Kennenlernen über Hochschulgrenzen hinweg, dazu ein lockerer, regelmäßiger Stammtisch zwischen den Case Nights. Kein Pitch, kein Programm, nur gute Gespräche.' }
    ],
    events: mbsEvents('de'),
    universities: MBS_UNIVERSITIES.concat(['Andere Hochschule in München']),

    home: {
      heroLead: 'Case Nights, Workshops und Partner-Events für Studierende jeder Münchner Hochschule. Immer kostenlos.',
      whyIntro: 'Egal an welcher Hochschule du studierst: Du kannst mitmachen, und es kostet nichts. Bewirb dich für die Mitgliedschaft, oder melde dich direkt auf unserer Website an, wenn du vorher zu einem Event kommen möchtest. Wir glauben: Wer einen Case knacken kann, kann fast jedes Problem strukturieren, ob im Bewerbungsgespräch, im ersten Job oder bei der nächsten großen Entscheidung.',
      seeEvents: 'Zu den Terminen', howJoin: 'So läuft die Bewerbung',
      whyLabel: 'Warum es uns gibt', whyTitle: 'Der erste hochschulübergreifende Case Club für ganz München',
      whyP1: 'Jede Münchner Hochschule hat starke Leute und ihre eigene Blase. Die meisten Case- und Networking-Clubs sind an eine einzelne Hochschule gebunden: Sie zeigen die Talente einer Uni, nicht die der ganzen Stadt. Studierende treffen so immer nur ihre eigene Seminargruppe. Gute Case- und Networking-Angebote gibt es, aber sie kosten meist Geld, filtern früh aus oder decken nur ein einzelnes Themenfeld ab.',
      whyP2: 'Der ICC schließt genau diese Lücke: ein kostenloser, hochschulübergreifender Case Club mit breitem Fokus auf echte Wirtschaftsprobleme. Wir gehören bewusst keiner einzelnen Hochschule. Egal, in welchem Hörsaal du sitzt, du bewirbst dich zu denselben Bedingungen, und es kostet dich nie etwas.',
      pillarsLabel: 'Was du bekommst', pillarsTitle: 'Was du davon hast',
      caseTitle: 'Was ist ein Case?',
      caseText: 'Ein Case ist eine echte oder realitätsnahe Fragestellung aus einem Unternehmen. Du arbeitest im Team daran, entwickelst eine Lösung und stellst sie am Ende kurz vor. Vorwissen brauchst du dafür nicht, nur Neugier, analytisches Verständnis und Lust, gemeinsam nachzudenken.',
      caseStepsLabel: 'Ablauf eines Case',
      caseSteps: ['Problem verstehen', 'Strukturieren', 'Analysieren', 'Empfehlung pitchen'],
      formatsLabel: 'Was wir tun', formatsTitle: 'Unsere sechs Formate',
      formatsText: 'Case Nights, dazu Case Competitions, Events & Workshops mit Partnern, Guest Speaker, Skillnights und die Social-Formate, die die Community zusammenhalten. Alles kostenlos.',
      formatsLink: 'Zum ganzen Programm →',
      studentH: 'Zwei Wege, dabei zu sein, beide kostenlos', studentText: 'Bewirb dich für die Mitgliedschaft: kostenlos für Studierende jeder Münchner Hochschule, mit kurzer Bewerbung und Interview. Oder komm erst zu einem Event und melde dich direkt dafür an.',
      eventsBtn: 'Zu den Terminen →',
      companyH: 'Sie suchen den direkten Draht zu Münchens Talenten?', companyText: 'Wir verbinden Unternehmen mit Wirtschaftstalenten aller Münchner Hochschulen, über Case Nights, Workshops und Partnerprojekte. Erzählen Sie uns, was Sie vorhaben, und wir finden gemeinsam das passende Format.',
      partnerBtn: 'Mehr erfahren →', companyContactBtn: 'Kontakt aufnehmen →'
    },
    about: {
      subtitle: 'Ein Case Club für ganz München: studentisch geführt, kostenlos, jeder Campus.',
      whoLabel: 'Wer wir sind', whoTitle: 'Ein Case Club für ganz München',
      whoDesc: 'Der Isar Case Club ist ein studentisch geführter Club, der wirtschaftlich interessierte Studierende über jede Münchner Hochschule hinweg verbindet. Gegründet von Studierenden, die immer wieder auf dasselbe Problem stießen: Es gab keinen Case Club, der alle Münchner Studierenden erreichte statt nur die einer einzelnen Hochschule.',
      storyLabel: 'Unsere Geschichte', storyTitle: 'Wir haben den Club gegründet, den wir selbst gesucht haben',
      storyP1: 'Der ICC begann mit drei Studierenden, Nicholas, Martijn und Lennart, und einer einfachen Beobachtung. München hat Studierende, verteilt auf viele Hochschulen, doch jede Hochschule hat ihre eigenen Initiativen, die nur einzelne Themenfelder abdecken, und fast keine spricht mit der anderen.',
      storyP2: 'Also haben wir ihn selbst gegründet: einen kostenlosen, hochschulübergreifenden Club ohne Heim-Campus. Bewerben kann sich jede:r in München zu denselben Bedingungen, ob Wirtschaft, Ökonomie, Management oder ein ganz anderes Fach mit dem Ziel Wirtschaft.',
      diffLabel: 'Was uns unterscheidet', diffTitle: 'Offen für alle Hochschulen, von Anfang an',
      different: [
        { icon: 'globe', title: 'Kein Ableger einer Uni', text: 'Die meisten studentischen Business-Clubs sind der Ableger einer Hochschule. Wir sind ein Club für alle Hochschulen.' },
        { icon: 'building', title: 'Für ganz München gebaut', text: 'Unsere Partner, Speaker und Locations kommen aus der Münchner Wirtschaft, nicht aus der Alumni-Liste einer Fakultät.' },
        { icon: 'briefcase', title: 'Rollen mit echter Verantwortung', text: 'Werde Case Coach oder Campus Lead, leite ein Format, verantworte eine Partnerschaft. Echte Verantwortung, die in deinen Lebenslauf gehört, mit Referenz.' },
        { icon: 'bulb', title: 'Echte Geschäftsfragen', text: 'Case Competitions und Partner-Workshops mit echten Geschäftsfragen, präsentiert vor der Führung des Unternehmens, das sie gestellt hat.' }
      ],
      valuesLabel: 'Unsere Werte', valuesTitle: 'Wofür wir stehen',
      orgLabel: 'Wie wir organisiert sind', orgTitle: 'Von Studierenden geführt, auf Dauer gebaut',
      orgText: 'Der ICC läuft über sechs Teams. Programm & Education plant die Formate des Semesters, die Socials und die Fragestellungen dahinter. External Affairs kümmert sich um Unternehmenskontakte und neue Partner. Members & Growth kümmert sich um Mitgliedschaft, Onboarding und Campus-Vertretungen. Brand & Communication betreut Website und Kanäle. Finance & Legal kümmert sich um Finanzen und Rechtliches. Operations & Infrastruktur hält Tools und Infrastruktur am Laufen. Jedes Team wird von Studierenden geführt, neben ihrem Studium.',
      meetTeam: 'Lern das Team kennen →'
    },
    calendarPage: {
      subtitle: 'Jede Case Night, Skillnight und jeder Unternehmensabend an einem Ort.',
      calLabel: 'Kalender', calTitle: 'Dieser Monat',
      weekdays: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'],
      prevMonth: 'Vorheriger Monat', nextMonth: 'Nächster Monat', noEvents: 'Keine Termine in diesem Monat.',
      label: 'Demnächst', title: 'Was ansteht',
      empty: 'Noch nichts im Kalender. Die ersten Termine werden gerade geplant, schau bald wieder vorbei oder trag dich in die Liste ein, um es zuerst zu erfahren.',
      emptyTitle: 'Die ersten Events werden gerade geplant',
      emptyText: 'Termine erscheinen hier, sobald sie feststehen. Abonniere den Newsletter, um es zuerst zu erfahren, oder melde dich bei uns, wenn du Fragen hast.',
      notifyBtn: 'Benachrichtige mich →', contactBtn: 'Kontakt aufnehmen →',
      nextLabel: 'Nächstes Event', details: 'Details & Anmeldung →', detailsOnly: 'Zum Event →', quick: 'Kurzinfo',
      today: 'Heute', inDays: n => n === 0 ? 'Heute' : n === 1 ? 'Morgen' : 'In ' + n + ' Tagen',
      moreLabel: 'Außerdem geplant', moreTitle: 'Weitere Termine', pastLabel: 'Vergangene Events'
    },
    network: {
      subtitle: 'Der Isar Case Club hängt nicht an einer Hochschule. Er hängt an einer Stadt.',
      introLabel: 'Jeder Campus. Ein Raum.', introTitle: 'Ein Netzwerk ist die Türen wert, die es öffnet',
      introDesc: 'Der ICC hängt nicht an einer Hochschule. Er hängt an einer Stadt. Diese eine Entscheidung verändert, was Mitgliedschaft wert ist, denn der Wert eines Netzwerks ist die Zahl der Türen, die es dir öffnet, die du allein nie geöffnet hättest.',
      whoLabel: 'Wer im Netzwerk ist', whoTitle: 'Vier Gruppen, ein Raum',
      who: [
        { icon: 'users', title: 'Studierende, von jeder Münchner Hochschule', text: 'Universitäten, Hochschulen für angewandte Wissenschaften, private Schulen. Bachelor, Master, Auslandssemester. Business-Studiengänge und alle anderen, die in die Wirtschaft gehen.' },
        { icon: 'trending', title: 'Alumni und Young Professionals', text: 'Mitglieder, die ihren Abschluss haben, bleiben im Netzwerk, Consulting, Finance, Tech, Industrie, eigene Unternehmen.' },
        { icon: 'building', title: 'Partnerunternehmen', text: 'Arbeitgeber, die in München einstellen, von DAX-Namen bis zu Startups, von denen noch niemand gehört hat.' },
        { icon: 'mic', title: 'Speaker und Mentor:innen', text: 'Gründer, Investorinnen und Macher, die für ein Format kommen und oft in Kontakt bleiben.' }
      ],
      uniLabel: 'Vertretene Hochschulen', uniTitle: 'Alphabetisch gelistet. Nie ein Ranking',
      uniDesc: 'Die Hochschulen der Mitglieder, als Klartext und von A–Z. Jede andere Reihenfolge läse sich als Hierarchie, und der ganze Punkt ist, dass es keine gibt.',
      uniNote: 'Platzhalter-Liste, durch jede aktuell in der Mitgliedschaft vertretene Hochschule ersetzen. Fehlt die Hochschule eines Mitglieds noch, wäre es das erste.',
      worksLabel: 'Wie das Netzwerk funktioniert', worksTitle: 'Eine Mitgliedschaft, vier Schritte',
      steps: [
        { n: '1', title: 'Tritt bei, egal wo du studierst', text: 'Eine Anmeldung, eine Mitgliedschaft, keine Campus-Voraussetzung.' },
        { n: '2', title: 'Tauch auf', text: 'Events laufen über das Semester an Orten in der ganzen Stadt, nicht auf einem Campus.' },
        { n: '3', title: 'Bring dich ein', text: 'Übernimm eine Rolle, leite ein Format, steig in ein Projektteam ein. Hier hört das Netzwerk auf, ein Verteiler zu sein.' },
        { n: '4', title: 'Bleib', text: 'Der Abschluss beendet deine Mitgliedschaft nicht. Er bringt dich auf die andere Seite davon.' }
      ],
      repH: 'Sei die erste Isar-Case-Club-Stimme an deiner Hochschule',
      repText: 'Jede Münchner Hochschule sollte jemanden im Netzwerk haben, der sie dort sichtbar macht. Campus-Vertreter:innen machen lokale Öffentlichkeitsarbeit, bringen Leute zu Events und sitzen bei der Programmplanung mit. Eine echte Rolle mit echtem Titel, und wir suchen aktiv Leute dafür.',
      repBtn: 'Vertritt deine Hochschule →'
    },
    whatwedo: {
      subtitle: 'Sechs Formate. Ein Semester. Ganz München.',
      formatsLabel: 'Die Formate', formatsTitle: 'Netzwerk erweitern, Neues lernen, sichtbar werden',
      formatsDesc: 'Jedes erweitert dein Netzwerk, baut eine Fähigkeit auf oder macht dich sichtbar, und alle sind kostenlos. Noch kein Mitglied, willst aber zu einem kommen? Melde dich direkt beim Event an.',
      projLabel: 'Partnerprojekte', projTitle: 'Manchmal gibt uns ein Unternehmen ein echtes Problem',
      projText: 'Unternehmen können sich bei uns einbringen: mit einem Case Workshop, einem Partnerprojekt, als Speaker-Host oder als Skillnight-Host. Ein Case Workshop bringt eine echte Geschäftsfrage direkt zu unseren Studierenden. Ein Partnerprojekt ist ein kleines Team aus Mitgliedern, das an einer definierten Fragestellung arbeitet und am Ende beim Unternehmen präsentiert.',
      projLink: 'Unternehmen, Projekt aufsetzen →',
      projCard: 'Case Workshop, Partnerprojekt, Speaker-Host oder Skillnight-Host, je nachdem, was Sie gemeinsam erreichen wollen.',
      progLabel: 'Programm', progTitle: 'Demnächst in diesem Semester',
      progEmpty: 'Unser erstes Event kommt bald. Infos folgen in Kürze hier. Trag dich in die Liste ein, dann schreiben wir dir, sobald es feststeht.',
      progNote: '',
      recapLabel: 'Event Einblicke', recapTitle: 'Schau auf Instagram vorbei',
      recapText: 'Sobald es losgeht, teilen wir Highlights auf Instagram. Folge uns, um auf dem Laufenden zu bleiben.'
    },
    membership: {
      subtitle: 'Kostenlos. Jeder Campus. Bewirb dich in wenigen Minuten, danach lernen wir uns in einem kurzen Gespräch kennen. Oder besuch uns bei einer unserer öffentlichen Veranstaltungen, um mehr über uns zu erfahren.',
      whoLabel: 'Wer beitreten kann', whoTitle: 'Bewerben kannst du dich von jeder Münchner Hochschule',
      whoDesc: 'Wenn du in München studierst, kannst du dich bewerben, und die Mitgliedschaft ist kostenlos. Wir prüfen jede Bewerbung und teilen dir unsere Entscheidung mit. Wir filtern nicht nach Hochschule, nach Notenschnitt oder danach, ob „Business" im Titel deines Studiengangs steht. Wir suchen Talent, Neugier und Engagement.',
      canJoin: [
        'Eingeschrieben an einer Universität oder Hochschule im Raum München.',
        'Jedes Studienniveau, Bachelor, Master, MBA, Auslandssemester, Promotion.',
        'Jedes Fach. Du musst nicht Wirtschaft studieren, um in die Wirtschaft zu wollen.',
        'Sicher auf Deutsch oder Englisch. Unsere Events laufen in beiden Sprachen; wir sprechen, was gerade passt.'
      ],
      getLabel: 'Was du bekommst', getTitle: 'Was dir die Mitgliedschaft bringt',
      get: [
        { icon: 'star', title: 'Zugang zu jedem Format', text: 'Jede Case Night, Skillnight, jedes Partner-Event und der Rest des Programms, ab Tag eins.' },
        { icon: 'users', title: 'Ein Netzwerk über jede Münchner Hochschule', text: 'Und, wenn der Club wächst, Alumni in Consulting, Finance, Tech und Industrie.' },
        { icon: 'briefcase', title: 'Eine Rolle, wenn du willst', text: 'Werde Case Coach oder Campus Lead, leite ein Format, verantworte eine Partnerschaft. Echte Verantwortung, die in deinen Lebenslauf gehört, mit Referenz.' },
        { icon: 'trophy', title: 'Praxiserfahrung', text: 'Echte Cases in jeder Case Night und jeder Case Competition.' },
        { icon: 'globe', title: 'Inspirierende Community', text: 'Menschen, die dich fordern, unterstützen und langfristig verbinden.' }
      ],
      processLabel: 'So wirst du Mitglied', processTitle: 'Von der Bewerbung bis zum Vollmitglied',
      process: [
        { title: 'Erst kennenlernen, wenn du magst', text: 'Du willst uns erst erleben, bevor du dich bewirbst? Melde dich auf unserer Website für ein Event an und komm als Gast vorbei. Du bist dir schon sicher? Dann bewirb dich direkt online. Das Formular dauert nur ein paar Minuten, wenn du deinen Lebenslauf und deine Immatrikulationsbescheinigung bereithältst. Außerdem fragen wir nach deinen Daten, deinem Studium, deinen fachlichen Interessen und danach, was du dir vom Isar Case Club erhoffst.' },
        { title: 'Interview', text: 'Locker und zum gegenseitigen Kennenlernen. Wir wollen mehr über dich, dein Studium und deine Motivation erfahren, und du kannst uns alles über den Club fragen. Einen Case musst du nicht vorbereiten.' },
        { title: 'Aufnahmeentscheidung', text: 'Nach den Interviews entscheiden wir gemeinsam und melden uns bei allen, egal ob Zu- oder Absage.' },
        { title: 'Vollmitglied ab sofort', text: 'Mit der Zusage bist du ab dem ersten Tag Vollmitglied: Alle Formate stehen dir offen, du lernst die anderen Mitglieder kennen und kannst eine Rolle übernehmen, wenn du willst. Kostenlos, mit Stimmrecht ab der nächsten Mitgliederversammlung.' }
      ],
      expectLabel: 'Was wir erwarten', expectTitle: 'Komm vorbei. Bring dich ein. Geh fair miteinander um',
      expectText: 'Komm zu ein paar Sachen im Semester. Bring irgendwann etwas ein, eine Idee, einen Abend, einen Kontakt, ein Projekt. Geh mit allen so um, wie du selbst behandelt werden willst. Vielleicht stellt dich eine:r von ihnen in ein paar Jahren ein.',
      feeLabel: 'Die Kosten', feeValue: '0 €', feePer: 'immer, für Studierende',
      feeText: 'Die Mitgliedschaft ist kostenlos und wird es immer bleiben. Wir finanzieren uns über Sponsoren, Partner und Sachleistungen, nicht über die Studierenden, für die es uns gibt.',
      ctaH: 'Bereit für die Bewerbung?', ctaText: 'Dauert ein paar Minuten und kostet nichts. Wir prüfen jede Bewerbung, und du hörst innerhalb weniger Tage von uns.',
      faqLabel: 'Noch unentschlossen?', faqTitle: 'Die Fragen, die Studierende vor dem Mitmachen stellen',
      faqItems: [
        { q: 'Was kostet es?', a: 'Nichts. Die Mitgliedschaft ist zu 100 % kostenlos. Wir prüfen jede Bewerbung und teilen dir unsere Entscheidung mit. Wir finanzieren uns über Sponsoren und Partner, nicht über die Studierenden.' },
        { q: 'Wie viel Zeit kostet es?', a: 'So viel, wie du gibst. Das Minimum ist, zu ein paar Events im Semester zu kommen. Mitglieder mit einer Rolle wenden meist zwei bis vier Stunden pro Woche auf.' },
        { q: 'Ich studiere kein wirtschaftsbezogenes Fach. Kann ich trotzdem beitreten?', a: 'Ja. Wir wollen Studierende aus Ingenieurwesen, Jura, Informatik und jedem anderen Fach, die in die Wirtschaft wollen. Wichtig ist, dass du es ernst meinst.' },
        { q: 'Ich bin für ein Auslandssemester hier. Lohnt sich der Beitritt?', a: 'Ja, unbedingt. Es kostet nichts, und das Netzwerk bleibt, auch wenn du die Stadt verlässt.' },
        { q: 'Was ist ein Case?', a: 'Ein Case ist eine echte oder realitätsnahe Fragestellung aus einem Unternehmen. Du arbeitest im Team daran, entwickelst eine Lösung und stellst sie am Ende kurz vor. Vorwissen brauchst du dafür nicht, nur Neugier, analytisches Verständnis und Lust, gemeinsam nachzudenken.' }
      ]
    },
    companies: {
      subtitle: 'Erreichen Sie jede Münchner Hochschule in einem Gespräch.',
      whyLabel: 'Warum eine Zusammenarbeit mit dem Isar Case Club', whyTitle: 'Talente aller Münchner Hochschulen',
      whyDesc: 'Der ICC wird komplett von Studierenden ehrenamtlich aufgebaut, kostenlos für jede:n Studierende:n an jeder Münchner Hochschule. Ihre Unterstützung, als Sponsor, Partner oder mit Sachleistungen, macht das erst möglich und bringt Sie gleichzeitig mit engagierten Nachwuchstalenten zusammen.',
      packBtn: 'Partner-Paket anfordern →', callBtn: 'Termin buchen',
      whyGridLabel: 'Der Mehrwert', whyGridTitle: 'Was Sie davon haben',
      why: [
        { icon: 'target', title: 'Direkter Zugang zu Top-Talenten', text: 'Lernen Sie engagierte, leistungsstarke Studierende kennen, noch bevor die reguläre Bewerbungssaison beginnt. Eine Case Competition zeigt Ihnen in Echtzeit, wie jemand denkt, präsentiert und im Team arbeitet.' },
        { icon: 'bulb', title: 'Neue Ideen für Ihre echten Fragen', text: 'Studierende aus verschiedenen Fachrichtungen bringen unabhängige Perspektiven auf aktuelle Herausforderungen, von Markteintritt über Marketing bis Nachhaltigkeit.' },
        { icon: 'scale', title: 'Unterstützung, die ankommt', text: 'Als Non-Profit-Verein stecken wir jede Unterstützung vollständig in Bildungsformate. So bleibt der ICC für alle Studierenden kostenlos.' }
      ],
      waysLabel: 'Wege der Zusammenarbeit', waysTitle: 'Vier Wege der Zusammenarbeit',
      ways: [
        { icon: 'mic', title: 'Speaker Events', text: 'Ihre Expertise, unser Publikum. Sie gestalten gemeinsam mit uns einen Speaker-Abend, eine Skillnight oder einen Unternehmensabend, und erreichen damit engagierte Studierende aus ganz München, nicht nur von einer einzelnen Hochschule.' },
        { icon: 'trophy', title: 'Case Events', text: 'Studierende lösen in Teams eine echte Fragestellung aus Ihrem Unternehmen und präsentieren das Ergebnis vor Ihrer Führung. Sie erleben, wie jemand denkt, strukturiert und präsentiert, lange bevor das Bewerbungsgespräch beginnt.' },
        { icon: 'briefcase', title: 'Partnerprojekte', text: 'Ein definiertes Stück Arbeit mit einem kleinen Mitgliederteam und einem dokumentierten Ergebnis.' },
        { icon: 'star', title: 'Insight Events', text: 'Sie geben unseren Studierenden Einblicke in Ihren Arbeitsalltag. Dazu kommen Sichtbarkeit auf unserer Website und im Newsletter und ein direkter Draht zu unseren Mitgliedern für offene Stellen.' }
      ],
      partnersLabel: 'Gründungspartner', partnersTitle: 'Werden Sie einer unserer ersten Partner',
      partnersDesc: 'Wir wählen gerade unsere Gründungspartner aus. Sie gestalten unsere ersten Partner-Events und Workshops mit uns, statt sich in ein fertiges Programm einzureihen.',
      partnersBtn: 'Darüber sprechen →',
      faqLabel: 'Fragen von Unternehmen', faqTitle: 'Bevor Sie uns schreiben',
      faqItems: [
        { q: 'Wie werden Unternehmen Teil davon?', a: 'Als Event- oder Workshop-Partner, als Gastgeber einer Case Competition, über ein Partnerprojekt oder eine Insight-Partnerschaft. Sprechen Sie uns an, wir finden das passende Format.' },
        { q: 'Was kostet eine Zusammenarbeit?', a: 'Sie entscheiden selbst, was Sie unseren Studierenden anbieten wollen, von Know-how und Ihrer Zeit bis zu finanzieller Unterstützung. Gemeinsam finden wir heraus, was für Sie am besten funktioniert.' }
      ],
      closeH: 'Melden Sie sich',
      closeText: 'Sie haben Interesse oder möchten Münchens Talente früh kennenlernen? Melden Sie sich, wir antworten innerhalb einer Woche.',
      emailBtn: 'Partnerschaftsteam kontaktieren →'
    },
    team: {
      subtitle: 'Komplett von Studierenden gebaut und geführt, neben dem Studium.',
      whoTitle: 'Gründerteam und aktueller Vorstand',
      whoDesc: 'Der Vorstand führt den Verein, sechs Teams machen die Arbeit. Jedes Team steht Mitgliedern offen, die mitgestalten wollen.',
      ctaH: 'Lust, mitzumachen?', ctaText: 'Bewirb dich für die Mitgliedschaft und schreib in deine Bewerbung, in welchem Team du mitmachen möchtest.',
      boardTitle: 'Der Vorstand',
      board: [
        { name: 'Nicholas Porter', role: '1. Vorsitzender', initials: 'NP', description: 'Programm & Education, External Affairs', photoSrc: '/assets/team-nicholas-porter.jpg' },
        { name: 'Martijn Mooren', role: '2. Vorsitzender', initials: 'MM', description: 'Members & Growth, Brand & Communication', photoSrc: '/assets/team-martijn-mooren.jpg' },
        { name: 'Lennart Neumeier', role: 'Schatzmeister', initials: 'LN', description: 'Finance & Legal, Operations & Infrastruktur', photoSrc: '/assets/team-lennart-neumeier.jpg', photoStyle: { transform: 'scale(1.2) translateX(3.5%)' } }
      ],
      teamsLabel: 'Teams', teamsTitle: 'Unsere sechs Teams',
      teams: [
        { icon: 'star', title: 'Programm & Education', text: 'Plant das Semesterprogramm aus Case Nights, Case Competitions, Skillnights und Socials, entwickelt die Fragestellungen und Lerninhalte dahinter und sorgt dafür, dass jedes Format am Abend auch wirklich funktioniert.' },
        { icon: 'briefcase', title: 'External Affairs', text: 'Verantwortet Unternehmens- und Hochschulbeziehungen vom ersten Kontakt bis zur erfolgreichen Zusammenarbeit, kümmert sich um die laufende Partnerpflege und sorgt dafür, dass jede Zusammenarbeit für beide Seiten etwas bringt.' },
        { icon: 'users', title: 'Members & Growth', text: 'Begleitet Mitglieder von der Bewerbung bis zum vollständigen Onboarding und sorgt über Campus-Vertretungen an jeder Hochschule für Wachstum.' },
        { icon: 'globe', title: 'Brand & Communication', text: 'Verantwortet Website, Social-Kanäle, Newsletter und das visuelle Design und sorgt dafür, dass wir überall, wo man auf uns trifft, gleich aussehen und klingen.' },
        { icon: 'scale', title: 'Finance & Legal', text: 'Kümmert sich um Finanzen, Budgets und Sponsoringgelder des Vereins und um alles Rechtliche, vom Vereinsregister über Verträge bis zum Datenschutz.' },
        { icon: 'building', title: 'Operations & Infrastruktur', text: 'Hält die Tools und die Infrastruktur am Laufen, auf die sich alle verlassen, und übernimmt im Hintergrund alles Unglamouröse, damit sich die anderen Teams auf ihre eigene Arbeit konzentrieren können.' }
      ]
    },
    faq: {
      subtitle: 'Die Fragen, die Studierende vor dem Mitmachen stellen.',
      label: 'FAQ', title: 'Bevor du auftauchst',
      items: [
        { q: 'Zu welcher Hochschule gehört der Isar Case Club?', a: 'Zu keiner, bewusst. Der ICC ist ein hochschulübergreifender Case Club. Studierende jeder Münchner Hochschule bewerben sich zu identischen Bedingungen. Wir sind keine Fakultätsinitiative, und keine einzelne Schule besitzt uns.' },
        { q: 'Ich studiere kein wirtschaftsbezogenes Fach. Kann ich trotzdem beitreten?', a: 'Ja. Wir wollen Studierende aus Ingenieurwesen, Jura, Informatik und jedem anderen Fach, die in die Wirtschaft wollen. Wichtig ist, dass du es ernst meinst.' },
        { q: 'Ist alles auf Deutsch oder Englisch?', a: 'Beides. Events laufen in der Sprache, die zum Raum und zur:zum Speaker:in passt; schriftlich kommunizieren wir in der Sprache des jeweiligen Events.' },
        { q: 'Wie viel Zeit kostet es?', a: 'So viel, wie du gibst. Das Minimum ist, zu ein paar Events im Semester zu kommen. Mitglieder mit einer Rolle wenden meist zwei bis vier Stunden pro Woche auf.' },
        { q: 'Was kostet es?', a: 'Nichts. Die Mitgliedschaft ist zu 100 % kostenlos. Wir prüfen jede Bewerbung und teilen dir unsere Entscheidung mit. Wir finanzieren uns über Sponsoren und Partner, nicht über die Studierenden.' },
        { q: 'Ich bin für ein Auslandssemester hier. Lohnt sich der Beitritt?', a: 'Ja, unbedingt. Es kostet nichts, und das Netzwerk bleibt, auch wenn du die Stadt verlässt.' },
        { q: 'Muss ich im ersten Semester sein?', a: "Nein. Ob erstes Bachelor-Semester oder Masterarbeit: Du bist willkommen. Genau diese Mischung macht's aus." },
        { q: 'Kann ich zu etwas kommen, bevor ich beitrete?', a: 'Ja. Melde dich direkt beim Event als Gast an, und wir schreiben dir per E-Mail, ob du einen Platz hast. Ist ein Event nur für Mitglieder, steht das dabei.' },
        { q: 'Wie werden Unternehmen Teil davon?', a: 'Über die Seite „Für Unternehmen". Wir arbeiten mit Arbeitgebern an Events, Case-Challenges und Projekten, und teilen ihre Stellen mit Mitgliedern.' }
      ],
      stillText: 'Noch am Abwägen? Melde dich für ein Event an und komm vorbei, bevor du entscheidest.',
      joinBtn: 'Auf die Liste →', seeBtn: 'Zu den Terminen'
    },
    join: {
      subtitle: 'Kostenlos. Wir prüfen jede Bewerbung und laden die Passendsten zu einem kurzen Interview ein.',
      required: { firstname: 'Bitte gib deinen Vornamen an.', lastname: 'Bitte gib deinen Nachnamen an.',
        email: 'Bitte gib deine E-Mail-Adresse an.', university: 'Bitte wähle deine Hochschule.',
        level: 'Bitte wähle dein Studienniveau.', studyprogram: 'Bitte wähle deinen Studiengang.',
        language: 'Bitte wähle deine bevorzugte Sprache.', motivation: 'Sag uns in ein, zwei Zeilen, was du suchst.',
        interests: 'Bitte gib mindestens ein Thema an.', cv: 'Bitte lade deinen Lebenslauf hoch.',
        enrollment: 'Bitte lade deine Immatrikulationsbescheinigung hoch.' },
      errEmail: 'Diese E-Mail-Adresse sieht nicht vollständig aus. Bitte prüf sie.',
      errOne: 'Ein Feld braucht noch deine Aufmerksamkeit.', errMany: 'Felder brauchen noch deine Aufmerksamkeit.',
      submitting: 'Wird gesendet…',
      sendError: 'Beim Senden ist etwas schiefgelaufen. Schreib uns stattdessen direkt an munichbusinesssociety@gmail.com.',
      rateLimited: 'Zu viele Versuche in kurzer Zeit. Bitte warte eine Minute und versuch es dann noch einmal.',
      fileErrors: {
        cv: 'Bitte lade deinen Lebenslauf als PDF-Datei hoch.',
        enrollment: 'Bitte lade die Bescheinigung als PDF-, JPG- oder PNG-Datei hoch.',
        too_large: 'Diese Datei ist größer als 10 MB. Bitte lade eine kleinere hoch.'
      },
      f: { firstname: 'Vorname', lastname: 'Nachname', email: 'E-Mail-Adresse', university: 'Hochschule', level: 'Studienniveau',
        studyprogram: 'Studiengang', language: 'Bevorzugte Sprache', motivation: 'Was erhoffst du dir vom Isar Case Club?',
        interests: 'Fachliche Interessen, die du gerne im Club sehen würdest', cv: 'Lebenslauf', enrollment: 'Immatrikulationsbescheinigung' },
      ph: { firstname: 'Dein Vorname', lastname: 'Dein Nachname', email: 'Deine E-Mail-Adresse',
        university: 'Hochschule wählen', level: 'Niveau wählen',
        studyprogram: 'Studiengang wählen', language: 'Sprache wählen',
        motivation: 'Ein, zwei Zeilen reichen.',
        interests: 'Deine Interessen' },
      help: { cv: 'PDF, ein bis zwei Seiten.',
        enrollment: 'Damit wir bestätigen können, dass du aktuell eingeschrieben bist. Geburtsdatum, Adresse und Matrikelnummer kannst du schwärzen, denn wir brauchen nur deinen Namen, deine Hochschule und das aktuelle Semester.' },
      levels: ['Bachelor', 'Master', 'MBA', 'Promotion', 'Auslandssemester', 'Urlaubssemester', 'Sonstiges'],
      studyPrograms: [
        { group: 'Wirtschaft', items: ['Betriebswirtschaftslehre (BWL)', 'International Business', 'Wirtschaftsinformatik',
          'Wirtschaftsingenieurwesen', 'Volkswirtschaftslehre (VWL)', 'Wirtschaftsrecht', 'Finance & Accounting',
          'Wirtschaftspsychologie', 'Management', 'Marketing'] },
        { group: 'Andere Fachrichtungen', items: ['Ingenieurwesen', 'Informatik', 'Mathematik & Statistik', 'Naturwissenschaften',
          'Rechtswissenschaften (Jura)', 'Medizin & Gesundheit', 'Sozialwissenschaften & Psychologie', 'Geistes- & Sprachwissenschaften', 'Architektur & Design'] }
      ],
      studyProgramOther: 'Anderer Studiengang',
      languages: ['Deutsch', 'Englisch', 'Beide / keine Präferenz'],
      note: 'Wir prüfen jede Bewerbung und melden uns innerhalb weniger Tage. Kommst du in die engere Auswahl, laden wir dich vor der finalen Entscheidung zu einem kurzen Interview ein. Schreib oben dazu, wenn du eine Rolle wie Case Coach oder Campus Lead willst. Wir melden uns dazu separat.',
      privacy: 'Informationen zur Verarbeitung deiner Daten findest du in der ', privacyLink: 'Datenschutzerklärung', privacyEnd: '.',
      submit: 'Bewerbung absenden →',
      successTitle: 'Deine Bewerbung ist eingegangen',
      successA: 'Wir prüfen sie und du erhältst unsere Entscheidung innerhalb weniger Tage. Du willst in der Zwischenzeit zu einem Event kommen? Melde dich einfach auf unserer Website dafür an.',
      another: 'Weitere Bewerbung senden',
      faqLabel: 'Vor der Bewerbung', faqTitle: 'Die Fragen, die vor der Bewerbung aufkommen',
      faqItems: [
        { q: 'Kann ich zu etwas kommen, bevor ich beitrete?', a: 'Ja. Melde dich direkt beim Event als Gast an, und wir schreiben dir per E-Mail, ob du einen Platz hast. Ist ein Event nur für Mitglieder, steht das dabei.' },
        { q: 'Muss ich im ersten Semester sein?', a: "Nein. Ob erstes Bachelor-Semester oder Masterarbeit: Du bist willkommen. Genau diese Mischung macht's aus." },
        { q: 'Ist alles auf Deutsch oder Englisch?', a: 'Beides. Events laufen in der Sprache, die zum Raum und zur:zum Speaker:in passt; schriftlich kommunizieren wir in der Sprache des jeweiligen Events.' },
        { q: 'Brauche ich Erfahrung mit Cases?', a: 'Nein. Vorwissen brauchst du nicht, nur Neugier, analytisches Verständnis und Lust, gemeinsam an Lösungen zu arbeiten.' }
      ]
    },
    register: {
      subtitle: 'Event wählen, Formular ausfüllen, und wir bestätigen dir deinen Platz per E-Mail.',
      pickLabel: 'Anmeldung offen', pickTitle: 'Zu welchem Event möchtest du kommen?',
      noneTitle: 'Gerade ist keine Anmeldung offen',
      noneText: 'Neue Termine findest du auf der Eventseite. Abonniere den Newsletter, um es zuerst zu erfahren.',
      unknown: 'Dieses Event haben wir nicht gefunden. Für diese kannst du dich gerade anmelden:',
      fullTitle: 'Dieses Event ist ausgebucht', closedTitle: 'Die Anmeldung für dieses Event ist geschlossen',
      stateText: 'Schau dir gern unsere anderen Events an.',
      allEvents: 'Alle Events →', change: 'Anderes Event wählen',
      membersNote: 'Dieses Event ist nur für Mitglieder. Noch nicht dabei? ', membersLink: 'Bewirb dich für die Mitgliedschaft',
      f: { membership: 'Bist du Mitglied des Isar Case Clubs?', phone: 'Telefonnummer (freiwillig)',
        semester: 'Aktuelles Fachsemester' },
      ph: { phone: '+49 …', choose: 'Bitte wählen' },
      help: { phone: 'Nur für kurzfristige Änderungen zum Event.' },
      membership: [['Mitglied', 'Ja, ich bin Mitglied'], ['Gast', 'Nein, ich möchte als Gast kommen']],
      semesterMore: '13 oder höher', semesterNone: 'Nicht zutreffend',
      required: { membership: 'Bitte gib an, ob du Mitglied bist.',
        semester: 'Bitte wähle dein aktuelles Fachsemester.' },
      errPhone: 'Diese Telefonnummer sieht nicht richtig aus. Bitte prüf sie.',
      errMembers: 'Dieses Event ist nur für Mitglieder.',
      note: 'Das ist noch keine feste Zusage. Wir prüfen jede Anmeldung und schreiben dir per E-Mail, ob du einen Platz hast.',
      submit: 'Anmeldung absenden →',
      problems: {
        event_unknown: 'Wir konnten dieses Event nicht finden. Bitte lade die Seite neu und versuch es noch einmal.',
        event_full: 'Dieses Event ist inzwischen ausgebucht. Deine Anmeldung konnten wir deshalb nicht annehmen.',
        event_closed: 'Die Anmeldung für dieses Event ist inzwischen geschlossen.',
        event_members_only: 'Dieses Event ist nur für Mitglieder.',
        rate_limited: 'Zu viele Versuche in kurzer Zeit. Bitte warte eine Minute und versuch es dann noch einmal.'
      },
      page: { back: '← Alle Events', cta: 'Jetzt anmelden →', about: 'Worum es geht', topics: 'Worüber wir sprechen',
        plus: 'Plus', schedule: 'Ablauf', scheduleNote: 'Die Zeiten können sich noch leicht verschieben.', speaker: 'Speaker',
        who: 'Für wen', venue: 'Ort', route: 'Route planen →', faq: 'Fragen & Antworten',
        glance: 'Auf einen Blick', date: 'Datum', time: 'Uhrzeit', place: 'Ort',
        formLabel: 'Anmeldung', formTitle: 'Sichere dir deinen Platz', formDesc: 'Dauert zwei Minuten. Wir prüfen jede Anmeldung und schreiben dir per E-Mail, ob du einen Platz hast.',
        closedNote: 'Die Anmeldung für dieses Event ist geschlossen.' },
      successTitle: 'Deine Anmeldung ist eingegangen',
      successText: 'Das ist noch keine feste Zusage. Wir schreiben dir per E-Mail, ob du einen Platz hast.'
    },
    contact: {
      subtitle: 'Fragen? Egal ob Studierende:r, Unternehmen oder einfach neugierig.',
      label: 'Frag uns alles', title: 'Frag uns alles',
      descA: 'Ob du Studierende:r bist und über einen Beitritt nachdenkst, ein Unternehmen, das über eine Partnerschaft nachdenkt, oder jemand mit einer Idee für ein Format. Schreib uns. Wir melden uns so schnell wie möglich.',
      inbox: { label: 'Schreib uns', addr: 'munichbusinesssociety@gmail.com', note: 'Ein Postfach für alles: Mitgliedschaft, Partnerschaften und alles andere.' },
      formLabel: 'Nachricht senden', formTitle: 'Wir lesen jede Nachricht',
      formText: 'Sag uns, wer du bist und was du suchst. Wir lesen jede Nachricht und antworten schnell.',
      findLabel: 'Wo du uns findest', findText: 'Wir treffen uns in ganz München statt auf einem Campus. Locations stehen bei jedem Event.',
      follow: 'Folgen: ',
      f: { firstname: 'Vorname', lastname: 'Nachname', email: 'E-Mail', role: 'Ich bin…', message: 'Deine Nachricht' },
      ph: { firstname: 'Dein Vorname', lastname: 'Dein Nachname', email: 'Deine E-Mail-Adresse', message: 'Was beschäftigt dich?' },
      roles: [ { v: 'student', label: 'Studierende:r' }, { v: 'company', label: 'Unternehmen' }, { v: 'founder', label: 'Unternehmer:in' }, { v: 'other', label: 'Sonstiges' } ],
      send: 'Absenden →', direct: 'Oder schreib uns direkt an munichbusinesssociety@gmail.com.',
      errFirstname: 'Bitte gib deinen Vornamen an.', errLastname: 'Bitte gib deinen Nachnamen an.', errEmail: 'Diese E-Mail-Adresse sieht nicht vollständig aus. Bitte prüf sie.', errMsg: 'Bitte gib eine Nachricht ein.',
      sending: 'Wird gesendet…',
      sendError: 'Beim Senden ist etwas schiefgelaufen. Schreib uns stattdessen direkt an munichbusinesssociety@gmail.com.',
      rateLimited: 'Zu viele Versuche in kurzer Zeit. Bitte warte eine Minute und versuch es dann noch einmal.',
      sentTitle: 'Nachricht gesendet', sentA: 'Wir melden uns so schnell wie möglich.'
    }
  }
};

/* Language resolution: remembered choice → <html lang> → default English.
   Exposed so the shell and every page agree on the same starting language. */
window.MBS_LANG_DEFAULT = 'en';
window.MBS_GET_LANG = function () {
  try {
    var saved = window.localStorage.getItem('mbs-lang');
    if (saved === 'en' || saved === 'de') return saved;
  } catch (e) { /* storage blocked (private mode / file://), fall through */ }
  /* Links in our emails carry ?lang=de|en, so a link opened in another
     browser still shows the language the visitor signed up in. */
  try {
    var asked = new URLSearchParams(window.location.search).get('lang');
    if (asked === 'en' || asked === 'de') return asked;
  } catch (e) { /* no URLSearchParams, fall through */ }
  return window.MBS_LANG_DEFAULT;
};
window.MBS_SET_LANG = function (lang) {
  try { window.localStorage.setItem('mbs-lang', lang); } catch (e) { /* ignore */ }
};

/* Form backend (Join, Event registration, Contact, Newsletter — see worker/README.md). Points at
   a local Worker when the site itself is being served from localhost (see
   worker/README.md's "Local development"), and at the deployed Worker
   otherwise. */
window.MBS_API_BASE = (function () {
  var host = window.location.hostname;
  var isLocal = host === 'localhost' || host === '127.0.0.1';
  return isLocal
    ? 'http://localhost:8787'
    : 'https://mbs-website.nicrporter.workers.dev';
})();
window.MBS_API_ENDPOINT = window.MBS_API_BASE + '/submit';

/* Version of the newsletter consent text (nl.consent above) and of the
   privacy notice it links to. Sent with every signup; the Worker only accepts
   its own NEWSLETTER_CONSENT_VERSION (worker/src/lib/newsletter.js). Change
   both when the consent wording changes; worker/test/newsletter.test.js
   checks that they match. */
window.MBS_NEWSLETTER_CONSENT_VERSION = '2026-12-15';

/* POSTs a body to the Worker and resolves to {ok, error?, errors?, ...data}.
   Never rejects: a network failure or timeout resolves to {ok:false}. */
function mbsPost(url, body) {
  var hasAbort = typeof AbortController !== 'undefined';
  var controller = hasAbort ? new AbortController() : null;
  var timeoutId = controller ? setTimeout(function () { controller.abort(); }, 15000) : null;

  return fetch(url, {
    method: 'POST',
    body: body,
    signal: controller ? controller.signal : undefined
  }).then(function (res) {
    if (timeoutId) clearTimeout(timeoutId);
    return res.json().catch(function () { return {}; }).then(function (data) {
      if (res.ok && data && data.ok) return { ok: true, already: !!data.already };
      return { ok: false, error: (data && data.error) || 'server_error', errors: data && data.errors };
    });
  }).catch(function (err) {
    if (timeoutId) clearTimeout(timeoutId);
    return { ok: false, error: (err && err.name === 'AbortError') ? 'timeout' : 'network_error' };
  });
}

/* Shared submit helper for all four forms. Appends the bookkeeping fields
   the Worker expects (form type, current language, and whatever honeypot/
   timestamp fields that form's own JSX already put in `formData`), posts as
   multipart/form-data (do NOT set a Content-Type header — the browser sets
   the multipart boundary itself), and resolves to a plain {ok, error?,
   errors?} shape every form's onSubmit can branch on the same way. */
window.MBS_SUBMIT_FORM = function (formData, formType) {
  formData.set('formType', formType);
  formData.set('mbs_lang', window.MBS_GET_LANG());
  return mbsPost(window.MBS_API_ENDPOINT, formData);
};

/* The buttons on /newsletter/ and /newsletter/unsubscribe/. action is
   'confirm' or 'unsubscribe'; the token comes from the link in the email.
   Form encoded, so the browser sends no preflight, same as the forms. */
window.MBS_NEWSLETTER_POST = function (action, token) {
  return mbsPost(window.MBS_API_BASE + '/newsletter/' + action, new URLSearchParams({ token: token }));
};

/* Arm motion before React renders (so the hero's entrance never flashes). Adds
   `mbs-motion` to <html> only when the visitor hasn't asked for reduced motion;
   the CSS gates every load animation on it. The scroll-reveal engine in
   screens/_patches.jsx adds its own `mbs-reveal` class separately. */
(function () {
  try {
    if (!window.matchMedia || !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.documentElement.classList.add('mbs-motion');
    }
  } catch (e) { /* no matchMedia, leave motion off rather than risk a flash */ }
})();

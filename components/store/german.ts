import type { StoreFacts, StoreText } from './facts';

const list = new Intl.ListFormat('de-DE');
const day = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long' });

const dayWords = (count: number) => (count === 1 ? 'einem Tag' : `${count} Tagen`);

const visibility = {
  admins: 'Die Nutzungszahlen sehen nur Admins.',
  owners: 'Die Nutzungszahlen sehen Admins und, für ihre eigenen Werkzeuge, die Verantwortlichen.',
  everyone: 'Die Nutzungszahlen sehen alle, die sich hier anmelden können.',
} satisfies Record<StoreFacts['usageVisibility'], string>;

export const cutInGerman = ({ retentionDays, retentionCut }: StoreFacts) =>
  retentionCut &&
  `Ab dem ${day.format(retentionCut.at)} werden Aktivitäten nur noch ${retentionCut.days === 1 ? 'einen Tag' : `${retentionCut.days} Tage`} statt ${retentionDays} Tage aufbewahrt. Alles Ältere wird dann gelöscht.`;

export const inGerman = (facts: StoreFacts): StoreText => ({
  title: 'Was wir speichern',
  intro: `Was diese App über Personen bei ${facts.companyName} speichert und wer es sehen kann.`,
  recorded: {
    title: 'Was aufgezeichnet wird',
    points: [
      'Jede Nutzung eines Werkzeugs, im Browser oder über eine KI-App, und jeder Versuch einer KI-App, der nicht erlaubt war: wer, mit welcher KI-App, welche Aktion, wann, wie es ausging und wann Sie zugestimmt haben. Was Sie auf der Website eines Werkzeugs selbst tun, wird hier nicht aufgezeichnet, nur dass Sie sie von hier aus geöffnet haben. Bei Cloud-Apps nicht einmal das.',
      'Was gesendet wurde, zum Beispiel eine Fahrtnummer, und der Grund, den die KI-App für eine Änderung angegeben hat. Was wie ein Passwort, ein Schlüssel oder eine Kartennummer aussieht, wird unkenntlich gemacht. Wer ein Werkzeug verantwortet, kann abschalten, dass Gesendetes gespeichert wird. Bei einer Cloud-App legt das zu Beginn fest, wer sie hinzufügt.',
      'Anfragen: der Grund, was die KI-App tun wollte, Rückfragen und Antworten, wer entschieden hat und was dazu geschrieben wurde. Außerdem die Erlaubnis für eine einzelne Aktion, wofür sie galt und ob sie genutzt wurde.',
      'Tabellen, die jemand hier eingefügt hat: alles, was darin steht, und wer sie wann eingefügt hat. Weggelassene Spalten werden gar nicht erst an uns gesendet. Wer die Tabelle hier im Browser ändert, wird wie bei jeder anderen Nutzung aufgezeichnet, mit dem alten und dem neuen Wert.',
      'Wünsche nach neuen Werkzeugen: was Sie geschrieben haben, wer es auch möchte, und die Antwort.',
      'Änderungen an Zugängen, Gruppen, Werkzeugen, Vertretungen und Einstellungen, wer sie gemacht hat und wen sie betreffen.',
      'Ihr Name, Ihre dienstliche E-Mail-Adresse, Ihr Team, Ihre Gruppen, die Kennung Ihres WorkOS-Kontos, ob Sie Admin oder gesperrt sind, und wer Sie bis wann vertritt.',
      'Ihre verbundenen KI-Apps: ihre Namen, die Namen Ihrer persönlichen Schlüssel, wann sie zuletzt genutzt wurden und was Sie ihnen in welchem Werkzeug erlauben. Auch, wann eine angehalten wurde, weil sie festzuhängen schien.',
      'Wenn Sie Mitteilungen einschalten: die Adresse, die Ihr Browser uns für jedes Gerät gibt, dessen Name, zum Beispiel „Chrome on Mac“, und ob eine Mitteilung sagen darf, worum es geht. Dass Sie sie eingeschaltet, ausgeschaltet oder geändert haben, wann und auf welchem Gerät, bleibt bei den Änderungen oben gespeichert.',
      'Zahlen ohne Namen: wie oft jedes Werkzeug im Monat genutzt wird und über welche KI-Apps, und wie viele Anfragen und Änderungen es gab. Bis zum Monatsende speichern wir auch, wer welches Werkzeug genutzt hat und wer eine KI-App genutzt hat, damit etwas ändern wollte oder auf eine Anfrage ein Ja bekommen hat. Während eines Pilotbetriebs speichern wir dasselbe für dessen Gruppe und Werkzeuge, bis er endet. Das dient nur dazu, Personen zu zählen.',
      'Das Ergebnis eines Pilotbetriebs: die Gruppe, ihre Größe, die Werkzeuge, Zahlen ohne Namen, die Entscheidung und welcher Admin sie festgehalten hat.',
      'Wenn jemand Ihre Aufzeichnung öffnet oder nachsieht, was in einem Werkzeug passiert ist: wer, wann, warum, wonach gesucht wurde und wer zugestimmt hat.',
    ],
  },
  notRecorded: {
    title: 'Was nicht aufgezeichnet wird',
    points: [
      'Was ein Werkzeug geantwortet hat, außer einer kurzen Fehlermeldung.',
      'Wer eine eingefügte Tabelle hier im Browser angesehen hat. Das Nachschlagen über eine KI-App wird aufgezeichnet.',
      'Ihre Gespräche mit einer KI-App.',
      'Passwörter. Ihre persönlichen Schlüssel sind so gespeichert, dass niemand sie lesen kann, auch kein Admin.',
    ],
  },
  whoSees: {
    title: 'Wer es sehen kann',
    points: [
      'Ihre Führungskraft kann das nicht sehen. Das können nur Sie, es sei denn, ein Admin oder die für ein Werkzeug verantwortliche Person sieht mit einer Begründung nach. Dann sehen Sie, wer es war und warum.',
      `Admins können Ihre gesamte Aufzeichnung öffnen. ${facts.admins.length === 1 ? 'Einziger Admin ist' : 'Admins sind'} ${list.format(facts.admins)}.`,
      'Wenn in einem Werkzeug etwas schiefgegangen ist, können die verantwortliche Person oder ein Admin mit einer Begründung nach Wörtern suchen, über höchstens 7 Tage. Sie sehen dann 30 Minuten lang, wer etwas Passendes getan hat. Sind Sie darunter, finden Sie das unter „My activity“.',
      facts.guardian
        ? `${facts.guardian} muss jedes Mal zustimmen, bevor jemand eine Aufzeichnung öffnet oder in einem Werkzeug sucht. Niemand kann allein nachsehen, und nur mit Zustimmung von ${facts.guardian} kann diese Regel enden.`
        : 'Das Unternehmen kann eine zweite Person benennen, zum Beispiel aus dem Betriebsrat, die jedes Mal zustimmen muss. Zurzeit ist niemand benannt. Ein Admin oder die verantwortliche Person eines Werkzeugs kann also allein nachsehen.',
      'Wer ein Werkzeug verantwortet, die Vertretung und Admins sehen, wer es nutzen darf, und die Anfragen dazu. Was Sie damit getan haben, sehen die Verantwortlichen auf keinem anderen Weg.',
      'Eine Ausnahme, ohne Namen: Wer für ein Werkzeug eine Grenze festlegt, zum Beispiel „Erstattungen bis 50 Euro“, sieht Betrag und Zeitpunkt der letzten 50 Nutzungen durch KI-Apps und derer vom Tag davor und wie viel in den letzten 24 Stunden ohne Rückfrage lief, aber nicht, wer es war oder wofür. Wenn Sie um etwas bitten, das nicht hineinpasst, steht dabei, an welchem Teil der Grenze es liegt und wie viel schon an dieselbe Kundin oder denselben Kunden ging, aber nicht durch wen.',
      'Admins sehen, ob Sie sich hier schon einmal angemeldet haben, alle Änderungen an Zugängen und Einstellungen, welche KI-Apps Sie verbunden haben, wann diese zuletzt genutzt wurden und wann Sie einer erlaubt haben, etwas ohne Rückfrage zu tun, und die Wünsche nach neuen Werkzeugen.',
      'Was in einer eingefügten Tabelle steht: alle, für die sie geöffnet wurde. Ihren Namen und wofür sie laut der verantwortlichen Person da ist: alle, die sich hier anmelden können, und deren KI-Apps.',
      'Alle, die sich hier anmelden können, können Ihren Namen, Ihr Team, Ihre dienstliche E-Mail-Adresse und Ihre Gruppen nachschlagen.',
      `${visibility[facts.usageVisibility]} Werkzeuge, die weniger als 5 Personen genutzt haben, zeigen keine Zahlen.`,
      'Wer den Server betreibt, kann die Datenbank direkt lesen. Das zeichnet diese App nicht auf.',
    ],
  },
  howLong: {
    title: 'Wie lange',
    points: [
      `Ihre Aktivitäten werden nach ${dayWords(facts.retentionDays)} gelöscht, ebenso KI-Apps, mit denen Sie sich angemeldet, die Sie aber so lange nicht genutzt haben. Eine kürzere Frist wird 7 Tage vorher angekündigt.`,
      'Solange eine Aktion läuft oder auf Ihr Ja wartet, können ihre Einzelheiten vollständig gespeichert sein. Das gilt auch für eine Aktion, die Sie angefragt haben, bis 10 Minuten nach der Antwort oder bis 15 Minuten nach der Nutzung der Erlaubnis dafür. Brauchte sie Ihr Ja, werden die Einzelheiten und die Antwort 15 Minuten nach dem Ende gelöscht.',
      'Was in einer eingefügten Tabelle steht, bleibt, bis die verantwortliche Person oder ein Admin die Tabelle entfernt oder durch eine neuere Version ersetzt.',
      'Ein Gerät für Mitteilungen wird 10 Minuten, nachdem Sie es entfernen oder sich dort abmelden, gelöscht. So bekommt es darüber noch eine letzte Mitteilung. Es wird auch gelöscht, wenn Sie gesperrt werden oder es nicht mehr erreichbar ist. Was in einer Mitteilung steht, wird erst beim Senden zusammengestellt und nicht aufbewahrt.',
      'Anfragen, Wünsche, Änderungen, wer Ihre Aufzeichnung angesehen hat, die Namen Ihrer Schlüssel und die Zahlen ohne Namen bleiben. Sie bleiben auch dann, wenn Sie das Unternehmen verlassen, zusammen mit Ihrem Namen.',
    ],
  },
  services: {
    title: 'Welche externen Dienste etwas erhalten',
    receives: [
      {
        name: 'Convex',
        what: 'Ein Cloud-Dienst, auf dem unsere Datenbank und unser Server laufen. Dort liegt alles, was auf dieser Seite steht.',
      },
      {
        name: 'WorkOS',
        what: 'Ein Anmeldedienst. Erhält Ihren Namen, Ihre dienstliche E-Mail-Adresse, wann Sie sich anmelden und welche KI-Apps Sie über den Browser verbunden haben. Er übermittelt auch Personen und Gruppen aus dem Firmenverzeichnis.',
      },
      ...(facts.usesComposio
        ? [
            {
              name: 'Composio',
              what: 'Stellt für Sie die Verbindung zu Cloud-Apps her. Erhält, was KI-Apps dorthin senden und was zurückkommt, und bewahrt es bis zu einem Jahr auf, wenn das dort nicht abgeschaltet ist. Dort liegt auch die Verbindung zu Ihrem Konto in jeder App.',
            },
          ]
        : []),
      ...(facts.sendsEmail
        ? [
            {
              name: 'Resend',
              what: 'Verschickt unsere E-Mails, zum Beispiel zu Anfragen und Sperren. Erhält Ihre E-Mail-Adresse und den Text der E-Mail.',
            },
          ]
        : []),
      {
        name: 'Hersteller Ihres Browsers',
        what: 'Nur wenn Sie Mitteilungen einschalten. Google, Apple, Mozilla oder Microsoft bringt sie auf Ihr Gerät und sieht, dass und wann diese App Ihnen eine geschickt hat. Der Text ist verschlüsselt, nur Ihr Gerät kann ihn lesen.',
      },
    ],
    note: 'Die KI-App, die Sie nutzen, gehört nicht zu dieser App. Was sie speichert, hängt von ihr und ihren Einstellungen ab.',
  },
});

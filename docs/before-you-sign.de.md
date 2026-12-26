# Bevor Sie unterschreiben

[In English](before-you-sign.md)

Was Geschäftsführung, IT-Leitung und Betriebsrat wissen sollten, bevor ein Unternehmen diese Software einsetzt. Die Preise stammen vom 26. Dezember 2026 von den Seiten der Anbieter. Was als „Schätzung“ gekennzeichnet ist, haben wir selbst gerechnet. Noch kein Unternehmen hat die Software monatelang genutzt. Nehmen Sie die Angaben zu Aufwand und Nutzung deshalb als Ausgangspunkt, nicht als Erfahrungswerte.

## Das Wichtigste in Kürze

- Die Software ist kostenlos und quelloffen (MIT-Lizenz). Sie bezahlen die Dienste, auf denen sie läuft: bei 300 Personen etwa 70 bis 100 US-Dollar im Monat, dazu 250, wenn Sie Ihre Firmenanmeldung und Ihr Verzeichnis über WorkOS anbinden. Schätzung.
- Sie betreiben sie selbst. Es gibt keinen Bereitschaftsdienst und keinen Vertrag mit denen, die sie geschrieben haben.
- Ihre Werkzeuge bleiben, wo sie sind. Wenn Sie aufhören, müssen Sie nichts zurückholen.
- Kein externes Sicherheitsunternehmen hat sie geprüft, und nur Teile davon wurden mit echten Konten ausprobiert. Siehe „Was nicht getestet wurde“.
- Fangen Sie mit einer Gruppe und drei Werkzeugen für 30 Tage an. Der Plan steht am Ende dieser Seite.

Die Oberfläche der App ist auf Englisch. Namen von Seiten und Schaltflächen stehen hier deshalb so, wie Sie sie dort finden.

## Was der Betrieb kostet

Pro Monat, in US-Dollar, ohne Steuern. Die Lizenzen für Claude, ChatGPT oder Cursor sind nicht enthalten.

| Dienst                        | Wofür                                            | 50 Personen | 300 Personen | 900 Personen |
| ----------------------------- | ------------------------------------------------ | ----------- | ------------ | ------------ |
| Convex                        | Datenbank, Server, Adresse für KI-Apps           | 0 bis 25    | 25           | 25 bis 50    |
| Composio                      | Verbindung zu Cloud-Apps                         | 0 bis 29    | 29 bis 36    | 47 bis 187   |
| Webhosting                    | Die Webseiten                                    | 15 bis 20   | 15 bis 20    | 15 bis 20    |
| Resend                        | E-Mails zu Anfragen                              | 0           | 0 bis 20     | 0 bis 20     |
| **Ohne Ihre Firmenanmeldung** |                                                  | 15 bis 75   | 70 bis 100   | 85 bis 280   |
| WorkOS Single Sign-on         | Anmelden mit dem Firmenkonto                     | 125         | 125          | 125          |
| WorkOS Directory Sync         | Personen und Gruppen kommen und gehen von selbst | 125         | 125          | 125          |
| **Mit beidem**                |                                                  | 265 bis 325 | 320 bis 350  | 335 bis 530  |

Die Summen sind gerundet. Beim Webhosting ist ein Euro mit etwa 1,20 Dollar gerechnet.

So ist geschätzt: 60 % der Personen haben eine KI-App, die an 21 Arbeitstagen je 20 Aktionen ausführt. Das sind 12.600 Aktionen im Monat bei 50 Personen, 75.600 bei 300 und 226.800 bei 900. Die Hälfte davon geht an Cloud-Apps. Eine Aktion löst in Convex etwa zehn Funktionsaufrufe aus und liest rund 100 KB. Wird fünfmal so viel genutzt, steigt vor allem der Posten Composio.

Was die Anbieter veröffentlichen:

| Anbieter   | Preis am 26. Dezember 2026                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Quelle                                                                                                                                                                       |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Convex     | Professional kostet 25 Dollar pro Entwicklerplatz und enthält 25 Millionen Funktionsaufrufe, 50 GB Speicher und 50 GB Lesen und Schreiben in der Datenbank. Starter kostet nichts und enthält 1 Million Aufrufe. Darüber wird nach Verbrauch abgerechnet, in Irland 30 % teurer als in den USA. Tägliche Sicherungen gibt es erst mit Professional.                                                                                                                                                                                            | [convex.dev/pricing](https://www.convex.dev/pricing), [Regionen](https://docs.convex.dev/production/regions), [Sicherungen](https://docs.convex.dev/database/backup-restore) |
| WorkOS     | Die Anmeldung ist bis 1 Million Nutzende im Monat kostenlos. Single Sign-on und Directory Sync kosten je Verbindung 125 Dollar, egal für wie viele Personen. Eine eigene Domain auf der Anmeldeseite kostet 99.                                                                                                                                                                                                                                                                                                                                | [workos.com/pricing](https://workos.com/pricing), [wie Verbindungen abgerechnet werden](https://workos.com/blog/estimate-sso-scim-costs)                                     |
| Composio   | Hobby kostet nichts, Pro 29 Dollar mit 29 Dollar Guthaben. Beide enthalten 100.000 Aufrufe im Monat, davon 20.000 über die Anmeldung, die Composio selbst für eine App bereitstellt. Danach kostet ein solcher Aufruf bei den meisten Apps 0,0005 Dollar, bei Gmail oder Slack 0,002 und bei einigen anderen 0,01. Mit einer eigenen Anmelde-App sind die ersten 100.000 enthalten, danach kostet jeder Aufruf 0,0003. Eingaben und Ergebnisse nicht zu speichern kostet 0,0001 pro Aufruf. Die Seite kündigt an, dass sich die Preise ändern. | [composio.dev/pricing/platform](https://composio.dev/pricing/platform)                                                                                                       |
| Webhosting | Vercel Pro kostet 20 Dollar pro Entwicklerplatz. Ein kleiner Server bei Hetzner in Deutschland mit 2 GB kostet 11,99 Euro ohne Mehrwertsteuer.                                                                                                                                                                                                                                                                                                                                                                                                 | [vercel.com/pricing](https://vercel.com/pricing), [hetzner.com](https://www.hetzner.com/cloud/regular-performance/)                                                          |
| Resend     | 3.000 E-Mails im Monat und 100 am Tag sind kostenlos, 50.000 kosten 20 Dollar.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | [resend.com/pricing](https://resend.com/pricing)                                                                                                                             |

Darauf können Sie verzichten: auf Composio, wenn Sie nur Werkzeuge im eigenen Netz nutzen, auf Resend, wenn die Verantwortlichen selbst in der App nachsehen, und auf beide WorkOS-Verbindungen, wenn Sie Personen von Hand einladen. Dann muss jemand die Personen sperren, die das Unternehmen verlassen.

## Wie viele Stunden es braucht

Alles Schätzungen.

| Wer                                           | Einrichtung                                                                                 | Danach, bei 300 Personen                                             | Danach, bei 900 Personen                                                                   |
| --------------------------------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Jemand aus der IT mit Erfahrung im Webhosting | 1 bis 2 Tage, mehr mit Werkzeugen im Firmennetz                                             | 1 bis 2 Stunden pro Woche, dazu 1 bis 2 Stunden im Monat für Updates | 3 bis 5 Stunden pro Woche, dazu 1 bis 2 Stunden im Monat für Updates                       |
| Die Admins zusammen                           | Einen halben Tag, um Verantwortliche und Gruppen festzulegen, bei 900 Personen 1 bis 2 Tage | In den Stunden oben enthalten                                        | In den Stunden oben enthalten                                                              |
| Verantwortliche für ein Werkzeug              | 30 Minuten, um festzulegen, was KI-Apps dürfen                                              | Wenige Minuten pro Anfrage                                           | Wenige Minuten pro Anfrage, bis zu 2 Stunden pro Woche bei einem Werkzeug, das alle wollen |
| Jede Person                                   | 5 bis 10 Minuten, um eine KI-App zu verbinden                                               | Nichts                                                               | Nichts                                                                                     |
| Geschäftsführung                              | Eine Stunde für die Entscheidung, mit dieser Seite und „What we store“                      | 15 Minuten im Quartal mit der Seite „The last three months“          | Genauso viel                                                                               |

Bei 900 Personen sollten Sie das Firmenverzeichnis anbinden. Ausgeschiedene von Hand zu sperren wird als Erstes vergessen.

## Wer wofür verantwortlich ist

| Wer                                                | Wofür                                                                                                                                          |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Geschäftsführung                                   | Die Entscheidung, die Verträge mit den Diensten und die Vereinbarung mit dem Betriebsrat                                                       |
| Admins, mindestens zwei                            | Personen, Gruppen, Einstellungen, Updates, Sicherungen und Anfragen, die niemand beantwortet                                                   |
| Verantwortliche für ein Werkzeug                   | Wer es nutzen darf, welche Aktionen KI-Apps ausführen dürfen, welche immer eine Bestätigung brauchen und ob aufgezeichnet wird, was sie senden |
| Jede Person                                        | Was die eigene KI-App mit den eigenen Zugängen macht, und jede Änderung, die sie bestätigt hat                                                 |
| Convex, WorkOS, Composio, Resend und Ihr Webhoster | Den Betrieb des eigenen Dienstes, soweit Ihr Vertrag das zusagt                                                                                |
| Wer diese Software geschrieben hat                 | Nichts, worauf Sie sich vertraglich berufen könnten. Siehe „Wer hilft“                                                                         |

Schließen Sie mit jedem Dienst einen Vertrag zur Auftragsverarbeitung, bevor echte Namen in die App kommen. Welcher Dienst was erhält, steht in der App auf der Seite „What we store“. Sie können sie ausdrucken, auf Deutsch und auf Englisch.

Was Personen tun, wird mit ihrem Namen aufgezeichnet. Dazu gehört auch, was eine KI-App genau gesendet hat, zum Beispiel der Name einer Kundin. Bei internen Werkzeugen können die Verantwortlichen das abschalten, bei einer Cloud-App entscheiden Sie es beim Hinzufügen. Der Betriebsrat hat dabei in der Regel mitzubestimmen (§ 87 Abs. 1 Nr. 6 BetrVG). Diese Seite ist keine Rechtsberatung.

## Was nicht getestet wurde

- **Echte Konten, nur zum Teil.** Anmeldung, Firmenverzeichnis, Cloud-Apps und E-Mails wurden überwiegend mit Attrappen getestet, die so antworten, wie die Anbieter es beschreiben. Rechnen Sie damit, dass Sie beim Einrichten nachbessern müssen.
- **KI-Apps.** Claude Code wurde wirklich ausprobiert, ChatGPT und Cursor nicht.
- **Sicherheit.** Kein externes Unternehmen hat den Code geprüft oder einen Einbruch versucht. Für die Zugriffsregeln gibt es automatische Tests. Geschrieben haben sie dieselben, die auch die Regeln geschrieben haben.
- **Größe.** Niemand hat gemessen, wie sich die App verhält, wenn Hunderte gleichzeitig damit arbeiten.
- **Dauer.** Kein Unternehmen hat sie monatelang genutzt. Was nach einem halben Jahr stört, weiß niemand.
- **Bedienung.** Mit einem echten Screenreader wurde sie nicht ausprobiert, auf Telefonen nur simuliert.

Ist einer dieser Punkte für Sie wichtig, testen Sie ihn vor dem Pilotbetrieb selbst oder beauftragen Sie jemanden damit.

## Wenn jemand einbricht

Diese App ist eine Tür zu vielen Werkzeugen. Dadurch sehen Sie leicht, was passiert, und können es schnell anhalten. Es macht die Tür aber auch zu einem lohnenden Ziel. Wie schlimm es wird, hängt davon ab, was gestohlen wird.

| Was gestohlen wird                                                                     | Was jemand damit tun kann                                                                                                                                        | Was den Schaden begrenzt                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Der Schlüssel oder die Verbindung einer KI-App                                         | In jedem Werkzeug nachschlagen, das für diese Person offen ist, und Änderungen ausführen, die ohne Rückfrage laufen                                              | Änderungen, die eine Bestätigung brauchen, warten im Browser auf die Person. Zu viele Aufrufe in kurzer Zeit werden abgewiesen. Alles wird mit dem Namen der Person aufgezeichnet.                                                                                                           |
| Das Konto einer Person                                                                 | Dasselbe, außerdem Änderungen bestätigen und weitere KI-Apps verbinden                                                                                           | Es geht nur, was diese Person darf. Am besten schützt Ihre Firmenanmeldung mit zweitem Faktor.                                                                                                                                                                                               |
| Das Konto eines Admins                                                                 | Werkzeuge für andere Personen und Gruppen öffnen, weitere Admins ernennen, mit einer Begründung Aufzeichnungen öffnen, Einstellungen ändern                      | Solange es einen zweiten Admin gibt, kann ein Admin kein Werkzeug nur für sich selbst öffnen. Jeder Schritt steht unter „Changes“, über manche werden die anderen Admins per E-Mail informiert. Für Aufzeichnungen braucht es eine zweite Zustimmung, wenn Sie jemanden dafür benannt haben. |
| Der Schlüssel des Verbindungsprogramms in Ihrem Netz                                   | Anstelle Ihrer internen Werkzeuge antworten und mitlesen, was KI-Apps dorthin schicken                                                                           | Von sich aus kann es nichts auslösen. Wertvoller ist der Rechner, auf dem es läuft, denn dort liegen die Schlüssel Ihrer internen Werkzeuge.                                                                                                                                                 |
| Der Zugang zum Server, also zum Convex-Projekt oder zu den Schlüsseln, die dort liegen | Alles lesen, was diese App speichert, mit Namen. Die Regeln ändern. Jedes verbundene Cloud-Konto benutzen, ohne Bestätigung und ohne Aufzeichnung in dieser App. | In dieser App nichts. Geben Sie diesen Zugang höchstens zwei Personen, mit zweitem Faktor.                                                                                                                                                                                                   |
| Composio selbst                                                                        | Die verbundenen Cloud-Konten benutzen und lesen, was gesendet und geantwortet wurde                                                                              | In dieser App nichts. Verbinden Sie nur Apps, die Sie brauchen, und mit Konten, die nicht mehr dürfen als nötig.                                                                                                                                                                             |

Das ist in dieser App nicht zu holen: Passwörter, lesbare persönliche Schlüssel, Gespräche mit KI-Apps und Antworten der Werkzeuge, abgesehen von den letzten 15 Minuten. Composio kann Antworten von Cloud-Apps bis zu einem Jahr aufbewahren. Ihre Werkzeuge und deren Daten bleiben, wo sie sind.

Was Sie als Erstes tun, in dieser Reihenfolge:

1. Drücken Sie „Pause all AI apps“. Das hält alle KI-Apps sofort an. Im Browser können alle weiterarbeiten.
2. Sperren Sie unter „Access“ die betroffene Person oder den betroffenen Admin („Pause“). Damit endet der Zugang zu dieser App, und die KI-Apps werden getrennt.
3. Könnte der Server oder ein Dienst betroffen sein: Erstellen Sie bei Convex, WorkOS, Composio und Resend neue Schlüssel und löschen Sie die alten, löschen Sie bei Composio die verbundenen Konten und stoppen Sie das Verbindungsprogramm.
4. Laden Sie „Changes“ für die fraglichen Tage herunter. Suchen Sie nach Öffnungen, neuen Admins und neuen Verbindungen, die niemand erklären kann. Sehen Sie auch in den betroffenen Werkzeugen selbst nach. Aktionen werden nach der eingestellten Zahl von Tagen gelöscht, warten Sie also nicht.
5. Informieren Sie Ihre Datenschutzbeauftragte oder Ihren Datenschutzbeauftragten. Sind personenbezogene Daten betroffen, müssen Sie das unter Umständen innerhalb von 72 Stunden der Aufsichtsbehörde melden (Art. 33 DSGVO).

Legen Sie fest, wer das übernimmt, bevor echte Namen in die App kommen, und probieren Sie Schritt 1 einmal aus.

## Was passiert, wenn etwas ausfällt

| Ausfall                               | Was nicht mehr geht                                                                                                                                                                                  | Was weiter funktioniert                                        |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Convex                                | KI-Apps können hier nichts nutzen und nichts anfragen. Interne Werkzeuge, die den Zugang hier prüfen, lassen niemanden hinein.                                                                       | Ihre Werkzeuge selbst, für alle, die sich dort direkt anmelden |
| Webhosting                            | Niemand kann Anfragen beantworten oder Änderungen bestätigen. Änderungen, die eine Bestätigung brauchen, finden also nicht statt.                                                                    | KI-Apps können in offenen Werkzeugen nachschlagen              |
| WorkOS                                | Niemand kann sich neu anmelden, und KI-Apps, die sich über den Browser anmelden, hören bald auf zu arbeiten. Personen und Gruppen werden nicht aktualisiert, es wird deswegen aber niemand entfernt. | KI-Apps mit persönlichem Schlüssel                             |
| Composio                              | Aktionen in Cloud-Apps schlagen fehl und melden das                                                                                                                                                  | Interne Werkzeuge, Anfragen und die Cloud-Apps selbst          |
| Das Verbindungsprogramm in Ihrem Netz | Aktionen in internen Werkzeugen schlagen nach etwa 20 Sekunden fehl und melden das                                                                                                                   | Alles andere                                                   |
| Resend                                | E-Mails zu Anfragen kommen nicht an                                                                                                                                                                  | Die Anfragen stehen weiter in der App                          |

War eine Änderung gerade unterwegs, als etwas ausfiel, steht in der Aufzeichnung, dass unklar ist, ob sie angekommen ist. Niemandem wird gemeldet, sie habe geklappt.

Was die Anbieter zusagen: Convex garantiert Verfügbarkeit nur mit Business oder Enterprise, ab 2.500 Dollar im Monat. WorkOS und Composio tun das nur in ihren größeren Verträgen. Bei den Preisen oben haben Sie keine solche Zusage.

## Wie Sie mit Ihren Daten aussteigen

1. Führen Sie `npx convex export --prod --path .` mit Zugang zu Ihrer Installation aus. Sie erhalten eine ZIP-Datei mit allen Tabellen: Personen, Gruppen, Zugänge, Anfragen, Änderungen und die noch aufbewahrten Aktionen.
2. Schalten Sie die Werkzeuge in der App ab, oder bitten Sie alle, die Adresse aus ihren KI-Apps zu entfernen. Die Werkzeuge funktionieren weiter, denn die Zugänge in den Werkzeugen selbst hat diese App nie verändert.
3. Stellen Sie interne Werkzeuge, die bei dieser App nachfragen, wer hineindarf, vorher auf ihre eigene Prüfung zurück. Sonst kommt niemand mehr hinein.
4. Stoppen Sie das Verbindungsprogramm und löschen Sie danach das Projekt bei Composio, die Umgebung bei WorkOS und die Installation bei Convex. Composio kann Eingaben und Ergebnisse bis zu einem Jahr aufbewahren, wenn das nicht abgeschaltet ist. Verlangen Sie deshalb die Löschung.

Den Code dürfen Sie behalten und ändern. Convex lässt sich auch auf einem eigenen Server betreiben, mit dieser App wurde das aber nicht ausprobiert.

## Wer hilft

Es gibt keinen Bereitschaftsdienst. Die Software ist quelloffen: Sie können ein Problem auf [GitHub](https://github.com/RaphaelMitas/knowledge-library/issues) melden, und vielleicht behebt es jemand, vielleicht nicht. Wenn Ihre Arbeit stillsteht, sobald diese App stillsteht, brauchen Sie im Haus oder bei einem Dienstleister jemanden, der TypeScript lesen kann und sich den Code vor dem Start angesehen hat.

## Ein Pilotbetrieb von 30 Tagen

Eine Gruppe, drei Werkzeuge, eine Seite mit Zahlen. Unter „This week“ öffnet die Schaltfläche „Set up a pilot“ die Werkzeuge und gibt Ihnen die Nachricht zum Verschicken. Was die Gruppe schon vorher durfte, schränkt der Pilotbetrieb nicht ein. Die App weist Sie darauf hin. „End the pilot“ zeigt das Ergebnis auf einer Seite zum Ausdrucken. Dort halten Sie auch die Entscheidung fest.

| Wann    | Was                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vorher  | Wählen Sie eine Gruppe von mindestens zehn Personen, die schon mit denselben Werkzeugen arbeiten. Nehmen Sie ein Werkzeug, in dem sie täglich nachschlagen, eines, in dem sie Kleinigkeiten ändern, und eines, für das sie anfragen müssen. Sprechen Sie mit dem Betriebsrat. Tragen Sie unter „The last three months“ ein, wie lange eine Anfrage nach einem Zugang heute dauert. Die Seite zum Pilotbetrieb zeigt das neben der neuen Zahl. |
| Tag 1   | Öffnen Sie die Werkzeuge nur zum Nachschlagen. Verschicken Sie die Nachricht. Setzen Sie sich zu zwei Personen, während sie ihre KI-App verbinden.                                                                                                                                                                                                                                                                                            |
| Woche 1 | Beantworten Sie jede Anfrage am selben Tag. Braucht jemand etwas nur ein Mal, erlauben Sie nur das. Fragen Sie, was nicht geklappt hat.                                                                                                                                                                                                                                                                                                       |
| Woche 2 | Erlauben Sie Änderungen in einem Werkzeug. Behalten Sie die Bestätigung für alles, was Geld kostet oder was Kundinnen und Kunden sehen.                                                                                                                                                                                                                                                                                                       |
| Woche 3 | Sehen Sie sich „The last three months“ und „What AI apps can change here“ mit den Verantwortlichen der Werkzeuge an.                                                                                                                                                                                                                                                                                                                          |
| Tag 30  | Drucken Sie die Seite hinter „End the pilot“ aus. Entscheiden Sie: weitermachen, etwas ändern oder aufhören. Wenn Sie aufhören, kann die App schließen, was der Pilotbetrieb geöffnet hat. Was seitdem jemand geändert hat, zum Beispiel in Woche 2, bleibt offen, bis Sie es selbst schließen.                                                                                                                                               |

Was Sie messen, und wo:

- Wie viele aus der Gruppe mitgemacht haben. „This week“ zeigt das bei Gruppen ab zehn Personen, sobald fünf dabei sind, damit niemand herausgelesen werden kann.
- Wie lange jemand auf ein Ja gewartet hat, verglichen mit dem, was Sie vorher eingetragen haben. Die Seite zeigt das, sobald fünf Personen ein Ja bekommen haben.
- Wie viele Änderungen bestätigt und wie viele abgelehnt wurden. Wird jede vierte abgelehnt, finden Sie heraus, warum, bevor Sie mehr öffnen.
- Fragen Sie fünf Personen: Welche Aufgabe erledigen Sie nicht mehr von Hand? Das kann die App nicht wissen.

Gute Gründe aufzuhören: Weniger als die Hälfte der Gruppe hat nach zwei Wochen mit Unterstützung mitgemacht, jemand kann nicht sagen, was eine Aktion im eigenen Werkzeug tut, oder es wurde etwas geändert, das niemand wollte.

# Hinweise für Claude

**Erster Schritt bei jeder Änderung** (Regel des Nutzers vom 2.1.2027): die Prüfliste durchgehen – `docs/pruefliste.md` im Repo
peBs-ha-assistent. Sind alle festen Regeln in dieser Karte enthalten und richtig umgesetzt, und stimmen die Hilfetexte hinter dem
Fragezeichen noch? Was fehlt oder falsch ist, gleich mit ändern und ihm danach sagen. Schnellprüfung (zeigt nur Abweichungen):
`python werkzeuge/karten_pruefen.py <Repo-Ordner>` im Repo peBs-ha-assistent.

## Versionsnummern und Releases

- Umbenannt am 28.12.2026: Das Repo hieß bis dahin `peBs-ha-news-nach-suchworten-und-lokalnews`. GitHub leitet alte Adressen weiter; der Marketplace
  behält in Home Assistant Ordner, Domain und Karten-Adresse unverändert – dort heißt also nichts neu.
- Jede Änderung an `custom_components/` bekommt eine neue Nummer `x.y.z` (Fehler → z, Funktion → y, Umstellung → x), gleich in `manifest.json`, `const.py` und `frontend/pebs-news-karte.js`.
- Nach dem Push auf `main` legt die Action „Release“ Tag und Release an; die Commit-Texte werden die Release-Notes (Betreff „x.y.z: Was ist neu“). Tags und Releases nicht von Hand anlegen.
- Installieren: auf das Release warten, im Marketplace `update_information` und `download`, dann den Neustart in die Neustart-Zentrale eintragen
  (`pebs_logs_auswertung.neustart`, Regeln in der CLAUDE.md von peBs-ha-logs-auswertung) – nie selbst neu starten.

## Prüfen

- `python -m pytest -q tests` (ohne Home Assistant, Attrappen in `tests/conftest.py`), `node --check` für die Karte.
- Scrollen im echten Browser: `python tests/browser_scrollen.py` (braucht Playwright mit Chromium, läuft nicht in der GitHub-Prüfung).

## Aufbau

- `lesen.py`: Feeds und Artikelseiten auswerten, Bezahlartikel erkennen. Bezahlschranken nie umgehen, auch wenn der Text in den Seitendaten steht.
- `logik.py`: Orte (`Umkreis`), Wortregeln (`einordnen`), Kategorien, doppelte Meldungen, `oeffentlich` (keine Abrufe ins Heimnetz).
- Stillstand (seit 1.9.2, Anlass 30.12.2026: Die Messung in peBs Logs-Auswertung zeigte beim Suchlauf 1 und 3 Sekunden Stillstand in
  `Umkreis.koennte`): `_ortsmuster` baut die Ortsnamen als Baum (`_baum`), nicht als flache Liste – Treffer gleich, rund 14-mal so
  schnell (1.520 erfundene Namen, Test `test_ortsmuster_wie_eine_einfache_liste`). `kern._vorauswahl` prüft die Einträge eines Feeds im
  Hintergrund. Was über alle Einträge, Orte oder Artikel rechnet, nie im Hauptablauf.
- Kategorien: nach jeder Änderung an `KATEGORIEN` oder `kategorie()` `KATEGORIEN_STAND` hochzählen, dann ordnet `kern.py` gespeicherte Artikel beim Start neu ein.
- Doppelte: `kern._suche_gleichen` vergleicht jeden neuen Artikel mit `artikel` und mit `gesehen` (verschwundene, 14 Tage gemerkt). Drei Regeln in `logik.py`: `gleiche_meldung` (fast gleicher Text oder Titel, bis 2 Tage), `gleiches_ereignis` (eigene Worte, bis 36 Stunden; Orte und Suchwörter zählen nicht als Beleg), `wiederholung` (neu datiert, ohne Zeitgrenze). Nach Änderungen daran `DOPPELTE_STAND` in `kern.py` hochzählen. `lesestand` hält „gelesen“ für Artikel, die nur wegen geänderter Wörter wegfielen.
- `netz.py`: alle Abrufe. Eigene Kennung, `robots.txt`, Pausen je Anbieter; Weiterleitungen einzeln geprüft.
- `kern.py`: Speicher, Suchlauf, Dienste. `geprueft` merkt sich je Adresse, warum sie nicht gezeigt wird, damit keine Seite zweimal geholt wird; nach Änderungen an Wörtern oder Umkreis werden „fremd“ und „gefiltert“ dort gelöscht.
- Wortliste `themen`: `ausschliessen`, `lokal`, `allgemein`. Finden + allgemein = Suchthema mit eigenem Knopf, Finden + lokal = Bedingung für den Umkreis, Ausschließen = Filter im angekreuzten Bereich.
- `PebsNewsMenue` in der Karte: Zahl am Menüpunkt `/pebs-news`. Hängt am Aufbau von `ha-sidebar` (`#sidebar-panel-<pfad>`, `.badge`) – nach Frontend-Umbauen prüfen.
- Google News wird nicht genutzt (dessen `robots.txt` erlaubt es nicht).
- Knöpfe, die Artikel nachladen (`mehr`, `gruppe-ganz`), rufen vor dem Zeichnen `_nachUnten(k)` auf: hält den Artikel über dem Knopf fest, sonst springt die Ansicht ans Ende der neuen Artikel.
- „Weiterleiten“ (seit 1.8.0, `_weiterleiten`): In der Android-App von Home Assistant gibt es kein `navigator.share` (WebView); die App startet aber `intent:`-Adressen (Quelltext geprüft 28.12.2026: `FrontendViewModel.onUrlIntercepted`), daher `teilenIntent` mit ACTION_SEND. Erkannt an der Browserkennung (`inAndroidApp`). Sonst `navigator.share`, sonst Zwischenablage. Werte im Intent immer mit `encodeURIComponent`. Einen Auswahl-Titel (createChooser) kann eine `intent:`-Adresse nicht mitgeben.
- „Beim Scrollen als gelesen markieren“ (seit 1.9.0; Schalter je Gerät, `localStorage` `pebs_news_scrollen`, Vorgabe an): `_beobachten` hängt einen `IntersectionObserver` an alle `.artikel.neu`, `_bewegt` markiert, was mindestens `GESEHEN_MS` im Bild war und oben hinausging. Rollt die Karte selbst (`PebsPosition` hält oder `frei`), zählt es nicht. `_wartet` = noch nicht gespeichert, `_abschicken` schickt gesammelt `alle_gelesen` mit `sammeln: true` (ein gemeinsames „Rückgängig“). `_bleibtNeu` = zurückgeholt, wird nicht noch einmal markiert. `_ruhigZeichnen` wartet, bis die Seite steht; `_nurGeaendertes` tauscht nur geänderte Zeilen der Liste. Knopf `rest` am Ende, weil die letzten Artikel nie hinausscrollen.
  - Wunsch des Nutzers (28.12.2026): wie in einer RSS-App, auch zugeklappt, wenn nur die Überschrift gelesen wird. Der Lesestand gilt für alle Nutzer des Dashboards, nur der Schalter je Gerät.
  - Gelesenes bleibt über `_bleibt` stehen, bis die Ansicht wechselt; sonst rutschte die Liste beim Scrollen weg. `kern._d_alle_gelesen` hängt Pakete mit `sammeln` an das vorige „Rückgängig“ an, wenn es höchstens `RUECKGAENGIG_MINUTEN` alt ist.
  - Geprüft am 28.12.2026 mit Chromium in Handy- und Tabletbreite; am selben Tag vom Nutzer am Handy bestätigt.
  - Vorlage für andere peBs-Karten mit Listen, ebenso `_nurGeaendertes` und `tests/browser_scrollen.py`.
- Karte: gemeinsame peBs-Bausteine (Position, Speichern, Aktualisieren, ✕, Markieren) unverändert aus den anderen Karten übernehmen. Neue Funktionen in `_erklaerungen` zugeklappt beschreiben.

## Öffentliches Repo

- Keine Schlüssel, Adressen, Suchwörter oder private Angaben des Nutzers in Code, Tests oder Commits.

## Dubletten (Regel für alle peBs-Integrationen, festgelegt am 27.12.2026)

- Wunsch des Nutzers: Vor jedem automatischen Anlegen oder Übernehmen prüfen, ob es das schon gibt.
  - Sicher doppelt: das neue Exemplar von selbst weg, das ältere bleibt mit allem, was daran hängt. Nur eine Meldung
    „… war eine Dublette“ – keine Aufgabe, zählt nirgends mit –, mit „Zurückholen“, wo es geht.
  - Unsicher: eine Frage „Ist das doppelt?“ mit Ja und Nein und beiden Dokumenten bzw. Einträgen direkt darunter
    (nebeneinander, am Handy untereinander). Nur dann eine Aufgabe.
  - Anderes Datum, anderer Betrag, andere Nummer oder eine andere Person im Haushalt: kein Doppel, keine Frage.
- Dokumente (Paperless, Synology Drive) prüft und löscht nur peBs Assistent; hier geht es um die eigenen Einträge.
  Vorbild: Repo peBs-ha-assistent, `dubletten_logik.py`, `dubletten.py`, in der Karte `_dublettenHtml` und
  `_dubletteFrageHtml` (dort in der CLAUDE.md: „Dubletten ab“).
- Diese Regel ist hier nur festgehalten. Was es in dieser Integration schon gegen Doppeltes gibt, steht oben; bei der
  nächsten passenden Änderung angleichen. Verlangt eine Regel oben ausdrücklich ein OK vor dem Löschen, vorher fragen.

## Aktualisieren-Knopf und „Zuletzt aktualisiert“ (feste Regel für alle peBs-Karten, 27.12.2026)

- Jeder Knopf, der Daten neu holt, nutzt den gemeinsamen Baustein `PebsAktualisieren` (Attribut `data-pebs-ak`, unverändert
  aus den anderen Karten): Solange es läuft, dreht sich das ⟳; danach kurz ✓ (grün) oder rot mit dem Grund. Holt die
  Integration von selbst Daten, setzt die Karte `data-pebs-ak="laeuft"`.
- Beim Knopf steht immer `pebsStand(zeit)`: „Zuletzt aktualisiert: TT.MM.JJJJ, HH:MM Uhr“ – mit Datum, nicht „Stand“,
  „heute“ oder „vor 5 Min.“. `zeit` ist der letzte gelungene Abruf der Integration; lädt der Knopf nur die Ansicht neu,
  der Zeitpunkt dieses Ladens. Nach dem Aktualisieren muss dort die neue Zeit stehen.
- `pebsStand` steht direkt hinter `PebsAktualisieren` und ist in allen peBs-Karten gleich.

## Veröffentlichung: Lizenz, Haftungsausschluss, keine echten Daten

Das Repo ist öffentlich. Seit 6.12.2026 gilt (so für alle peBs-Repos festgelegt):

- Lizenz MIT (Datei `LICENSE`). Die README endet mit dem Abschnitt „Haftungsausschluss“ (privates Hobbyprojekt,
  kostenlos und ohne Gewähr, Nutzung auf eigene Gefahr, darunter eine englische Zeile) – beim Überarbeiten der
  README stehen lassen.
- Tests, Beispiele und Kommentare nur mit erfundenen Namen und Orten (z. B. „Musterstadt“): keine echten Namen,
  Adressen, Koordinaten, Kennzeichen, Vertrags- oder Versichertennummern, Zugangsdaten oder Messwerte.
- Die Tests spielen in einer erfundenen Gegend (Musterdorf, Musterbrunn, Musterfeld, Rohr, Beispielheim; Mittelpunkt
  48,5/9,5). Keine echten Orte oder Koordinaten aus der Umgebung des Nutzers eintragen, auch nicht in Hilfetexten.

## Mit zwei Fingern zoomen (ab 1.12, gemeinsamer Baustein)

- Wunsch des Nutzers vom 2.1.2027: jede angezeigte oder geöffnete Datei (PDF, Bild, Foto) mit zwei Fingern größer und kleiner
  ziehen – Regel für alle peBs-Karten, auch für neue Stellen, die eine Datei zeigen.
- Baustein `PebsZoom` (steht vor „✕ zum Leeren“, Beschreibung in seinem Kopf) – gleich in Geräteverwaltung, Garantieablaufliste,
  Krankenkassenleistungen, Fahrtenbuch, Hausanalyse, Medikamente (Dexcom-Teil) und News; Änderungen überall mitziehen. Der
  peBs Assistent hat seit 1.120.0 ein eigenes Verfahren (`_fingerZoom`) mit gleichem Verhalten: 50 bis 500 %, knapp neben
  100 % rastet es ein, die Stelle zwischen den Fingern bleibt stehen.
- Hier: Titelbild eines geöffneten Artikels im Rahmen `.pebs-zb`.
- Erklärt zugeklappt unter „Wichtig zu wissen“ (Punkt „Mit zwei Fingern zoomen“).

## ✕ zum Leeren (gemeinsamer Baustein)

- Regel für alle peBs-Karten (Wunsch des Nutzers vom 8.12.2026): in jedem Eingabe- und Suchfeld ein ✕ zum Löschen des
  Eingetippten. `PebsLeeren` in `custom_components/pebs_news/frontend/pebs-news-karte.js` steht vor „Markieren und
  kopieren“ und ist in allen peBs-Karten mit Eingabefeldern gleich – Änderungen in allen Karten mitziehen; für neue
  Karten unverändert aus einer bestehenden nehmen. Eingebunden mit `PebsLeeren.anbinden(this.shadowRoot)` in
  `PebsNewsKarte`. Neue Felder brauchen nichts: Der Baustein kennzeichnet sie selbst (MutationObserver, Attribut
  `data-pebs-x`).
- Verhalten: Steht etwas im Feld, zeigt es rechts ein ✕ – in Suchfeldern immer (`type="search"` oder „such“, „search“,
  „filter“ in Name, Klasse, Platzhalter bzw. `data-*` → `data-pebs-x="suche"`), in anderen Feldern nur mit Fokus, am
  Rechner auch beim Darüberfahren. Schmale Felder (unter 110 px, `data-pebs-x-eng`) bekommen ein kleineres ✕,
  mehrzeilige eins oben rechts (links vom Rollbalken). Tipp aufs ✕: Feld leer, `input` sofort, `change` beim Verlassen
  des Felds wie beim Tippen – oder sofort, wenn es nicht ausgewählt war; ein nicht ausgewähltes Suchfeld bekommt dabei
  keinen Fokus (am Handy geht keine Tastatur auf). Strg+Z gleich danach holt den Text zurück.
- Technik: Das ✕ ist ein Hintergrundbild im Feld (kein zusätzliches Element, das Layout bleibt); der Tipp in seinen
  Bereich wird in der Capture-Phase der Wurzel abgefangen (`pointerdown`, `mousedown`, `click`). Felder ohne
  Platzhalter bekommen `placeholder=" "`, damit `:placeholder-shown` „leer“ erkennt. Seit 28.12.2026 (Version 1.7.1)
  prüft auch `mousedown` den Tipp, wenn kein `pointerdown` ankam – am Handy schluckt der Griff zum Vergrößern
  niedriger Textfelder (unten rechts, für Finger rund 30 px groß) sonst die Berührung, nur `mousedown` und `click`
  kommen an.
- Ohne ✕ bleiben Datum und Uhrzeit, Haken, Schieber und Dateiauswahl, schreibgeschützte Felder und Felder mit
  `data-pebs-x="aus"` – für Felder mit eigenem Knopf zum Leeren (hier keins).
- Erklärt zugeklappt unter „So funktioniert’s: Lesen“ (Punkt „✕ zum Leeren“, seit 1.7.3).

## Gemeinsame Bausteine (Stand 28.12.2026)

- `PebsPosition` ab 1.7.4 (28.12.2026) wieder gleich wie in allen peBs-Karten (aus peBs Einkäufe): fängt `wurzel.innerHTML = …` ab und hält die Höhe der Karte, bis die neue `ha-card` ihren Inhalt zeigt; beim Tippen gelten zuerst Elemente mit `data-…`/`id`, dann erst Klassen; kennt „Weitere zeigen“-Knöpfe: Mit dem Attribut `data-pebs-weiter` am Knopf (bei Umschaltern nur zugeklappt) hält er fest, was über dem Knopf steht, und neue Zeilen wachsen nach unten.

## Auf- und Zuklappen (gemeinsamer Baustein, Grundregel für alle peBs-Karten vom 30.12.2026)

- Regel: Jede aufklappbare Zeile zeigt rechts den Doppelpfeil (zu: nach unten, offen: nach oben), reagiert auf ganzer
  Breite, klappt beim Tipp auf die offene Überschrift wieder zu und hat am Ende des offenen Bereichs eine Zeile
  „Zuklappen“, die ebenfalls auf ganzer Breite reagiert.
- Technik: Baustein `PebsKlappen` (steht vor „✕ zum Leeren“), eingebunden mit `PebsKlappen.anbinden(this.shadowRoot)`.
  Er gilt von selbst für jedes `<details>`: Pfeil = `summary::after`, Zeile unten = `details[open]::after`, der Tipp
  darauf wird an der Wurzel abgefangen (`klick`, `inZeileUnten`) und setzt `open = false` – die Karte erfährt es über
  `toggle` wie bei einem Tipp auf die Überschrift. Ausnehmen mit `data-pebs-klapp="aus"`.
- Für neue Karten den Baustein unverändert aus dieser Karte nehmen und in der Hilfe zugeklappt erklären. Eigene
  `summary::after`-Gestaltung in der Karte vermeiden (der Baustein belegt sie).
- Noch nicht umgestellt (Stand 1.10.0): Artikel und Gruppen der Liste klappen mit eigenem Verfahren auf, nicht mit `<details>`.
- Geprüft im Browser mit einer kleinen Testseite: Zeile ganz rechts antippen, Zeile unten, verschachtelte Bereiche, ausgenommener Bereich.

## Fragezeichen und Zahnrad (ab 1.11.0, gemeinsamer Baustein `PebsLeiste`)

- Regel des Nutzers für alle peBs-Karten (30.12.2026, Muster: peBs FRITZ!Box-Infos 1.14.0): Erklärungen stehen nur hinter
  einem Fragezeichen, Einstellungen nur hinter einem Zahnrad – beide rechts außen in einer schmalen Zeile über der Karte.
  Nur die Zeichen öffnen (nicht die Zeile, kein Pfeil nach unten). Der Bereich geht direkt darunter auf: Erklärungen grün
  umrandet, Einstellungen blau (`#1976d2`), Kopf- und Fußzeile in der Rahmenfarbe mit Pfeil nach oben, beide schließen auf
  ganzer Breite. Abschnitte der Erklärungen als kräftige Balken: „Zu den Einstellungen“ (nur solange sie offen sind),
  „Zum Reiter …“ (nur der gerade offene Reiter – nicht überall dieselbe Hilfe), „Allgemein“.
- Baustein `PebsLeiste` (Block „Fragezeichen und Zahnrad (gleich in allen peBs-Karten)“, Vorlage: peBs-ha-update-ueberwachung (ab 1.3.0)) –
  unverändert übernehmen. Er hält Zeile und Bereiche in einem eigenen Knoten (`#pl`) und setzt ihn nach jedem Zeichnen an
  den Anfang des Schattenbaums: `PebsLeiste.zeichnen(this, { hilfe, einst, einstHilfe, geaendert, neu })` direkt nach
  dem Zeichnen, vor dem Anbinden der Klicks. Offen/zu: `PebsLeiste.offen(karte, name)`, `PebsLeiste.oeffnen(…)`.
- peBs Menü-Zahlen (ab 2.14.0): `pebsEinstellungenPlatz()` gibt `PebsLeiste.platz(this)` zurück – bei offenen
  Einstellungen `#pl-mz`, sonst `null`. Dort stehen die Schalter „Im Menü mitzählen“; Menü-Zahlen zeigt für die Karte kein
  eigenes Zahnrad mehr. Hat die Karte keine eigenen Einstellungen, zeigt sie das Zahnrad nur, wenn Menü-Zahlen nachfragt.
- In dieser Karte:
  - Die Ansicht „Einstellungen“ gibt es nicht mehr: `_einstellungen()` steht im blauen Bereich (`schonen: true`, weil die Karte nur Teile neu zeichnet), die Artikel bleiben darunter stehen. `this._tab` liest immer „liste“, „einstellungen“ setzen öffnet den Bereich; das Zahnrad in der Kopfzeile ist weg.
  - `_erklaerungen(was)`: „liste“ → Abschnitt „Zur Liste“, „einst“ → „Zu den Einstellungen“, „allgemein“ → „Allgemein“; das Element `#erkl` unten in der Karte bleibt leer.
- Auf- und Zuklappen: gemeinsamer Baustein `PebsKlappen` (unverändert aus peBs News 1.10.0), eingebunden mit
  `PebsKlappen.anbinden(shadowRoot)` – Doppelpfeil rechts an jeder aufklappbaren Zeile, ganze Zeile antippbar, Zeile
  „Zuklappen“ am Ende; ausnehmen mit `data-pebs-klapp="aus"`. Keine eigene `summary::after`-Gestaltung in der Karte.
- Neue Erklärungen weiter mit `_hilfe(…)` im betroffenen Reiter schreiben – sie landen von selbst hinter dem Fragezeichen.
  Nicht wieder unten in den Reiter oder als eigenen Reiter „Hilfe“/„Einstellungen“ bauen.
- Geprüft am 30.12.2026 im Test-Browser (echtes Chrome mit nachgebautem Home Assistant: Fragezeichen, Reiterwechsel,
  Zuklappen, Platz für Menü-Zahlen übersteht das Neuzeichnen); im echten Home Assistant vom Nutzer noch nicht angesehen.

### Zeilenfarben, Version in der Kopfzeile (ab 1.11.1, Baustein `PebsLeiste` wie in peBs-ha-youtube 1.26.5)

- Aufklappbare Zeilen im grünen und blauen Bereich hinterlegt (`--pl-zeile` grau, `--pl-zeile-offen` hellgrün/hellblau, oben und „Zuklappen“ unten) und schmaler.
- Im blauen Bereich keine Trennlinien (`section`, `hr`) und kein Leerraum vor den Überschriften-Balken.
- Versionsnummer rechts in der Kopfzeile: Getter `pebsVersion` der Karte (oder `version` an `PebsLeiste.zeichnen`); eigene Versionszeilen in Erklärungen/Einstellungen entfernt.

## Groß ansehen und drucken (ab 1.13.0, gemeinsame Ansicht im peBs Assistenten)

- Wunsch des Nutzers vom 2.1.2027: „Drucken“ und Zoomen mit zwei Fingern überall, wo ein Dokument, ein Foto „oder sonst
  irgendwas“ angezeigt oder geöffnet wird. Die Ansicht liegt einmal im peBs Assistenten (ab 1.122.0,
  `frontend/pebs-ansehen.js`; Abschnitt „Gemeinsame Ansicht“ in dessen CLAUDE.md, Angaben in dessen README).
- Hier nur das Merkmal `data-pebs-ansehen` (Helfer `pebsAnsehen`, `pebsAnsehenDa`, `pebsPaperless` – gleich in allen
  peBs-Karten): Den Tipp fängt der Assistent am `document` ab, die Karte sieht ihn nicht. Ohne Assistenten bleibt alles wie
  vorher. Stellen: Titelbild im geöffneten Artikel. Fremde Bilder holt der Assistent (`bild.py`), weil der Browser sie nicht lesen darf.
- Neue Stellen, die eine Datei zeigen oder öffnen, ebenso bauen – nicht mit `window.open` auf eine Datei. Ausdrückliche
  Knöpfe „In Paperless“ und „Öffnen“ bleiben.


## Aufklappen statt Springen, Doppelpfeil an jeder Zeile (ab 1.14.0)

- Regeln des Nutzers (2.1.2027) für alle peBs-Karten: (1) „So wenig wie möglich rumspringen“ – was er antippt, öffnet sich
  genau dort als aufklappender Bereich; springen darf nur der Weg in den Persönlichen Berater. (2) Jede aufklappbare Zeile
  hat rechts einen Doppelpfeil (kein einfacher Pfeil links – der sieht aus wie ein Haken), reagiert auf ganzer Breite und
  hat unten eine Zeile „Zuklappen“, ebenfalls auf ganzer Breite.
- Baustein `PebsKlappen` (Stand 02.01.2027, gleich in allen Karten) kann das auch für Bereiche mit eigenem Verfahren:
  `${PebsKlappen.kopf(offen)}` in die Zeile oben (`kopf(offen, true)` mit dem Wort „aufklappen“, `kopf(offen, false, true)`,
  wenn der Inhalt in derselben Zeile steckt), `${PebsKlappen.fuss('data-aktion="…"')}` ans Ende mit denselben data-Angaben,
  `${PebsKlappen.kopfKlein(offen)}` an kleine Knöpfe. Keine eigenen `mdi:chevron-up/down` mehr in solche Zeilen.

## Volle Breite

Regel des Nutzers (30.12.2026) für alle peBs-Karten: Die Karte nutzt immer die ganze Breite, passend zum Gerät. Keine feste
Höchstbreite (`max-width` in Pixeln) und kein `margin: 0 auto` am äußeren Rahmen (`:host`, `ha-card`, äußerster Behälter); begrenzt
werden dürfen nur Teile im Inneren. Steht eine Karte allein auf einer Ansicht, gehört sie in eine Ansicht vom Typ `panel`.
In der Karte hinter dem Fragezeichen erklärt („Volle Breite“).

"""Konstanten für peBs News."""

from __future__ import annotations

DOMAIN = "pebs_news"
NAME = "peBs News"
VERSION = "1.13.0"

SPEICHER_SCHLUESSEL = f"{DOMAIN}.daten"
SPEICHER_VERSION = 1

STATIC_URL = "/pebs_news_dateien"
KARTE_DATEI = "pebs-news-karte.js"
KARTE_URL = f"{STATIC_URL}/{KARTE_DATEI}?v={VERSION}"

SIGNAL_NEU = f"{DOMAIN}_neu"
WS_DATEN = f"{DOMAIN}/daten"  # Einstellungen und alle Artikel, ohne Texte
WS_ARTIKEL = f"{DOMAIN}/artikel"  # ein Artikel mit ganzem Text
WS_ABO = f"{DOMAIN}/abonnieren"
WS_ORTSSUCHE = f"{DOMAIN}/ortssuche"  # Mittelpunkt über den Namen finden

DIENST_AKTUALISIEREN = "aktualisieren"
DIENST_ARTIKEL_AENDERN = "artikel_aendern"
DIENST_ALLE_GELESEN = "alle_gelesen"
DIENST_EINSTELLUNGEN = "einstellungen"
DIENST_QUELLE_AENDERN = "quelle_aendern"
DIENST_QUELLE_HINZUFUEGEN = "quelle_hinzufuegen"
DIENST_THEMA_AENDERN = "thema_aendern"
DIENST_THEMA_ANLEGEN = "thema_anlegen"
DIENST_THEMA_ENTFERNEN = "thema_entfernen"
DIENST_UMKREIS = "umkreis"
DIENSTE = (DIENST_AKTUALISIEREN, DIENST_ARTIKEL_AENDERN, DIENST_ALLE_GELESEN, DIENST_EINSTELLUNGEN,
           DIENST_QUELLE_AENDERN, DIENST_QUELLE_HINZUFUEGEN, DIENST_THEMA_AENDERN, DIENST_THEMA_ANLEGEN,
           DIENST_THEMA_ENTFERNEN, DIENST_UMKREIS)

SUCHE_URL = "https://www.bing.com/news/search"
OVERPASS_URLS = ("https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter")
NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
MSN_URL = "https://assets.msn.com/content/view/v2/Detail/de-de/"
KENNUNG = "peBs-News"
AGENT = f"Mozilla/5.0 (compatible; {KENNUNG}/{VERSION}; Home Assistant; +https://github.com/bryce2071/peBs-ha-news)"

MINUTEN = 60  # Vorgabe: so oft wird gesucht
MINUTEN_MIN = 30
TAGE = 2  # Vorgabe: so alt darf ein Artikel höchstens sein
RADIUS_KM = 12.0
RADIUS_MAX = 60.0
UMLAND_KM = 25.0  # Orte so weit außerhalb helfen, mehrdeutige Ortsnamen zu erkennen
ORTE_TAGE = 60  # so lange gilt die Liste der Orte
SUCHEN_ORTE = 16  # so viele Orte je Durchgang; bei mehr geht es reihum
SUCH_PAUSE = 1.2  # Sekunden zwischen zwei Suchanfragen
SEITEN_JE_LAUF = 120
GLEICHZEITIG = 5
SEITE_MAX = 4_000_000  # Bytes
ARTIKEL_MAX = 900
GESEHEN_TAGE = 14  # so lange wird ein verschwundener Artikel wiedererkannt
GESEHEN_MAX = 1500
EREIGNIS_STUNDEN = 36  # so weit dürfen zwei Berichte über dasselbe auseinanderliegen
QUELLEN_MAX = 40  # selbst gefundene Nachrichten-Feeds
VERSUCHE = 3
RUECKGAENGIG_MINUTEN = 10

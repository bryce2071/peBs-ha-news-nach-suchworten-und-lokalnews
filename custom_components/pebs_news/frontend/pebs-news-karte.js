/* peBs News – Karte
 * Wird von der Integration ausgeliefert und auf allen Dashboards geladen: type: custom:pebs-news-karte
 * Oben die Bereiche (Alle, Lokalnews, eigene Suchwörter), darunter Kategorien und die Artikelliste. Ein Tipp klappt
 * den ganzen Artikel auf und markiert ihn als gelesen. Hinter dem Zahnrad: Wörter, Umkreis, Quellen, Einstellungen.
 * Daten über die Websocket-Befehle pebs_news/daten (Liste ohne Texte) und …/artikel (ganzer Text), Änderungen über
 * …/abonnieren, Aktionen über die Dienste.
 * Optionen: titel, bereich (alle, umkreis oder Name eines Suchworts).
 */
const VERSION = "1.14.1";
const DOMAIN = "pebs_news";
const HERKUNFT = "peBs News";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/* Groß ansehen, zoomen und drucken in der gemeinsamen Ansicht des peBs Assistenten (ab dessen 1.122.0; gleich in allen
   peBs-Karten): Merkmal für einen Link, Knopf oder ein Bild, den Tipp fängt der Assistent ab. Ohne ihn bleibt ein Link ein
   gewöhnlicher Link; Knöpfe nur zeigen, wenn pebsAnsehenDa(). */
const pebsAnsehen = (o) => ` data-pebs-ansehen="${esc(JSON.stringify(o))}"`;
const pebsAnsehenDa = () => typeof window.pebsAssistent?.ansehen === "function";
const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const zahl = (n, stellen = 0) => (Number(n) || 0).toLocaleString("de-DE", { maximumFractionDigits: stellen });
const web = (u) => (/^https?:\/\//i.test(u || "") ? u : "");
// Weiterleiten: Teilen-Auswahl des Geräts. Die Android-App von Home Assistant kennt navigator.share nicht, öffnet aber „intent:“-Adressen
const teilenText = (a) => [a.titel, `${a.quelle}, ${new Date(a.datum).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })}`, web(a.url)].filter(Boolean).join("\n");
const teilenIntent = (titel, text) => `intent:#Intent;action=android.intent.action.SEND;type=text/plain;S.android.intent.extra.SUBJECT=${encodeURIComponent(titel)};S.android.intent.extra.TEXT=${encodeURIComponent(text)};end`;
const inAndroidApp = (kennung) => /Android/.test(kennung) && /Home Assistant\//.test(kennung);
const tageHer = (iso) => { const d = new Date(iso); return isNaN(d) ? Infinity : Math.round((new Date().setHours(0, 0, 0, 0) - d.setHours(0, 0, 0, 0)) / 86400000); };
const uhr = (iso) => new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
const tag = (iso) => { const t = tageHer(iso); return t <= 0 ? "Heute" : t === 1 ? "Gestern" : new Date(iso).toLocaleDateString("de-DE", { weekday: "long", day: "2-digit", month: "2-digit" }); };
const zeitpunkt = (iso) => (!iso || isNaN(new Date(iso)) ? "noch nie" : `${tageHer(iso) === 0 ? "heute" : tageHer(iso) === 1 ? "gestern" : new Date(iso).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })}, ${uhr(iso)} Uhr`);
const alter = (iso) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000)), h = Math.round(m / 60);
  if (m < 2) return "gerade eben";
  if (m < 60) return `vor ${m} Min.`;
  if (h < 24) return `vor ${h} Std.`;
  const t = tageHer(iso);
  return `vor ${t} ${t === 1 ? "Tag" : "Tagen"}`;
};
// Farbe und Symbol je Kategorie; die Farbe steht nie allein, der Name steht immer daneben
const KATEGORIE = {
  polizei: ["mdi:police-badge", "#1e63c4"], politik: ["mdi:bank", "#7a4bb5"], sport: ["mdi:soccer", "#2b8a3e"],
  verkehr: ["mdi:road-variant", "#b35c00"], wirtschaft: ["mdi:factory", "#0b7285"], kultur: ["mdi:drama-masks", "#c2255c"],
  wetter: ["mdi:weather-partly-cloudy", "#1779a8"], gesundheit: ["mdi:school", "#a8324a"], sonstiges: ["mdi:newspaper-variant-outline", "#5f6b76"],
};
// Farbe je Gruppe: Kategorien behalten ihre, Tage bekommen eine je Wochentag (Sonntag zuerst) – Nachbartage unterscheiden sich so immer
const TAGESFARBE = ["#8a5a2b", "#1e63c4", "#b35c00", "#2b8a3e", "#7a4bb5", "#0b7285", "#c2255c"];
const FILTER = { neu: "Neu", gelesen: "Gelesen", alle: "Alle", gemerkt: "Gemerkt" };
const SORTIERUNG = { neueste: "Datum: neueste zuerst", aelteste: "Datum: älteste zuerst", neu: "Neue Artikel oben" };
const GRUPPEN = { tag: "Nach Tag", kategorie: "Nach Kategorie", keine: "Ohne Gruppen" };
const JE_GRUPPE = 6;
const GESEHEN_MS = 500; // so lange muss ein Artikel im Bild gewesen sein, damit Hinausscrollen als gelesen zählt
const SAMMELN_MS = 1500; // beim Scrollen Gelesenes gesammelt speichern

// ------------------------------------------------------------------ Position halten (gleich in allen peBs-Karten)
// Was man antippt, bleibt beim Neuzeichnen der Karte genau an seiner Stelle auf dem Bildschirm – auch wenn sie kurz
// nachlädt (solange hält die Karte ihre Höhe). Verschwindet es (z. B. ein erledigter Eintrag), rückt das Nächste an
// seine Stelle. Zeichnet die Karte ohne Tippen neu (neue Daten), bleibt stehen, was oben im Bild ist. Rollt man selbst
// (Wischen, Mausrad, Tasten), tippt man außerhalb der Karte oder ändert sich die Größe des Bildes (Tastatur auf dem
// Handy), hält der Baustein nichts mehr fest; Elemente in einem Fenster über der Seite hält er nie. Von selbst rollt
// eine Karte nie mehr ganz nach oben: PebsPosition.zeigen(el) bringt Aufgeklapptes nur so weit ins Bild, dass sein
// Anfang zu sehen ist ({ ganz: true }: das ganze Element, wenn es passt); nur Sprünge aus einer anderen Karte dürfen
// mit { oben: true } an den oberen Rand. Erkannt werden Elemente am Merkmal (data-…, id, name, for, href; sonst Tag und
// Klassen) und ihrer Nummer darunter – so übersteht der Halt das Neuzeichnen (innerHTML).
// „Weitere zeigen“ (Attribut data-pebs-weiter am Knopf, bei Umschaltern nur im zugeklappten Zustand): gehalten wird,
// was über dem Knopf steht, nicht der Knopf oder das Nächste – neue Zeilen wachsen nach unten, die Ansicht bleibt stehen.
// Einbinden: PebsPosition.anbinden(this.shadowRoot) direkt nach attachShadow; mehrfaches Anbinden schadet nicht.
class PebsPosition {
  static anbinden(wurzel) {
    if (!wurzel || typeof MutationObserver === "undefined" || typeof wurzel.addEventListener !== "function") return null;
    let p = PebsPosition.gebunden.get(wurzel);
    if (!p) {
      try {
        p = new PebsPosition(wurzel);
      } catch (_e) {
        return null; // Tests ohne echtes DOM: ohne Halt
      }
      PebsPosition.gebunden.set(wurzel, p);
    }
    return p;
  }

  // Element ins Bild bringen, ohne zu springen: nur wenn sein Anfang nicht zu sehen ist, und nur so weit wie nötig.
  static zeigen(el, { oben = false, ganz = false, glatt = true } = {}) {
    if (!el?.isConnected || typeof el.getBoundingClientRect !== "function") return;
    for (const w of [el.shadowRoot, el.getRootNode?.()]) {
      const p = w && PebsPosition.gebunden.get(w);
      if (!p) continue;
      p.loslassen(); // die Karte will selbst dorthin – nichts mehr festhalten …
      p.frei = Date.now() + 1200; // … auch nicht beim gleich folgenden Neuzeichnen
    }
    const r = el.getBoundingClientRect();
    if (!r.height && !r.width) return;
    const kopf = PebsPosition.kopf(el);
    const hoehe = window.innerHeight || document.documentElement.clientHeight || 0;
    let dy = 0;
    if (oben || r.top < kopf) dy = r.top - kopf - 8;
    else {
      // so viel vom Anfang soll zu sehen sein: ein Drittel des Bildes – mit ganz das ganze Element, wenn es passt
      const passt = ganz && r.height <= hoehe - kopf - 16;
      const anfang = passt ? r.height : Math.min(r.height, Math.max(80, (hoehe - kopf) * 0.33));
      if (r.top + anfang > hoehe) dy = Math.min(r.top + anfang - hoehe + 8, r.top - kopf - 8);
    }
    if (Math.abs(dy) >= 1) PebsPosition.rollen(el, dy, glatt);
  }

  // Unterkante der Kopfleiste von Home Assistant (Titel und Tabs) – darunter beginnt das Sichtbare
  static kopf(start) {
    let n = start;
    for (let i = 0; i < 40 && n; i += 1) {
      const host = n.getRootNode?.()?.host;
      if (!host) break;
      if (host.localName === "hui-root") {
        const r = host.shadowRoot?.querySelector(".header")?.getBoundingClientRect();
        if (r) return r.height > 0 ? Math.max(0, r.bottom) : 0;
        break;
      }
      n = host;
    }
    try {
      const h = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-height"));
      return Number.isFinite(h) && h > 0 ? h : 56;
    } catch (_e) {
      return 56;
    }
  }

  // Der Bereich, in dem die Karte rollt (in Home Assistant meist die ganze Seite)
  static rollbar(start) {
    for (let n = start; n;) {
      n = n.assignedSlot || n.parentElement || n.parentNode?.host || null;
      if (!n || n === document.body || n === document.documentElement) break;
      let oy = "";
      try {
        oy = getComputedStyle(n).overflowY;
      } catch (_e) {
        oy = "";
      }
      if (["auto", "scroll", "overlay"].includes(oy) && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return document.scrollingElement || document.documentElement;
  }

  // Rollen; gibt den Bereich zurück und wie weit er sich (sofort) bewegt hat
  static rollen(start, dy, glatt = false) {
    const s = PebsPosition.rollbar(start);
    const vorher = s.scrollTop;
    let ruhig = false;
    try {
      ruhig = matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (_e) {
      ruhig = false;
    }
    try {
      s.scrollBy({ top: dy, behavior: glatt && !ruhig ? "smooth" : "instant" });
    } catch (_e) {
      s.scrollTop += dy;
    }
    return { s, bewegt: s.scrollTop - vorher };
  }

  // Merkmal eines Elements, das das Neuzeichnen übersteht (leer: keins)
  static merkmal(el) {
    if (!el || el.nodeType !== 1 || !el.attributes) return "";
    const teile = [];
    for (const a of el.attributes) {
      const stark = (a.name.startsWith("data-") && !a.name.startsWith("data-pebs")) ||
        ["id", "name", "for", "href"].includes(a.name);
      if (stark && a.value.length <= 300) teile.push(`[${a.name}="${window.CSS.escape(a.value)}"]`);
    }
    if (teile.length) return el.localName + teile.join("");
    const klassen = [...(el.classList || [])].filter((k) => !/^(auf|zu|offen|aktiv|an|aus|busy|laeuft|neu|gewaehlt|markiert)$/.test(k));
    return klassen.length ? el.localName + klassen.map((k) => `.${window.CSS.escape(k)}`).join("") : "";
  }

  static global() {
    if (PebsPosition.angemeldet) return;
    PebsPosition.angemeldet = true;
    const nutzer = () => {
      const t = Date.now();
      for (const p of PebsPosition.alle) {
        if (!p.wurzel.host?.isConnected) PebsPosition.alle.delete(p); // kommt beim nächsten Tippen wieder dazu
        p.bewegt = t;
        p.loslassen();
      }
    };
    let startY = null;
    window.addEventListener("wheel", nutzer, { passive: true, capture: true });
    window.addEventListener("touchstart", (ev) => { startY = ev.touches?.[0]?.clientY ?? null; }, { passive: true, capture: true });
    window.addEventListener("touchmove", (ev) => {
      const y = ev.touches?.[0]?.clientY;
      if (startY === null || y === undefined || Math.abs(y - startY) > 10) nutzer(); // kleines Zittern beim Tippen zählt nicht
    }, { passive: true, capture: true });
    window.addEventListener("keydown", (ev) => {
      const t = ev.composedPath?.()[0];
      if (t && (t.isContentEditable || ["input", "textarea", "select"].includes(t.localName))) return;
      if (["PageDown", "PageUp", "ArrowDown", "ArrowUp", "Home", "End", " "].includes(ev.key)) nutzer();
    }, true);
    // Ein Tipp außerhalb einer Karte (auch auf die Bildlaufleiste) beendet ihren Halt
    window.addEventListener("pointerdown", (ev) => {
      const pfad = ev.composedPath?.() || [];
      for (const p of PebsPosition.alle) if (!pfad.includes(p.wurzel)) p.loslassen();
    }, { passive: true, capture: true });
    // Tastatur auf dem Handy, Drehen, anderes Fenster: das Bild ändert sich – der Browser rollt dann selbst
    window.addEventListener("resize", nutzer, { passive: true });
    window.visualViewport?.addEventListener("resize", nutzer, { passive: true });
  }

  constructor(wurzel) {
    this.wurzel = wurzel;
    this.halt = null; // nach dem Tippen: { kette, seit, ende, max, hoehe }
    this.oben = null; // ohne Tippen: was oben im Bild ist
    this.bewegt = 0;
    this.gerollt = 0;
    this.min = null;
    this.box = null;
    this.uhr = null;
    this.bild = 0;
    this.frei = 0; // bis dahin hält der Baustein nichts fest (die Karte rollt selbst, zeigen)
    const merken = (ev) => this.tippen(ev);
    wurzel.addEventListener("pointerdown", merken, true);
    wurzel.addEventListener("click", merken, true);
    wurzel.addEventListener("change", merken, true);
    wurzel.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") merken(ev); }, true);
    PebsPosition.global();
    this.zeichnenAbfangen();
    this.beob = new MutationObserver(() => this.neu());
    this.beob.observe(wurzel, { childList: true, subtree: true });
  }

  // Zeichnet die Karte alles neu (wurzel.innerHTML = …), ist die neue ha-card einen Moment lang leer. Der Browser
  // rollte dann ganz nach oben. Deshalb vorher die Höhe festhalten; neu() gibt sie wieder frei.
  zeichnenAbfangen() {
    const art = typeof ShadowRoot === "undefined" ? null : Object.getOwnPropertyDescriptor(ShadowRoot.prototype, "innerHTML")
      || Object.getOwnPropertyDescriptor(window.Element?.prototype || {}, "innerHTML");
    if (!art?.set || !(this.wurzel instanceof ShadowRoot)) return;
    const p = this;
    Object.defineProperty(this.wurzel, "innerHTML", {
      configurable: true,
      get() { return art.get.call(this); },
      set(html) {
        const host = this.host;
        if (!p.min && host?.isConnected && host.style) {
          const h = host.getBoundingClientRect().height;
          if (h && PebsPosition.rollbar(host).scrollTop >= 1) {
            p.min = { alt: host.style.minHeight };
            host.style.minHeight = `${Math.round(h)}px`;
          }
        }
        art.set.call(this, html);
      },
    });
  }

  // Die neue ha-card, solange sie ihren Inhalt noch nicht zeigt (Lit zeichnet erst im nächsten Schritt)
  unfertig() {
    const k = this.wurzel.querySelector("ha-card");
    return k?.shadowRoot && !k.shadowRoot.querySelector("slot") ? k : null;
  }

  tippen(ev) {
    const jetzt = Date.now();
    if (ev.type !== "pointerdown" && this.halt && jetzt - this.halt.seit < 800) return; // schon gemerkt
    const host = this.wurzel.host;
    if (!host?.isConnected) return;
    const pfad = ev.composedPath?.() || [];
    const ziel = pfad.find((n) => n?.nodeType === 1 && n.getRootNode?.() === this.wurzel);
    const kette = [];
    for (let el = ziel; el && kette.length < 8; el = el.parentElement) {
      const k = this.eintrag(el);
      if (k) kette.push(k);
    }
    // Eindeutige Merkmale (data-…, id) zuerst: Klassen allein treffen nach dem Aufklappen leicht die nächste Zeile
    kette.sort((a, b) => b.sel.includes("[") - a.sel.includes("["));
    const oben = this.obenFinden();
    if (oben) kette.push(oben); // zur Not: was oben im Bild ist
    const weiter = pfad.find((n) => n?.nodeType === 1 && n.hasAttribute?.("data-pebs-weiter"));
    const fest = weiter ? this.darueber(weiter) : null;
    if (fest) kette.splice(0, kette.length, fest);
    if (!kette.length) return;
    PebsPosition.alle.add(this);
    this.anschliessen();
    this.mindestEnde();
    this.halt = { kette, seit: jetzt, ende: jetzt + PebsPosition.FENSTER, max: jetzt + PebsPosition.MAX,
      hoehe: host.getBoundingClientRect().height || 0 };
    this.wecker();
  }

  // Was über einem Knopf „Weitere zeigen“ steht (am Knopf hochsteigen, bis davor etwas mit Merkmal kommt)
  darueber(knopf) {
    for (let n = knopf; n && n.getRootNode?.() === this.wurzel; n = n.parentElement) {
      const oben = n.getBoundingClientRect().top;
      for (let v = n.previousElementSibling; v; v = v.previousElementSibling) {
        const k = v.getBoundingClientRect().bottom <= oben + 1 ? this.eintrag(v) : null;
        if (k) return { ...k, danach: null, davor: null };
      }
    }
    return null;
  }

  eintrag(el) {
    const sel = PebsPosition.merkmal(el);
    if (!sel) return null;
    const r = el.getBoundingClientRect();
    if (!r.height && !r.width) return null;
    return { sel, nr: this.nummer(el, sel), top: r.top, danach: this.nachbar(el, "nextElementSibling"),
      davor: this.nachbar(el, "previousElementSibling") };
  }

  nachbar(el, richtung) {
    let n = el[richtung];
    for (let i = 0; n && i < 6; i += 1, n = n[richtung]) {
      const sel = PebsPosition.merkmal(n);
      const r = n.getBoundingClientRect();
      if (sel && (r.height || r.width)) return { sel, nr: this.nummer(n, sel), top: r.top };
    }
    return null;
  }

  nummer(el, sel) {
    try {
      return Math.max(0, [...this.wurzel.querySelectorAll(sel)].indexOf(el));
    } catch (_e) {
      return 0;
    }
  }

  finden(sel, nr) {
    try {
      return this.wurzel.querySelectorAll(sel)[nr] || null;
    } catch (_e) {
      return null;
    }
  }

  // Nach dem Neuzeichnen (MutationObserver – noch vor dem nächsten Bild)
  neu(versuch = 0) {
    const jetzt = Date.now();
    if (this.halt && jetzt > this.halt.ende) this.loslassen(false);
    const host = this.wurzel.host;
    if (!host?.isConnected) {
      this.mindestEnde();
      return;
    }
    const karte = versuch < 5 ? this.unfertig() : null;
    if (karte) { // erst messen, wenn die ha-card fertig ist – noch vor dem nächsten Bild, notfalls im nächsten
      const weiter = () => this.neu(versuch + 1);
      if (versuch < 4) Promise.resolve(karte.updateComplete).then(weiter, weiter);
      else requestAnimationFrame(weiter);
      return;
    }
    PebsPosition.alle.add(this);
    this.anschliessen(); // ab jetzt merkt sich der Baustein beim Rollen, was oben im Bild ist
    if (jetzt < this.frei) {
      // die Karte rollt gerade selbst (zeigen) – nichts festhalten
    } else if (this.halt) {
      this.halt.ende = Math.min(this.halt.max, Math.max(this.halt.ende, jetzt + PebsPosition.NACHLAUF));
      this.mindestHalten(); // erst die Höhe halten, dann messen – sonst rollt der Browser schon nach oben
      if (this.halten(this.halt.kette, true)) this.mindestEnde();
      this.wecker();
    } else if (this.oben && jetzt - this.bewegt > 400 && jetzt - this.gerollt > 200) {
      this.halten([this.oben], false); // nicht, während die Seite noch rollt (Schwung nach dem Wischen)
    }
    if (!this.halt) this.mindestEnde();
    this.oben = this.obenFinden();
  }

  halten(kette, tipp) {
    for (const k of kette) {
      let el = this.finden(k.sel, k.nr);
      let soll = k.top;
      if (!el && k.danach) el = this.finden(k.danach.sel, k.danach.nr); // das Nächste rückt an die Stelle
      if (!el && k.davor) {
        el = this.finden(k.davor.sel, k.davor.nr);
        soll = k.davor.top;
      }
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (!r.height && !r.width) continue;
      const dy = r.top - soll;
      if (Math.abs(dy) < 1) return true;
      const { s, bewegt } = PebsPosition.rollen(this.wurzel.host, dy, false);
      if (Math.abs(bewegt) >= 1 && Math.abs(el.getBoundingClientRect().top - r.top) < 0.5) {
        // bleibt beim Rollen stehen (z. B. in einem Fenster über der Seite): zurück, das Nächste versuchen
        try {
          s.scrollBy({ top: -bewegt, behavior: "instant" });
        } catch (_e) {
          s.scrollTop -= bewegt;
        }
        continue;
      }
      return true;
    }
    return !tipp;
  }

  // Was oben im Bild ist (nur wenn die Karte oben aus dem Bild ragt)
  obenFinden() {
    const host = this.wurzel.host;
    if (!host?.isConnected || typeof this.wurzel.elementFromPoint !== "function") return null;
    const kopf = PebsPosition.kopf(host);
    const h = host.getBoundingClientRect();
    if (h.top >= kopf || h.bottom <= kopf + 20) return null;
    const x = Math.min(Math.max(h.left + h.width / 2, 1), (window.innerWidth || 1) - 1);
    let el = this.wurzel.elementFromPoint(x, kopf + 12);
    for (; el && el.getRootNode?.() === this.wurzel; el = el.parentElement) {
      const k = this.eintrag(el);
      if (k) return k;
    }
    return null;
  }

  anschliessen() {
    const s = PebsPosition.rollbar(this.wurzel.host);
    if (s === this.box) return;
    const auf = s === document.scrollingElement || s === document.documentElement ? window : s;
    if (this.box) (this.box === document.scrollingElement || this.box === document.documentElement ? window : this.box)
      .removeEventListener("scroll", this.beimRollen);
    this.beimRollen = this.beimRollen || (() => {
      this.gerollt = Date.now();
      if (this.bild) return;
      this.bild = requestAnimationFrame(() => {
        this.bild = 0;
        if (!this.halt) this.oben = this.obenFinden();
      });
    });
    auf.addEventListener("scroll", this.beimRollen, { passive: true });
    this.box = s;
  }

  mindestHalten() {
    const host = this.wurzel.host;
    if (this.min || !host?.style || !this.halt?.hoehe) return;
    this.min = { alt: host.style.minHeight };
    host.style.minHeight = `${Math.round(this.halt.hoehe)}px`;
  }

  mindestEnde() {
    const host = this.wurzel.host;
    if (!this.min) return;
    if (host?.style) host.style.minHeight = this.min.alt;
    this.min = null;
  }

  wecker() {
    clearTimeout(this.uhr);
    const h = this.halt;
    if (!h) return;
    this.uhr = setTimeout(() => {
      if (this.halt === h && Date.now() >= h.ende) this.loslassen();
      else if (this.halt === h) this.wecker();
    }, Math.max(50, h.ende - Date.now() + 20));
  }

  loslassen(freigeben = true) {
    this.halt = null;
    clearTimeout(this.uhr);
    if (freigeben) this.mindestEnde();
  }
}
PebsPosition.gebunden = new WeakMap();
PebsPosition.alle = new Set();
PebsPosition.angemeldet = false;
PebsPosition.FENSTER = 2500; // so lange nach dem Tippen hält der Baustein fest …
PebsPosition.NACHLAUF = 1500; // … und nach jedem Neuzeichnen noch so lange (die Antwort des Diensts kommt später) …
PebsPosition.MAX = 10000; // … höchstens aber so lange

// ------------------------------------------------------------------ Rückmeldung beim Speichern (gleich in allen peBs-Karten)
// Der gedrückte Knopf blinkt „Wird gespeichert …“, danach steht dort „✓ Gespeichert“ oder „✗ Nicht gespeichert“ mit dem
// Grund darunter. Der Zustand hängt am Merkmal des Knopfs (Aktion, Formular, Kennung, Beschriftung) und übersteht so
// das Neuzeichnen der Karte. arbeit() meldet: false = nicht gespeichert, Text = nicht gespeichert mit Grund,
// Fehler werfen = nicht gespeichert mit Fehlertext, null = abgebrochen bzw. Rückfrage (keine Anzeige),
// alles andere = gespeichert.
class PebsSpeichern {
  constructor(wurzel) {
    this.wurzel = wurzel;
    this.stand = null;
    this.geaendert = new Set();
    try {
      const blatt = new CSSStyleSheet();
      blatt.replaceSync(PebsSpeichern.STIL);
      wurzel.adoptedStyleSheets = [...wurzel.adoptedStyleSheets, blatt];
    } catch (e) {
      /* ohne eigenen Stil: nur der Text am Knopf wechselt */
    }
    this.beobachter = typeof MutationObserver === "undefined" ? null : new MutationObserver(() => this.anwenden());
  }

  static merkmal(knopf) {
    const attr = (el) => [...el.attributes]
      .filter((a) => /^(data-|id$|name$|value$|type$)/.test(a.name))
      .map((a) => `${a.name}=${a.value}`).join(",");
    const teile = [`${knopf.tagName}[${attr(knopf)}]`];
    const form = knopf.closest("form");
    if (form) {
      teile.push(`form[${attr(form)}]`);
      form.querySelectorAll('input[type="hidden"]').forEach((i) => teile.push(`${i.name}=${i.value}`));
    }
    for (let el = knopf.parentElement; el; el = el.parentElement) {
      const d = el.dataset || {};
      if (el !== form && (d.id || d.key || d.uid)) {
        teile.push(`${el.tagName}[${d.id || ""},${d.key || ""},${d.uid || ""}]`);
        break;
      }
    }
    teile.push(knopf._pebsSp ? knopf._pebsSp.text : (knopf.textContent || "").trim());
    return teile.join("|");
  }

  // arbeit ausführen und den Stand am Knopf zeigen; texte: {laeuft, ok, fehler} ersetzt die Standardtexte
  async speichern(knopf, arbeit, texte = {}) {
    if (!knopf || !knopf.isConnected) return arbeit();
    const merkmal = PebsSpeichern.merkmal(knopf);
    if (this.stand && this.stand.merkmal === merkmal && this.stand.phase === "laeuft") return undefined; // läuft schon
    this.beenden();
    const s = {
      merkmal, phase: "laeuft", grund: "",
      texte: { laeuft: "Wird gespeichert …", ok: "✓ Gespeichert", fehler: "✗ Nicht gespeichert", ...texte },
    };
    this.stand = s;
    this.anwenden();
    const beginn = Date.now();
    let ergebnis;
    let grund = "";
    try {
      ergebnis = await arbeit();
    } catch (e) {
      ergebnis = false;
      grund = String(e?.message || e || "");
    }
    if (ergebnis === null && !grund) {
      if (this.stand === s) this.beenden();
      return null;
    }
    if (typeof ergebnis === "string") grund = ergebnis;
    const ok = ergebnis !== false && typeof ergebnis !== "string" && !grund;
    const rest = 450 - (Date.now() - beginn); // „Wird gespeichert …“ kurz sichtbar lassen
    if (rest > 0) await new Promise((fertig) => setTimeout(fertig, rest));
    if (this.stand !== s) return ergebnis;
    s.phase = ok ? "ok" : "fehler";
    s.grund = ok ? "" : grund;
    this.anwenden();
    clearTimeout(this.uhr);
    this.uhr = setTimeout(() => {
      if (this.stand === s) this.beenden();
    }, ok ? 2500 : 6000);
    return ergebnis;
  }

  anwenden() {
    const s = this.stand;
    if (!s || !this.wurzel) return;
    this.beobachter?.disconnect();
    try {
      for (const k of this.wurzel.querySelectorAll("button")) {
        const merk = k._pebsSp ? k._pebsSp.merkmal : PebsSpeichern.merkmal(k);
        if (merk === s.merkmal) this.zeigen(k, s);
      }
    } finally {
      this.beobachter?.observe(this.wurzel, { childList: true, subtree: true });
    }
  }

  zeigen(k, s) {
    if (!k._pebsSp) {
      k._pebsSp = { merkmal: s.merkmal, html: k.innerHTML, text: (k.textContent || "").trim(), phase: "" };
      this.geaendert.add(k);
    }
    if (k._pebsSp.phase === s.phase) return;
    k._pebsSp.phase = s.phase;
    k.classList.remove("pebs-sp-laeuft", "pebs-sp-ok", "pebs-sp-fehler");
    k.classList.add(`pebs-sp-${s.phase}`);
    k.textContent = s.texte[s.phase];
    if (s.phase === "laeuft") k.setAttribute("aria-busy", "true");
    else k.removeAttribute("aria-busy");
    // Liegt der Knopf nach dem Neuzeichnen in einem zugeklappten Bereich, steht der Stand an dessen Überschrift
    let zu = null;
    for (let el = k.parentElement; el && el !== this.wurzel; el = el.parentElement) {
      if (el.tagName === "DETAILS" && !el.open) zu = el;
    }
    const ueberschrift = zu && zu.querySelector(":scope > summary");
    k._pebsSpMarke?.remove();
    k._pebsSpMarke = null;
    if (ueberschrift) {
      const m = document.createElement("span");
      m.className = `pebs-sp-marke pebs-sp-${s.phase}`;
      m.textContent = s.texte[s.phase];
      ueberschrift.appendChild(m);
      k._pebsSpMarke = m;
    }
    k._pebsSpGrund?.remove();
    if (s.phase === "fehler" && s.grund) {
      const g = document.createElement("span");
      g.className = "pebs-sp-grund";
      g.setAttribute("role", "alert");
      g.textContent = s.grund;
      if (k.parentElement) k.parentElement.appendChild(g); // unter die Knopfreihe, nicht zwischen die Knöpfe
      else k.insertAdjacentElement("afterend", g);
      k._pebsSpGrund = g;
    }
  }

  beenden() {
    clearTimeout(this.uhr);
    this.stand = null;
    this.beobachter?.disconnect();
    for (const k of this.geaendert) {
      k._pebsSpGrund?.remove();
      k._pebsSpMarke?.remove();
      if (k.isConnected && k._pebsSp) {
        k.innerHTML = k._pebsSp.html;
        k.classList.remove("pebs-sp-laeuft", "pebs-sp-ok", "pebs-sp-fehler");
        k.removeAttribute("aria-busy");
      }
      delete k._pebsSp;
      delete k._pebsSpGrund;
      delete k._pebsSpMarke;
    }
    this.geaendert.clear();
  }
}
PebsSpeichern.STIL = `
  .pebs-sp-laeuft { pointer-events:none; cursor:progress; animation:pebs-sp-blinken .9s ease-in-out infinite; }
  .pebs-sp-ok { background:var(--success-color, #43a047) !important; border-color:var(--success-color, #43a047) !important; color:#fff !important; }
  .pebs-sp-fehler { background:var(--error-color, #db4437) !important; border-color:var(--error-color, #db4437) !important; color:#fff !important; }
  .pebs-sp-marke { display:inline-block; margin-left:8px; padding:1px 8px; border-radius:10px; font-size:.78rem; font-weight:600; vertical-align:middle; }
  .pebs-sp-grund { display:block; flex-basis:100%; margin-top:4px; color:var(--error-color, #db4437); font-size:.8rem; line-height:1.3; }
  @keyframes pebs-sp-blinken { 50% { opacity:.35; } }
  @media (prefers-reduced-motion: reduce) { .pebs-sp-laeuft { animation:none; opacity:.6; } }
`;

// ------------------------------------------------------------------ Animierter Aktualisieren-Knopf (gleich in allen peBs-Karten)
// Knöpfe, die Daten neu holen, tragen data-pebs-ak. Gedrückt dreht sich das ⟳, ein Lichtstreifen läuft über den Knopf und
// dort steht „Wird aktualisiert …“; danach steht kurz „Aktualisiert“ mit ✓ (grün) oder „Nicht aktualisiert“ (rot, Grund
// darunter). Läuft eine Aktualisierung im Hintergrund (Zeitplan, anderes Gerät), setzt die Karte data-pebs-ak="laeuft" –
// dann dreht sich der Knopf ebenso (ohne ✓ am Ende). Der Zustand hängt am Merkmal des Knopfs (Aktion,
// Kennung, Beschriftung) und übersteht das Neuzeichnen der Karte; die Drehung läuft dabei ohne Sprung weiter. Eigene
// Texte: data-pebs-ak-text="Wird eingelesen …|Eingelesen|Nicht eingelesen" am Knopf oder optionen beim Drücken.
// Einbinden: PebsAktualisieren.anbinden(shadowRoot) – auch für Fenster mit eigener Wurzel; mehrfaches Anbinden schadet nicht.
// Drücken: PebsAktualisieren.anbinden(wurzel).aktualisieren(knopf, arbeit, optionen). arbeit() meldet: false = nicht
// aktualisiert, Text = nicht aktualisiert mit Grund, Fehler werfen = nicht aktualisiert mit Fehlertext, null = abgebrochen
// (keine Anzeige), alles andere = aktualisiert. optionen: { laeuft, ok, fehler } ersetzt die Texte; warten (ms, Standard
// 15 s): so lange weiterdrehen, wie die Karte den Knopf danach noch als laufend zeigt.
class PebsAktualisieren {
  static anbinden(wurzel) {
    if (!wurzel) return null;
    let a = PebsAktualisieren.gebunden.get(wurzel);
    if (!a) {
      a = new PebsAktualisieren(wurzel);
      PebsAktualisieren.gebunden.set(wurzel, a);
    }
    return a;
  }

  constructor(wurzel) {
    this.wurzel = wurzel;
    this.staende = new Map(); // Merkmal → { phase, beginn, texte, grund }
    this.extern = new Map(); // Merkmal → Beginn einer Aktualisierung, die die Karte als laufend zeigt
    this.geaendert = new Set();
    try {
      const blatt = new CSSStyleSheet();
      blatt.replaceSync(PebsAktualisieren.STIL);
      wurzel.adoptedStyleSheets = [...wurzel.adoptedStyleSheets, blatt];
    } catch (e) {
      /* ohne eigenen Stil: nur Symbol und Text wechseln */
    }
    this.beobachter = typeof MutationObserver === "undefined" ? null : new MutationObserver(() => this.anwenden());
    this.anwenden();
  }

  static merkmal(knopf) {
    if (knopf._pebsAk) return knopf._pebsAk.merkmal;
    const attr = (el) => [...el.attributes]
      .filter((a) => /^(data-|id$|name$|value$|type$)/.test(a.name) && !a.name.startsWith("data-pebs-"))
      .map((a) => `${a.name}=${a.value}`).join(",");
    const teile = [`${knopf.tagName}[${attr(knopf)}]`];
    for (let el = knopf.parentElement; el; el = el.parentElement) {
      const d = el.dataset || {};
      if (d.id || d.key || d.uid) {
        teile.push(`${el.tagName}[${d.id || ""},${d.key || ""},${d.uid || ""}]`);
        break;
      }
    }
    teile.push((knopf.textContent || "").trim());
    return teile.join("|");
  }

  static texte(knopf, s) {
    const [laeuft, ok, fehler] = String(knopf.getAttribute("data-pebs-ak-text") || "").split("|");
    const eigen = Object.fromEntries(Object.entries({ laeuft, ok, fehler }).filter(([, t]) => t));
    return { ...PebsAktualisieren.TEXTE, ...eigen, ...(s ? s.texte : {}) };
  }

  // Zeigt die Karte den Knopf (nach dem Neuzeichnen) als laufend?
  laeuftExtern(merkmal) {
    if (typeof this.wurzel.querySelectorAll !== "function") return false;
    return [...this.wurzel.querySelectorAll('[data-pebs-ak="laeuft"]')].some((k) => PebsAktualisieren.merkmal(k) === merkmal);
  }

  // arbeit ausführen und den Stand am Knopf zeigen
  async aktualisieren(knopf, arbeit, optionen = {}) {
    if (!knopf || !knopf.isConnected) return arbeit();
    if (!knopf.hasAttribute("data-pebs-ak")) knopf.setAttribute("data-pebs-ak", "");
    const merkmal = PebsAktualisieren.merkmal(knopf);
    const alt = this.staende.get(merkmal);
    if (alt && alt.phase === "laeuft") return undefined; // läuft schon
    clearTimeout(alt?.uhr);
    const { warten = 15000, ...texte } = optionen || {};
    const s = { merkmal, phase: "laeuft", beginn: this.extern.get(merkmal) ?? Date.now(), grund: "", texte };
    this.staende.set(merkmal, s);
    this.anwenden();
    const start = Date.now();
    let ergebnis;
    let grund = "";
    try {
      ergebnis = await arbeit();
    } catch (e) {
      ergebnis = false;
      grund = String(e?.message || e || "");
    }
    if (ergebnis === null && !grund) {
      if (this.staende.get(merkmal) === s) this.loesen(merkmal);
      return null;
    }
    if (typeof ergebnis === "string") grund = ergebnis;
    const ok = ergebnis !== false && typeof ergebnis !== "string" && !grund;
    const rest = 1000 - (Date.now() - start); // mindestens eine Umdrehung – man sieht, dass der Druck ankam
    if (rest > 0) await new Promise((fertig) => setTimeout(fertig, rest));
    // Zeigt die Karte noch „läuft“ (Arbeit im Hintergrund), weiterdrehen, bis sie fertig meldet
    const bis = Date.now() + warten;
    while (ok && this.staende.get(merkmal) === s && Date.now() < bis && this.laeuftExtern(merkmal)) {
      await new Promise((fertig) => setTimeout(fertig, 250));
    }
    if (this.staende.get(merkmal) !== s) return ergebnis;
    this.extern.delete(merkmal); // das ✓ kommt von hier, nicht noch einmal vom Ende im Hintergrund
    s.phase = ok ? "ok" : "fehler";
    s.grund = ok ? "" : grund;
    this.anwenden();
    s.uhr = setTimeout(() => {
      if (this.staende.get(merkmal) === s) this.loesen(merkmal);
    }, ok ? 2200 : 6000);
    return ergebnis;
  }

  loesen(merkmal) {
    clearTimeout(this.staende.get(merkmal)?.uhr);
    this.staende.delete(merkmal);
    this.anwenden();
  }

  anwenden() {
    if (!this.wurzel || typeof this.wurzel.querySelectorAll !== "function") return;
    this.beobachter?.disconnect();
    try {
      const jetzt = Date.now();
      const knoepfe = [...this.wurzel.querySelectorAll("[data-pebs-ak]")];
      const gesehen = new Map(); // Merkmal → läuft laut Karte
      for (const k of knoepfe) {
        const m = PebsAktualisieren.merkmal(k);
        gesehen.set(m, gesehen.get(m) || k.getAttribute("data-pebs-ak") === "laeuft");
      }
      // Lauf im Hintergrund zu Ende (oder Knopf nicht mehr zu sehen): einfach wieder normal – das ✓ gibt es nur nach dem Drücken
      for (const m of this.extern.keys()) {
        if (!gesehen.get(m)) this.extern.delete(m);
      }
      for (const [m, laeuft] of gesehen) {
        if (laeuft && !this.extern.has(m)) this.extern.set(m, this.staende.get(m)?.beginn ?? jetzt);
      }
      for (const k of this.geaendert) {
        if (!k.isConnected) {
          k._pebsAkGrund?.remove();
          this.geaendert.delete(k);
        }
      }
      for (const k of knoepfe) {
        const m = PebsAktualisieren.merkmal(k);
        const s = this.staende.get(m);
        const phase = s ? s.phase : this.extern.has(m) ? "laeuft" : "";
        this.zeigen(k, phase, s, s?.beginn ?? this.extern.get(m) ?? jetzt);
      }
    } finally {
      this.beobachter?.observe(this.wurzel, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-pebs-ak"] });
    }
  }

  zeigen(k, phase, s, beginn) {
    if (!phase) {
      if (k._pebsAk) this.zuruecksetzen(k);
      return;
    }
    const grund = phase === "fehler" && s ? s.grund : "";
    if (!k._pebsAk) {
      k._pebsAk = {
        merkmal: PebsAktualisieren.merkmal(k), html: k.innerHTML, phase: "", grund: "",
        titel: k.getAttribute("title"), aria: k.getAttribute("aria-label"),
      };
      this.geaendert.add(k);
    }
    if (k._pebsAk.phase === phase && k._pebsAk.grund === grund) return;
    if (phase === "laeuft" && k._pebsAk.phase !== "laeuft") {
      k.style.setProperty("--pebs-ak-phase", `-${(Date.now() - beginn) % 1000}ms`); // Drehung ohne Sprung fortsetzen
    }
    k._pebsAk.phase = phase;
    k._pebsAk.grund = grund;
    const texte = PebsAktualisieren.texte(k, s);
    const vorlage = document.createElement("template");
    vorlage.innerHTML = k._pebsAk.html;
    const inhalt = vorlage.content;
    const symbol = { laeuft: "mdi:refresh", ok: "mdi:check", fehler: "mdi:alert-circle-outline" }[phase];
    let ikon = inhalt.querySelector("ha-icon");
    if (!ikon) {
      ikon = document.createElement("ha-icon");
      const anderes = inhalt.querySelector("ha-svg-icon, svg");
      if (anderes) anderes.replaceWith(ikon);
      else inhalt.prepend(ikon);
    }
    ikon.setAttribute("icon", symbol);
    ikon.classList.add("pebs-ak-ikon");
    // Beschriftung: der erste Text außerhalb des Symbols bekommt den neuen Text (Leerzeichen davor und danach bleiben),
    // weitere Texte werden leer
    let beschriftet = false;
    const gang = document.createTreeWalker(inhalt, NodeFilter.SHOW_TEXT);
    for (let t = gang.nextNode(); t; t = gang.nextNode()) {
      if (ikon.contains(t) || !t.nodeValue.trim()) continue;
      const [, vor, , nach] = t.nodeValue.match(/^(\s*)([\s\S]*?)(\s*)$/);
      t.nodeValue = beschriftet ? "" : vor + texte[phase] + nach;
      beschriftet = true;
    }
    k.replaceChildren(inhalt);
    k.classList.remove("pebs-ak-laeuft", "pebs-ak-ok", "pebs-ak-fehler");
    k.classList.add(`pebs-ak-${phase}`);
    k.classList.toggle("pebs-ak-rund", !beschriftet);
    if (phase === "laeuft") k.setAttribute("aria-busy", "true");
    else k.removeAttribute("aria-busy");
    const titel = grund ? `${texte[phase]}: ${grund}` : texte[phase];
    k.setAttribute("title", titel);
    if (!beschriftet) k.setAttribute("aria-label", titel);
    k._pebsAkGrund?.remove();
    k._pebsAkGrund = null;
    if (grund && beschriftet) {
      const g = document.createElement("span");
      g.className = "pebs-ak-grund";
      g.setAttribute("role", "alert");
      g.textContent = grund;
      if (k.parentElement) k.parentElement.appendChild(g); // unter die Knopfreihe, nicht zwischen die Knöpfe
      else k.insertAdjacentElement("afterend", g);
      k._pebsAkGrund = g;
    }
  }

  zuruecksetzen(k) {
    const a = k._pebsAk;
    k._pebsAkGrund?.remove();
    k.innerHTML = a.html;
    k.classList.remove("pebs-ak-laeuft", "pebs-ak-ok", "pebs-ak-fehler", "pebs-ak-rund");
    k.removeAttribute("aria-busy");
    k.style.removeProperty("--pebs-ak-phase");
    if (a.titel === null) k.removeAttribute("title");
    else k.setAttribute("title", a.titel);
    if (a.aria === null) k.removeAttribute("aria-label");
    else k.setAttribute("aria-label", a.aria);
    delete k._pebsAk;
    delete k._pebsAkGrund;
    this.geaendert.delete(k);
  }
}
PebsAktualisieren.gebunden = new WeakMap();
PebsAktualisieren.TEXTE = { laeuft: "Wird aktualisiert …", ok: "Aktualisiert", fehler: "Nicht aktualisiert" };
PebsAktualisieren.STIL = `
  [data-pebs-ak] { transition:transform .12s ease, background-color .25s ease, border-color .25s ease, color .25s ease; }
  [data-pebs-ak]:active { transform:scale(.94); }
  [data-pebs-ak] ha-icon { display:inline-flex; transition:transform .45s ease; }
  @media (hover: hover) {
    [data-pebs-ak]:not(.pebs-ak-laeuft, .pebs-ak-ok, .pebs-ak-fehler, :disabled):hover ha-icon { transform:rotate(180deg); }
  }
  .pebs-ak-laeuft, .pebs-ak-ok, .pebs-ak-fehler { position:relative; overflow:hidden; opacity:1 !important; }
  .pebs-ak-laeuft { pointer-events:none; cursor:progress; }
  .pebs-ak-laeuft .pebs-ak-ikon { animation:pebs-ak-drehen 1s linear infinite; animation-delay:var(--pebs-ak-phase, 0ms); }
  .pebs-ak-laeuft:not(.pebs-ak-rund)::after {
    content:""; position:absolute; inset:0; border-radius:inherit; pointer-events:none;
    background:linear-gradient(105deg, transparent 30%, rgba(255,255,255,.5) 50%, transparent 70%) no-repeat;
    background:linear-gradient(105deg, transparent 30%, color-mix(in srgb, currentColor 40%, transparent) 50%, transparent 70%) no-repeat;
    background-size:250% 100%; animation:pebs-ak-streifen 1.4s ease-in-out infinite;
  }
  .pebs-ak-laeuft.pebs-ak-rund { color:var(--primary-color, #03a9f4) !important; animation:pebs-ak-puls 1.2s ease-out infinite; }
  .pebs-ak-ok { background:var(--success-color, #43a047) !important; border-color:var(--success-color, #43a047) !important; color:#fff !important; }
  .pebs-ak-fehler { background:var(--error-color, #db4437) !important; border-color:var(--error-color, #db4437) !important; color:#fff !important;
    animation:pebs-ak-wackeln .45s ease-in-out; }
  .pebs-ak-ok .pebs-ak-ikon { animation:pebs-ak-hupf .5s cubic-bezier(.3, 1.6, .5, 1) both; }
  .pebs-ak-grund { display:block; flex-basis:100%; margin-top:4px; color:var(--error-color, #db4437); font-size:.8rem; line-height:1.3; }
  @keyframes pebs-ak-drehen { to { transform:rotate(360deg); } }
  @keyframes pebs-ak-streifen { from { background-position:130% 0; } to { background-position:-30% 0; } }
  @keyframes pebs-ak-puls {
    from { box-shadow:0 0 0 0 rgba(3, 169, 244, .45); box-shadow:0 0 0 0 color-mix(in srgb, var(--primary-color, #03a9f4) 45%, transparent); }
    to { box-shadow:0 0 0 10px rgba(3, 169, 244, 0); box-shadow:0 0 0 10px color-mix(in srgb, var(--primary-color, #03a9f4) 0%, transparent); }
  }
  @keyframes pebs-ak-hupf { from { transform:scale(.2) rotate(-120deg); opacity:0; } to { transform:none; opacity:1; } }
  @keyframes pebs-ak-wackeln { 20%, 60% { transform:translateX(-3px); } 40%, 80% { transform:translateX(3px); } }
  @media (prefers-reduced-motion: reduce) {
    .pebs-ak-laeuft .pebs-ak-ikon { animation-duration:2.5s; }
    .pebs-ak-laeuft::after, .pebs-ak-laeuft.pebs-ak-rund, .pebs-ak-ok .pebs-ak-ikon, .pebs-ak-fehler { animation:none; }
  }
`;

// ------------------------------------------------------------------ Zeile „Zuletzt aktualisiert“ (gleich in allen peBs-Karten)
// Steht neben jedem Aktualisieren-Knopf: immer mit Datum und Uhrzeit, z. B. „Zuletzt aktualisiert: 27.12.2026, 17:13 Uhr“.
// zeit: ISO-Text, Millisekunden oder leer (dann „noch nie“). Reiner Text ohne HTML.
const pebsStand = (zeit) => {
  const d = new Date(typeof zeit === "string" ? zeit.trim().replace(/^(\d{4}-\d{2}-\d{2}) (?=\d)/, "$1T") : zeit || NaN);
  if (Number.isNaN(d.getTime())) return "Zuletzt aktualisiert: noch nie";
  const z = (n) => String(n).padStart(2, "0");
  return `Zuletzt aktualisiert: ${z(d.getDate())}.${z(d.getMonth() + 1)}.${d.getFullYear()}, ${z(d.getHours())}:${z(d.getMinutes())} Uhr`;
};
// ------------------------------------------------------------------ Ende „Animierter Aktualisieren-Knopf“

// ------------------------------------------------------------------ Auf- und Zuklappen (gleich in allen peBs-Karten)
// Jeder aufklappbare Bereich (<details>) zeigt rechts in seiner Überschrift einen Doppelpfeil als Markierung: nach unten =
// lässt sich aufklappen, nach oben = ist offen. Die ganze Zeile der Überschrift reagiert auf Tipp und Klick, ein Tipp auf
// eine offene Überschrift klappt den Bereich wieder zu. Ist ein Bereich offen, steht an seinem Ende die Zeile „Zuklappen“
// mit Doppelpfeil nach oben – auch sie reagiert auf ganzer Breite. Danach rollt die Überschrift wieder ins Bild, falls sie
// nach oben hinausgeschoben war. Am Aufbau der Karte ändert sich nichts: Pfeil und Zeile unten sind reine Gestaltung
// (::after), der Tipp auf die Zeile unten wird an der Wurzel abgefangen; die Karte erfährt das Zuklappen wie gewohnt über
// „toggle“. Ausnehmen: <details data-pebs-klapp="aus"> (z. B. Menüs, die nur wie ein Aufklapp-Bereich gebaut sind).
// Bereiche mit eigenem Verfahren (die Karte merkt sich selbst, was offen ist, und zeichnet neu; ab 02.01.2027): In die Zeile
// oben kommt ${PebsKlappen.kopf(offen)} – Doppelpfeil rechts, mit kopf(offen, true) steht davor „aufklappen“ bzw.
// „zuklappen“, mit kopf(offen, false, true) sitzt der Pfeil oben (der aufgeklappte Inhalt steckt in derselben Zeile). Ans
// Ende des offenen Bereichs kommt ${PebsKlappen.fuss(`data-aktion="…"`)} mit genau den data-Angaben der Zeile oben: eine
// Zeile über die ganze Breite, die dasselbe auslöst; danach rollt die Zeile oben wieder ins Bild. Ein kleiner Knopf oder Link,
// der darunter etwas aufklappt, bekommt ${PebsKlappen.kopfKlein(offen)}: kleiner Doppelpfeil hinter dem Text.
// Einbinden: PebsKlappen.anbinden(shadowRoot) – auch für Fenster mit eigener Wurzel; mehrfaches Anbinden schadet nicht.
class PebsKlappen {
  static anbinden(wurzel) {
    if (!wurzel) return null;
    let k = PebsKlappen.gebunden.get(wurzel);
    if (!k) {
      k = new PebsKlappen(wurzel);
      PebsKlappen.gebunden.set(wurzel, k);
    }
    return k;
  }

  constructor(wurzel) {
    this.wurzel = wurzel;
    try {
      const blatt = new CSSStyleSheet();
      blatt.replaceSync(PebsKlappen.stil());
      wurzel.adoptedStyleSheets = [...(wurzel.adoptedStyleSheets || []), blatt];
    } catch (e) {
      return; // ältere Browser oder Tests ohne echtes DOM: ohne Pfeil und ohne Zeile unten
    }
    if (typeof wurzel.addEventListener !== "function") return;
    wurzel.addEventListener("click", (e) => this.klick(e));
    wurzel.addEventListener("click", (e) => this.fussKlick(e), true);
    wurzel.addEventListener("keydown", (e) => {
      if (e.defaultPrevented || (e.key !== "Enter" && e.key !== " ") || !e.target?.classList?.contains("pebs-klapp-fuss")) return;
      e.preventDefault();
      e.target.click();
    });
  }

  // Angaben für die Zeile oben eines Bereichs mit eigenem Verfahren
  static kopf(auf, wort = false, innen = false) {
    return ` data-pebs-kopf="${auf ? "auf" : "zu"}"${wort ? " data-pebs-wort" : ""}${innen ? " data-pebs-innen" : ""}`;
  }

  // kleiner Doppelpfeil hinter einem Knopf oder Link, der darunter etwas aufklappt
  static kopfKlein(auf) {
    return ` data-pebs-auf="${auf ? "auf" : "zu"}"`;
  }

  // Zeile „Zuklappen“ unten; angaben = dieselben data-Angaben wie in der Zeile oben
  static fuss(angaben, text = "Zuklappen") {
    return `<div class="pebs-klapp-fuss" role="button" tabindex="0" ${angaben}>${text}</div>`;
  }

  // Tipp auf „Zuklappen“ unten: Die Karte klappt selbst zu (gleiche data-Angaben) – hier rollt nur die Zeile oben ins Bild
  fussKlick(e) {
    const f = e.target?.closest?.(".pebs-klapp-fuss");
    if (!f || typeof requestAnimationFrame !== "function") return;
    const daten = [...f.attributes].filter((a) => a.name.startsWith("data-") && !/^data-pebs-(kopf|auf|wort|innen|weiter)$/.test(a.name));
    if (!daten.length) return;
    const passt = (el) => daten.every((a) => el.getAttribute(a.name) === a.value);
    const wahl = daten.map((a) => `[${a.name}]`).join("");
    const zeigen = (rest) => {
      const kopf = [...this.wurzel.querySelectorAll(`[data-pebs-kopf]${wahl}, [data-pebs-auf]${wahl}`)].find(passt);
      if (kopf && (kopf.getAttribute("data-pebs-kopf") || kopf.getAttribute("data-pebs-auf")) === "zu") {
        if (typeof PebsPosition !== "undefined" && PebsPosition.zeigen) return PebsPosition.zeigen(kopf);
        const r = kopf.getBoundingClientRect();
        const hoehe = window.innerHeight || document.documentElement.clientHeight;
        if (r.top < 64 || r.top > hoehe - 40) kopf.scrollIntoView({ block: "center", behavior: "auto" });
      } else if (rest) setTimeout(() => zeigen(rest - 1), 120);
    };
    requestAnimationFrame(() => requestAnimationFrame(() => zeigen(5)));
  }

  // Ein Klick, der den Bereich selbst trifft (nicht seinen Inhalt), und zwar in der Zeile ganz unten
  klick(e) {
    const d = e.target;
    if (!d || d.localName !== "details" || !d.open || d.getAttribute("data-pebs-klapp") === "aus") return;
    if (!PebsKlappen.inZeileUnten(d, e.clientY)) return;
    e.preventDefault();
    d.open = false;
    const kopf = d.querySelector(":scope > summary") || d;
    const zeigen = () => {
      const r = kopf.getBoundingClientRect();
      const hoehe = window.innerHeight || document.documentElement.clientHeight;
      if (r.top < 64 || r.bottom > hoehe) kopf.scrollIntoView({ block: "center", behavior: "auto" });
    };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(zeigen);
    else zeigen();
  }

  static inZeileUnten(d, y) {
    const r = d.getBoundingClientRect();
    let hoehe = 40, rand = 0;
    try {
      const zeile = getComputedStyle(d, "::after"), eigen = getComputedStyle(d);
      const px = (v) => parseFloat(v) || 0;
      hoehe = (px(zeile.height) || 20) + px(zeile.paddingTop) + px(zeile.paddingBottom) + px(zeile.borderTopWidth);
      rand = px(eigen.paddingBottom) + px(eigen.borderBottomWidth);
    } catch (e) {
      /* dann mit den üblichen Maßen */
    }
    return y >= r.bottom - rand - hoehe - 1 && y <= r.bottom;
  }

  static pfeil(pfad) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#8a8a8a" d="${pfad}"/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }

  static stil() {
    const K = `details:not([data-pebs-klapp="aus"])`;
    const runter = PebsKlappen.pfeil("M16.59,5.59L18,7L12,13L6,7L7.41,5.59L12,10.17L16.59,5.59M16.59,11.59L18,13L12,19L6,13L7.41,11.59L12,16.17L16.59,11.59Z");
    const hoch = PebsKlappen.pfeil("M7.41,18.41L6,17L12,11L18,17L16.59,18.41L12,13.83L7.41,18.41M7.41,12.41L6,11L12,5L18,11L16.59,12.41L12,7.83L7.41,12.41Z");
    return `
      ${K} > summary { cursor: pointer; list-style: none; position: relative; box-sizing: border-box; padding-right: 30px;
        min-height: 28px; -webkit-tap-highlight-color: transparent; }
      ${K} > summary::-webkit-details-marker { display: none; }
      ${K} > summary::marker { content: ""; }
      ${K} > summary::after { content: ""; position: absolute; right: 4px; top: 50%; width: 22px; height: 22px;
        margin: -11px 0 0; padding: 0; border: 0; transform: none; background: ${runter} center / 22px 22px no-repeat; }
      ${K}[open] > summary::after { background-image: ${hoch}; }
      ${K}[open]::after { content: "Zuklappen"; display: block; box-sizing: content-box; height: 20px; line-height: 20px;
        margin: 8px 0 0; padding: 10px 30px 10px 4px; border-top: 1px solid var(--divider-color, rgba(127, 127, 127, 0.3));
        color: var(--secondary-text-color, #727272); font-size: 13px; font-weight: 400; text-align: left; cursor: pointer;
        background: ${hoch} right 4px center / 22px 22px no-repeat; -webkit-tap-highlight-color: transparent; }
      [data-pebs-kopf] { position: relative; box-sizing: border-box; cursor: pointer; padding-right: 34px !important;
        -webkit-tap-highlight-color: transparent; }
      [data-pebs-kopf][data-pebs-innen] { padding-right: 0 !important; }
      [data-pebs-kopf]::after { content: ""; position: absolute; right: 6px; top: 50%; width: 22px; height: 22px; margin: -11px 0 0;
        padding: 0; border: 0; transform: none; background: #8a8a8a; pointer-events: none;
        -webkit-mask: ${runter} center / 22px 22px no-repeat; mask: ${runter} center / 22px 22px no-repeat; }
      [data-pebs-kopf="auf"]::after { -webkit-mask-image: ${hoch}; mask-image: ${hoch}; }
      [data-pebs-kopf][data-pebs-innen]::after { top: 10px; margin: 0; }
      [data-pebs-kopf][data-pebs-wort] { padding-right: 112px !important; }
      [data-pebs-kopf][data-pebs-wort]::before { content: "aufklappen"; position: absolute; right: 31px; top: 50%; height: 20px;
        margin: -10px 0 0; line-height: 20px; font-size: 12px; font-weight: 600; color: var(--primary-color, #03a9f4);
        white-space: nowrap; pointer-events: none; }
      [data-pebs-kopf="auf"][data-pebs-wort]::before { content: "zuklappen"; }
      [data-pebs-kopf][data-pebs-wort]::after { background: var(--primary-color, #03a9f4); }
      [data-pebs-auf]::after { content: ""; display: inline-block; flex: none; width: 16px; height: 16px; margin: 0 -2px 0 4px; padding: 0;
        border: 0; vertical-align: -3px; background: currentColor; -webkit-mask: ${runter} center / 16px 16px no-repeat;
        mask: ${runter} center / 16px 16px no-repeat; }
      [data-pebs-auf="auf"]::after { -webkit-mask-image: ${hoch}; mask-image: ${hoch}; }
      :is(.kpi, .kachel)[data-pebs-auf] { position: relative; }
      :is(.kpi, .kachel)[data-pebs-auf]::after { position: absolute; top: 7px; right: 8px; margin: 0; background: #8a8a8a; }
      .pebs-klapp-fuss { display: block; box-sizing: border-box; width: 100%; margin: 8px 0 2px; padding: 8px 34px 8px 10px;
        min-height: 36px; line-height: 20px; border: 0; border-radius: 8px; font-size: 13px; font-weight: 600; text-align: left;
        color: var(--secondary-text-color, #727272); cursor: pointer; user-select: none; -webkit-user-select: none;
        background: ${hoch} right 6px center / 22px 22px no-repeat rgba(127, 127, 127, 0.14);
        -webkit-tap-highlight-color: transparent; }
      @media (max-width: 480px) {
        [data-pebs-kopf][data-pebs-wort] { padding-right: 34px !important; }
        [data-pebs-kopf][data-pebs-wort]::before { display: none; }
      }
    `;
  }
}
PebsKlappen.gebunden = new WeakMap();
// ------------------------------------------------------------------ Ende „Auf- und Zuklappen“

// ------------------------------------------------------------------ Mit zwei Fingern zoomen (gleich in allen peBs-Karten)
// Jede angezeigte Datei (Seiten eines PDFs, Bild, Foto) lässt sich mit zwei Fingern größer und kleiner ziehen – die Stelle
// zwischen den Fingern bleibt dabei stehen. Am Rechner dasselbe mit Strg + Mausrad bzw. der Zwei-Finger-Geste am Touchpad.
// Gezoomt wird nur die Datei in ihrem Rahmen (der Behälter mit eigenem Rollbalken), nie die ganze Seite.
// Einbinden: PebsZoom.anbinden(shadowRoot, { wahl, stand, ende, min, max }) – mehrfaches Anbinden schadet nicht.
//   wahl   CSS-Auswahl der Behälter (rollbar, enthalten <img> bzw. <canvas>), z. B. ".ent-dok-seiten"
//   stand  (behaelter) → jetziger Zoom der Karte (1 = so breit wie der Platz); fehlt er, merkt sich der Baustein den Zoom
//   ende   (behaelter, zoom) → nach der Geste: die Karte übernimmt den Zoom (Knöpfe, Prozent, PDF scharf neu zeichnen)
// Während der Geste setzt der Baustein nur die Breite der Bilder/Seiten (Höhe folgt) und hält die Stelle fest; der Behälter
// trägt solange die Klasse „pebs-zoomt“, mit Zoom über 1 die Klasse „pebs-gezoomt“ (z. B. für align-items: flex-start).
// Im CSS der Karte für die Behälter: touch-action: pan-x pan-y (sonst zoomt mancher Browser die ganze Seite).
// Einzelnes Foto ohne Zoom-Knöpfe: <div class="pebs-zb"><img …></div>, dazu { wahl: ".pebs-zb", min: 1 } ohne stand/ende und
// im CSS .pebs-zb { overflow: auto; max-height: …; touch-action: pan-x pan-y; } – bei 100 % sieht es aus wie vorher.
// PDF nach der Geste: PebsZoom.scharf(…) zeichnet die Seiten in der neuen Größe nach und tauscht sie erst aus, wenn sie
// fertig sind (kein weißes Aufblitzen, der Ausschnitt bleibt). PebsZoom.skala(…) begrenzt die Bildpunkte je Seite.
const PebsZoom = {
  MIN: 0.5,
  MAX: 5, // gleiche Grenzen wie in der Vorschau des peBs Assistenten (dort eigenes Verfahren: _fingerZoom)
  PIXEL: 16000000, // höchstens so viele Bildpunkte je gezeichneter Seite – mehr zeigt das Gerät als leere Fläche
  PIXEL_ALLE: 80000000, // und für alle gezeichneten Seiten zusammen (Arbeitsspeicher am Handy)
  /* Maßstab für pdf.js: Seite v1 (Maßstab 1) in css Pixel Breite, scharf für die Pixeldichte, aber nie zu groß */
  skala(v1, css, seiten = 1) {
    const dichte = Math.min(window.devicePixelRatio || 1, 3);
    const grenze = Math.min(PebsZoom.PIXEL, PebsZoom.PIXEL_ALLE / Math.max(1, seiten));
    return Math.min((css / v1.width) * dichte, Math.sqrt(grenze / Math.max(1, v1.width * v1.height)));
  },
  /* Gezeichnete Seiten (canvas 1 = Seite 1 …) in ihrer jetzigen Breite scharf neu zeichnen. gilt() = false bricht ab. */
  async scharf(pdf, behaelter, gilt, aufgaben = []) {
    const alte = [...behaelter.querySelectorAll("canvas")];
    for (let i = 0; i < alte.length; i++) {
      if (!gilt()) return;
      try {
        const seite = await pdf.getPage(i + 1);
        const alt = alte[i];
        const viewport = seite.getViewport({ scale: PebsZoom.skala(seite.getViewport({ scale: 1 }), alt.offsetWidth, alte.length) });
        const neu = document.createElement("canvas");
        neu.width = Math.floor(viewport.width);
        neu.height = Math.floor(viewport.height);
        neu.className = alt.className;
        neu.style.cssText = alt.style.cssText;
        const aufgabe = seite.render({ canvas: neu, viewport });
        aufgaben.push(aufgabe);
        await aufgabe.promise;
        if (!gilt()) return;
        neu.style.cssText = alt.style.cssText;
        alt.replaceWith(neu);
      } catch (_err) { return; } // abgebrochen: die bisherigen Seiten bleiben stehen
    }
  },
  anbinden(wurzel, wahlen = {}) {
    if (!wurzel || !wahlen.wahl) return;
    const liste = wurzel.__pebsZoom || (wurzel.__pebsZoom = []);
    if (liste.some((w) => w.wahl === wahlen.wahl)) return;
    liste.push(wahlen);
    if (liste.length > 1) return; // die Hörer gibt es schon
    let g = null; // laufende Geste
    const finde = (ziel) => {
      for (const w of liste) {
        const el = ziel?.closest?.(w.wahl);
        if (el) return { el, w };
      }
      return null;
    };
    const teile = (el) => [...el.querySelectorAll("img, canvas")].filter((t) => t.offsetWidth > 0);
    const beginnen = (el, w, x, y) => {
      const jetzt = Number(w.stand ? w.stand(el) : el.__pebsZ) || 1;
      const alle = teile(el);
      // die Stelle unter den Fingern: das Bild bzw. die Seite dort und der Punkt darin als Anteil
      const weg = (t) => { const q = t.getBoundingClientRect(); return Math.max(q.top - y, y - q.bottom, 0); };
      const bei = alle.length ? alle.reduce((m, t) => (weg(t) < weg(m) ? t : m)) : null;
      const q = bei?.getBoundingClientRect();
      return {
        el, w, z0: jetzt, z: jetzt, bei,
        rx: q ? (x - q.left) / q.width : 0, ry: q ? (y - q.top) / q.height : 0,
        teile: alle.map((t) => ({ t, basis: t.offsetWidth / jetzt })),
      };
    };
    const setzen = (z, x, y) => {
      z = Math.min(g.w.max || PebsZoom.MAX, Math.max(g.w.min || PebsZoom.MIN, z));
      g.z = z; g.x = x; g.y = y;
      const normal = !g.w.ende && z <= 1.01; // einzelnes Foto: bei 100 % wieder genau wie vorher
      for (const { t, basis } of g.teile) {
        t.style.maxWidth = t.style.maxHeight = normal ? "" : "none";
        t.style.width = normal ? "" : `${Math.round(basis * z)}px`;
        t.style.height = normal ? "" : "auto";
      }
      g.el.classList.add("pebs-zoomt");
      g.el.classList.toggle("pebs-gezoomt", z > 1.01);
      const q = g.bei?.getBoundingClientRect();
      if (!q) return;
      g.el.scrollLeft += q.left + g.rx * q.width - x;
      g.el.scrollTop += q.top + g.ry * q.height - y;
    };
    const beenden = () => {
      if (!g) return;
      if (g.x !== undefined && g.z !== 1 && Math.abs(g.z - 1) < 0.06) setzen(1, g.x, g.y); // knapp daneben: wieder volle Breite
      const fertig = g;
      g = null;
      fertig.el.classList.remove("pebs-zoomt");
      const z = Math.round(fertig.z * 100) / 100;
      fertig.el.__pebsZ = z;
      if (Math.abs(z - fertig.z0) < 0.005) return;
      try { fertig.w.ende?.(fertig.el, z); } catch (_err) { /* die Ansicht bleibt, wie sie ist */ }
    };
    const mitte = (a, b) => [(a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2];
    const abstand = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;

    wurzel.addEventListener("touchstart", (ev) => {
      if (ev.touches.length !== 2) { if (ev.touches.length > 2) beenden(); return; }
      const f = finde(ev.target);
      if (!f) return;
      const [a, b] = ev.touches;
      const [x, y] = mitte(a, b);
      g = beginnen(f.el, f.w, x, y);
      g.d0 = abstand(a, b);
      if (ev.cancelable) ev.preventDefault();
    }, { passive: false });
    wurzel.addEventListener("touchmove", (ev) => {
      if (!g || ev.touches.length !== 2) return;
      if (ev.cancelable) ev.preventDefault();
      const [a, b] = ev.touches;
      const [x, y] = mitte(a, b);
      setzen(g.z0 * (abstand(a, b) / g.d0), x, y);
    }, { passive: false });
    const los = (ev) => { if (g && ev.touches.length < 2) beenden(); };
    wurzel.addEventListener("touchend", los);
    wurzel.addEventListener("touchcancel", los);

    // Rechner: Strg + Mausrad, Zwei-Finger-Geste am Touchpad (kommt als Mausrad mit Strg an)
    let radZeit = 0;
    wurzel.addEventListener("wheel", (ev) => {
      if (!ev.ctrlKey) return;
      const f = finde(ev.target);
      if (!f) return;
      ev.preventDefault();
      if (!g || g.el !== f.el || g.rad !== true) {
        beenden();
        g = beginnen(f.el, f.w, ev.clientX, ev.clientY);
        g.rad = true;
      }
      const schritt = Math.max(-60, Math.min(60, ev.deltaY));
      setzen(g.z * Math.exp(-schritt / 300), ev.clientX, ev.clientY);
      clearTimeout(radZeit);
      radZeit = setTimeout(() => { if (g?.rad) beenden(); }, 260);
    }, { passive: false });
  },
};

// ------------------------------------------------------------------ ✕ zum Leeren (gleich in allen peBs-Karten)
// Jedes Eingabe- und Suchfeld (Text, Zahl, Suche, E-Mail, Telefon, Passwort, mehrzeilig) zeigt rechts ein ✕, sobald etwas
// drinsteht: in Suchfeldern immer, in den anderen Feldern, solange man darin schreibt (am Rechner auch beim Darüberfahren).
// Ein Tipp aufs ✕ leert das Feld und meldet das der Karte wie getippt: „input“ sofort, „change“ beim Verlassen des Felds –
// oder sofort, wenn das Feld nicht ausgewählt war. Ein Suchfeld, das nicht ausgewählt war, wird dabei nicht ausgewählt
// (am Handy geht keine Tastatur auf). Strg+Z direkt danach holt den Text zurück. Am Aufbau der Karte ändert sich nichts:
// Das ✕ ist ein Hintergrundbild im Feld, ein Tipp in seinen Bereich wird abgefangen. Ohne ✕ bleiben Datum und Uhrzeit,
// schreibgeschützte Felder und Felder mit data-pebs-x="aus" (z. B. mit eigenem Knopf zum Leeren).
// Einbinden: PebsLeeren.anbinden(shadowRoot) – auch für Fenster mit eigener Wurzel; mehrfaches Anbinden schadet nicht.
class PebsLeeren {
  static anbinden(wurzel) {
    if (!wurzel) return null;
    let l = PebsLeeren.gebunden.get(wurzel);
    if (!l) {
      l = new PebsLeeren(wurzel);
      PebsLeeren.gebunden.set(wurzel, l);
    }
    return l;
  }

  constructor(wurzel) {
    this.wurzel = wurzel;
    this.treffer = null;
    this.ueber = null;
    try {
      const blatt = new CSSStyleSheet();
      blatt.replaceSync(PebsLeeren.stil());
      wurzel.adoptedStyleSheets = [...(wurzel.adoptedStyleSheets || []), blatt];
    } catch (e) {
      return; // ältere Browser oder Tests ohne echtes DOM: ohne ✕
    }
    if (typeof wurzel.addEventListener !== "function") return;
    this.markieren(wurzel);
    if (typeof MutationObserver !== "undefined") {
      new MutationObserver((liste) => {
        for (const m of liste) for (const n of m.addedNodes) if (n.nodeType === 1) this.markieren(n);
      }).observe(wurzel, { childList: true, subtree: true });
    }
    const an = (art, f) => wurzel.addEventListener(art, f, true);
    an("pointerdown", (e) => this.runter(e));
    an("mousedown", (e) => {
      // Ohne frisches pointerdown hier prüfen: Am Handy schluckt der Griff zum Vergrößern niedriger Textfelder (unten rechts,
      // für Finger größer) die Berührung, nur mousedown und click kommen an (seit 28.12.2026).
      const t = this.treffer;
      if (!t || t.el !== e.target || Date.now() - t.zeit > 2500) this.runter(e);
      if (this.treffer && this.treffer.el === e.target) e.preventDefault(); // Fokus und Einfügemarke bleiben, wo sie sind
    });
    an("click", (e) => this.klick(e));
    an("pointerover", (e) => {
      if (e.pointerType === "mouse") this.breite(e.target);
    });
    an("pointermove", (e) => this.zeiger(e));
    an("pointerout", (e) => {
      if (e.target === this.ueber) this.zeiger(null);
    });
    an("focusin", (e) => this.breite(e.target));
    an("focusout", (e) => this.verlassen(e.target));
    an("input", (e) => {
      if (e.isTrusted && e.target) delete e.target._pebsLeerAlt; // danach selbst getippt: Strg+Z wie gewohnt
      if (e.target && e.target.localName === "textarea") this.breite(e.target); // Rollbalken kann dazukommen
    });
    an("change", (e) => {
      if (e.target) delete e.target._pebsLeerOffen;
    });
    an("keydown", (e) => this.taste(e));
  }

  static feld(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.localName === "textarea") return true;
    return el.localName === "input" && PebsLeeren.TYPEN.includes(el.type);
  }

  static suche(el) {
    if (el.type === "search" || el.getAttribute("role") === "searchbox") return true;
    const d = el.dataset ? Object.values(el.dataset) : [];
    const text = [el.name, el.getAttribute("class"), el.getAttribute("aria-label"), el.getAttribute("placeholder"), ...d].join(" ");
    return /such|search|filter/i.test(text);
  }

  // Felder kennzeichnen; ohne Platzhalter bekommen sie einen leeren, damit :placeholder-shown „leer“ anzeigt
  markieren(knoten) {
    const liste = PebsLeeren.feld(knoten) ? [knoten] : knoten.querySelectorAll ? knoten.querySelectorAll("input, textarea") : [];
    for (const el of liste) {
      if (!PebsLeeren.feld(el) || el.hasAttribute("data-pebs-x")) continue;
      const suche = PebsLeeren.suche(el);
      el.setAttribute("data-pebs-x", suche ? "suche" : "");
      if (!(el.getAttribute("placeholder") || "").trim()) el.setAttribute("placeholder", " ");
      if (suche && el.isConnected) this.breite(el);
    }
  }

  aktiv(el) {
    const a = el && el.getAttribute("data-pebs-x");
    return a !== null && a !== undefined && a !== "aus";
  }

  // Schmale Felder bekommen ein kleineres ✕; in mehrzeiligen Feldern rückt es links neben den Rollbalken
  breite(el) {
    if (!PebsLeeren.feld(el) || !this.aktiv(el)) return;
    if (el.localName === "textarea") {
      const st = getComputedStyle(el);
      const rb = el.offsetWidth - el.clientWidth - (parseFloat(st.borderLeftWidth) || 0) - (parseFloat(st.borderRightWidth) || 0);
      const neu = rb > 0 ? `${rb}px` : "";
      if (el.style.getPropertyValue("--pebs-x-rb") !== neu) {
        if (neu) el.style.setProperty("--pebs-x-rb", neu);
        else el.style.removeProperty("--pebs-x-rb");
      }
      return;
    }
    const w = el.offsetWidth;
    if (w) el.toggleAttribute("data-pebs-x-eng", w < 110);
  }

  leer(el) {
    try {
      return el.matches(":placeholder-shown");
    } catch (e) {
      return !el.value;
    }
  }

  // Ist das ✕ gerade zu sehen?
  sichtbar(el, e) {
    if (!this.aktiv(el) || el.readOnly || el.disabled || this.leer(el)) return false;
    if (el.getAttribute("data-pebs-x") === "suche" || this.wurzel.activeElement === el) return true;
    if (!e || e.pointerType !== "mouse") return false;
    try {
      return matchMedia("(any-hover: hover)").matches;
    } catch (x) {
      return true;
    }
  }

  // Liegt der Zeiger auf dem ✕? Rechts im Feld, bei mehrzeiligen Feldern oben rechts
  imX(el, e) {
    const r = el.getBoundingClientRect();
    if (!r.width) return false;
    const st = getComputedStyle(el);
    const rechts = el.localName === "textarea" // mehrzeilig: links vom Rollbalken
      ? r.left + (parseFloat(st.borderLeftWidth) || 0) + el.clientWidth
      : r.right - (parseFloat(st.borderRightWidth) || 0);
    const breite = el.hasAttribute("data-pebs-x-eng") ? 26 : 34;
    if (e.clientX < rechts - breite || e.clientX > rechts + 1) return false;
    if (el.localName === "textarea") return e.clientY <= r.top + (parseFloat(st.borderTopWidth) || 0) + 34;
    return true;
  }

  runter(e) {
    this.treffer = null;
    const el = e.target;
    if (e.button || !PebsLeeren.feld(el) || !this.sichtbar(el, e) || !this.imX(el, e)) return;
    this.treffer = { el, fokus: this.wurzel.activeElement === el, zeit: Date.now() };
  }

  klick(e) {
    const t = this.treffer;
    this.treffer = null;
    if (!t || t.el !== e.target || e.button || Date.now() - t.zeit > 2500 || !this.imX(t.el, e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.leeren(t.el, t.fokus);
  }

  leeren(el, fokus) {
    el._pebsLeerAlt = el.value;
    el.value = "";
    this.melden(el, fokus);
    if (fokus && !el.isConnected) this.wiederfinden(el); // die Karte hat das Feld neu gezeichnet: dort weiterschreiben
  }

  // input sofort; change beim Verlassen des Felds wie beim Tippen – oder sofort, wenn es nicht ausgewählt ist
  melden(el, fokus) {
    let ereignis;
    try {
      ereignis = new InputEvent("input", { bubbles: true, composed: true, inputType: "deleteContentBackward" });
    } catch (x) {
      ereignis = new Event("input", { bubbles: true, composed: true });
    }
    el.dispatchEvent(ereignis);
    if (fokus && el.isConnected && this.wurzel.activeElement === el) el._pebsLeerOffen = true;
    else el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  verlassen(el) {
    if (!el || !el._pebsLeerOffen) return;
    delete el._pebsLeerOffen;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  wiederfinden(alt) {
    const merkmal = (el) => [el.localName, el.type, el.name, el.getAttribute("class"),
      ...[...el.attributes].filter((a) => a.name.startsWith("data-") && !a.name.startsWith("data-pebs-x")).map((a) => `${a.name}=${a.value}`)].join("|");
    const m = merkmal(alt);
    const gleich = [...this.wurzel.querySelectorAll("input, textarea")].filter((el) => merkmal(el) === m);
    if (gleich.length === 1) {
      try {
        gleich[0].focus({ preventScroll: true });
      } catch (x) {
        /* nichts */
      }
    }
  }

  // Strg+Z gleich nach dem Leeren holt den Text zurück
  taste(e) {
    const el = e.target;
    if (!el || el._pebsLeerAlt === undefined || el.value !== "") return;
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || String(e.key).toLowerCase() !== "z") return;
    e.preventDefault();
    const alt = el._pebsLeerAlt;
    delete el._pebsLeerAlt;
    el.value = alt;
    const offen = el._pebsLeerOffen;
    delete el._pebsLeerOffen;
    el.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    if (!offen) el.dispatchEvent(new Event("change", { bubbles: true })); // war das Leeren schon gemeldet, auch das Zurückholen
  }

  // Maus über dem ✕: Hand als Zeiger, ✕ dunkler
  zeiger(e) {
    const el = e && e.pointerType === "mouse" && PebsLeeren.feld(e.target) && this.sichtbar(e.target, e) && this.imX(e.target, e)
      ? e.target : null;
    if (el === this.ueber) return;
    if (this.ueber) this.ueber.removeAttribute("data-pebs-x-ueber");
    this.ueber = el;
    if (el) el.setAttribute("data-pebs-x-ueber", "");
  }

  static stil() {
    const bild = (deckung) => `url("data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><circle cx='12' cy='12' r='10' fill='#7a7a7a' fill-opacity='${deckung}'/>`
      + "<path d='M8.2 8.2l7.6 7.6M15.8 8.2l-7.6 7.6' stroke='#fff' stroke-width='2.2' stroke-linecap='round'/></svg>")}")`;
    const v = '[data-pebs-x]:not([data-pebs-x="aus"]):not(:placeholder-shown):read-write';
    const zu = (z) => [`${v}:is(:focus, [data-pebs-x="suche"])${z}`];
    const ueber = (z) => [`${v}:hover${z}`];
    const regel = (sel, inhalt) => `${sel.join(", ")} { ${inhalt} }`;
    const an = `padding-right:30px !important; background-image:${bild(0.6)} !important; background-repeat:no-repeat !important;
      background-size:18px 18px !important; background-position:right 7px center !important; background-origin:padding-box !important;`;
    const eng = "padding-right:24px !important; background-size:15px 15px !important; background-position:right 5px center !important;";
    const oben = "background-position:right calc(7px + var(--pebs-x-rb, 0px)) top 7px !important;";
    const ohneDreher = "-webkit-appearance:none; appearance:none; margin:0;";
    return `
      ${regel(zu(""), an)}
      ${regel(zu("[data-pebs-x-eng]"), eng)}
      ${regel(zu("").map((s) => `textarea${s}`), oben)}
      ${regel(zu("[data-pebs-x-eng]").map((s) => `input[type="number"]${s}::-webkit-inner-spin-button`), ohneDreher)}
      @media (any-hover: hover) {
        ${regel(ueber(""), an)}
        ${regel(ueber("[data-pebs-x-eng]"), eng)}
        ${regel(ueber("").map((s) => `textarea${s}`), oben)}
        ${regel(ueber("[data-pebs-x-eng]").map((s) => `input[type="number"]${s}::-webkit-inner-spin-button`), ohneDreher)}
        ${v}[data-pebs-x-ueber] { cursor:pointer !important; background-image:${bild(0.9)} !important; }
      }
      textarea[data-pebs-x]:not([data-pebs-x="aus"]):read-write { padding-right:30px !important; }
      input[type="search"][data-pebs-x]:not([data-pebs-x="aus"])::-webkit-search-cancel-button { -webkit-appearance:none; appearance:none; display:none; }
    `;
  }
}
PebsLeeren.TYPEN = ["text", "search", "number", "email", "url", "tel", "password"];
PebsLeeren.gebunden = new WeakMap();
// ------------------------------------------------------------------ Ende „✕ zum Leeren“

// ------------------------------------------------------------------ Markieren und kopieren (gleich in allen peBs-Karten)
// Home Assistant sperrt im Dashboard das Markieren (hui-root: user-select:none). Der Baustein macht Texte und Zahlen der
// Karte wieder markierbar (am Handy lange drücken, am Rechner ziehen oder doppelklicken); Knöpfe, Reiter und Schalter
// bleiben ausgenommen. Solange etwas markiert oder ein Zettel offen ist, hält halten() das Neuzeichnen an und holt es
// danach nach. Der Klick am Ende einer Markierung löst nichts aus. In Diagrammen öffnet ein Tipp auf einen Teil mit
// data-tip (HTML) oder SVG-<title> einen Zettel mit den Werten: Er bleibt stehen, bis woanders getippt wird, lässt sich
// markieren und kopiert mit „Kopieren“ alles. zeigen(html|{text}, ereignis, element[, behaelter]) öffnet ihn auch für eigene Tooltips.
// Optionen: nurIn = nur diese Teile markierbar, tips = eigene Tooltips der Karte (bei offenem Zettel ausgeblendet),
// aktionen = weitere Teile, die selbst etwas tun (dort kein Zettel), titel = auch der Hinweistext (title) von HTML-Teilen.
class PebsMarkieren {
  constructor(wurzel, optionen = {}) {
    this.wurzel = wurzel;
    this.opt = optionen;
    this.wartet = new Map(); // aufgeschobenes Neuzeichnen, je Aufruf nur das letzte
    this.zettelEl = null;
    this.tippsBlatt = null;
    try {
      const blatt = new CSSStyleSheet();
      blatt.replaceSync(PebsMarkieren.stil(optionen));
      const neu = [blatt];
      if (optionen.tips) {
        this.tippsBlatt = new CSSStyleSheet();
        this.tippsBlatt.replaceSync(`${optionen.tips} { visibility:hidden !important; }`);
        this.tippsBlatt.disabled = true;
        neu.push(this.tippsBlatt);
      }
      wurzel.adoptedStyleSheets = [...(wurzel.adoptedStyleSheets || []), ...neu];
    } catch (e) {
      /* ältere Browser: ohne eigenen Stil */
    }
    if (!wurzel || typeof wurzel.addEventListener !== "function") return; // ohne echtes DOM (Tests)
    wurzel.addEventListener("pointerdown", (e) => this._runter(e), true);
    wurzel.addEventListener("click", (e) => this._klickVorher(e), true);
    wurzel.addEventListener("click", (e) => this._klickNachher(e));
    PebsMarkieren.global();
  }

  static stil(o) {
    return `${o.nurIn || ":host"} { -webkit-user-select:text; user-select:text; -webkit-touch-callout:default; }
    ${PebsMarkieren.NICHT_MARKIERBAR} { -webkit-user-select:none; user-select:none; }
    input, textarea, [contenteditable]:not([contenteditable="false"]) { -webkit-user-select:text; user-select:text; }
    .pebs-mk-zettel { position:absolute; z-index:30; box-sizing:border-box; min-width:130px; max-width:min(300px, calc(100% - 8px));
      padding:8px 10px 6px; border-radius:10px; border:1px solid var(--divider-color, #ddd); text-align:left; white-space:normal;
      background:var(--card-background-color, var(--ha-card-background, #fff)); color:var(--primary-text-color, #212121);
      box-shadow:0 4px 14px rgba(0,0,0,.22); font-size:.82rem; line-height:1.4; font-weight:normal; letter-spacing:normal;
      -webkit-user-select:text; user-select:text; pointer-events:auto; cursor:auto; }
    .pebs-mk-inhalt { overflow-wrap:anywhere; }
    .pebs-mk-inhalt.pebs-mk-text { white-space:pre-line; }
    .pebs-mk-leiste { display:flex; justify-content:flex-end; gap:6px; margin-top:6px; }
    .pebs-mk-zettel button { all:unset; display:inline-flex; align-items:center; box-sizing:border-box; padding:3px 10px; min-height:26px;
      border-radius:13px; border:1px solid var(--divider-color, #ddd); font:inherit; font-size:.78rem; line-height:1.2;
      color:var(--primary-color, #03a9f4); background:transparent; cursor:pointer; -webkit-user-select:none; user-select:none; }
    .pebs-mk-zettel button:focus-visible { outline:2px solid var(--primary-color, #03a9f4); outline-offset:1px; }
    .pebs-mk-zettel button.pebs-mk-zu { color:var(--secondary-text-color, #727272); }`;
  }

  // Markierter Text in dieser Karte?
  markiert() {
    let s = null;
    try {
      s = this.wurzel.getSelection ? this.wurzel.getSelection() : document.getSelection();
    } catch (e) {
      s = null;
    }
    if (!s || s.isCollapsed || !s.rangeCount || !String(s).trim()) return false;
    const drin = (n) => !!n && (n === this.wurzel.host || this.wurzel.contains(n));
    if (drin(s.anchorNode) || drin(s.focusNode)) return true;
    try {
      const r = s.getComposedRanges ? s.getComposedRanges({ shadowRoots: [this.wurzel] })[0] : null;
      return !!r && (drin(r.startContainer) || drin(r.endContainer));
    } catch (e) {
      return false;
    }
  }

  belegt() {
    if (this.zettelEl && !this.zettelEl.isConnected) this.zettelZu(false);
    return !!this.zettelEl || this.markiert();
  }

  // Am Anfang des Neuzeichnens: if (this._mk.halten(() => this._render())) return; – später kommt jeder Aufruf einmal dran
  halten(weiter) {
    if (!this.belegt()) return false;
    const k = String(weiter);
    this.wartet.delete(k);
    this.wartet.set(k, weiter);
    PebsMarkieren.wartende.add(this);
    return true;
  }

  nachholen() {
    if (PebsMarkieren.unten || this.belegt()) return;
    PebsMarkieren.wartende.delete(this);
    const alle = [...this.wartet.values()];
    this.wartet.clear();
    alle.forEach((f) => {
      try {
        f();
      } catch (e) {
        console.error(e);
      }
    });
  }

  // Knopf antippen beendet die Markierung, damit er wirkt; in Text tippen erledigt der Browser selbst
  _runter(e) {
    if (e.button || !this.markiert()) return;
    let weg = !!this.opt.nurIn;
    for (const el of e.composedPath()) {
      if (el === this.wurzel) break;
      if (!el || el.nodeType !== 1) continue;
      if (el.matches(PebsMarkieren.STEUERUNG)) {
        weg = true;
        break;
      }
      const st = getComputedStyle(el);
      const us = st.userSelect || st.webkitUserSelect;
      if (us && us !== "auto") {
        weg = us === "none";
        break;
      }
    }
    if (weg) {
      try {
        document.getSelection().removeAllRanges();
      } catch (e2) {
        /* nichts */
      }
    }
  }

  // Ende einer Markierung (ziehen, doppelt oder dreifach klicken): nicht auf- und zuklappen oder auswählen
  _klickVorher(e) {
    if (e.button || !this.markiert()) return;
    let zusammenfassung = false;
    for (const el of e.composedPath()) {
      if (el === this.wurzel) break;
      if (!el || el.nodeType !== 1) continue;
      if (el.matches(PebsMarkieren.STEUERUNG)) return;
      if (el.localName === "summary") zusammenfassung = true;
    }
    e.stopImmediatePropagation();
    e.stopPropagation();
    if (zusammenfassung) e.preventDefault();
  }

  _klickNachher(e) {
    if (e.button || this.markiert()) return;
    let quelle = null;
    for (const el of e.composedPath()) {
      if (el === this.wurzel) break;
      if (!el || el.nodeType !== 1) continue;
      if (el.classList.contains("pebs-mk-zettel") || el.matches(PebsMarkieren.AKTION)) return;
      if (this.opt.aktionen && el.matches(this.opt.aktionen)) return;
      if (!quelle) quelle = PebsMarkieren.quelle(el, this.opt.titel);
    }
    if (!quelle) return;
    // erst nach den Klick-Handlern der Karte: zeichnet sie dabei neu, war es eine Aktion – dann kein Zettel
    const pfad = e.composedPath();
    const ort = { clientX: e.clientX, clientY: e.clientY, composedPath: () => pfad };
    setTimeout(() => {
      if (quelle.el.isConnected && !this.markiert()) {
        this.zeigen(quelle.html != null ? quelle.html : { text: quelle.text }, ort, quelle.el);
      }
    }, 0);
  }

  static quelle(el, mitTitel) {
    const tip = el.getAttribute("data-tip");
    if (tip && tip.trim()) return { el, html: tip };
    if (typeof SVGElement !== "undefined" && el instanceof SVGElement) {
      const t = [...el.children].find((k) => k.localName === "title");
      const text = t ? t.textContent.trim() : "";
      if (text) return { el, text };
    }
    const titel = mitTitel ? (el.getAttribute("title") || "").trim() : "";
    return titel ? { el, text: titel } : null;
  }

  // Zettel mit den Werten (html: Text mit HTML der Karte, sonst { text }); behaelter: wohin (auch die Wurzel selbst)
  zeigen(inhaltWert, ereignis, el, behaelter) {
    this.zettelZu(false);
    const pfad = ereignis && ereignis.composedPath ? ereignis.composedPath() : [];
    // Kind ohne eigenes Schatten-DOM (dort würde der Zettel nicht gezeigt), sonst die Wurzel selbst
    const ohne = (x) => x && x.nodeType === 1 && !x.shadowRoot && !/^(style|link|script|template)$/.test(x.localName);
    behaelter = behaelter
      || pfad.find((x) => x && x.localName === "ha-card" && this.wurzel.contains(x))
      || (el && el.closest && el.closest("ha-card"))
      || this.wurzel.querySelector("ha-card")
      || [...this.wurzel.children].find(ohne)
      || this.wurzel;
    const mass = behaelter.host || behaelter; // an der Wurzel selbst: an der Karte messen
    const z = document.createElement("div");
    z.className = "pebs-mk-zettel";
    z.setAttribute("role", "dialog");
    z.setAttribute("aria-label", "Werte");
    z.innerHTML = '<div class="pebs-mk-inhalt"></div><div class="pebs-mk-leiste">'
      + '<button type="button" class="pebs-mk-kopieren">Kopieren</button>'
      + '<button type="button" class="pebs-mk-zu" title="Schließen" aria-label="Schließen">✕</button></div>';
    const inhalt = z.firstElementChild;
    if (typeof inhaltWert === "string") inhalt.innerHTML = inhaltWert;
    else {
      inhalt.textContent = (inhaltWert && inhaltWert.text) || "";
      inhalt.classList.add("pebs-mk-text");
    }
    z.querySelector(".pebs-mk-kopieren").addEventListener("click", async (ev) => {
      ev.stopPropagation();
      const k = ev.currentTarget;
      const ok = await PebsMarkieren.kopieren(inhalt.innerText.trim());
      k.textContent = ok ? "✓ Kopiert" : "✗ Nicht kopiert";
      clearTimeout(k._uhr);
      k._uhr = setTimeout(() => { k.textContent = "Kopieren"; }, 1800);
    });
    z.querySelector(".pebs-mk-zu").addEventListener("click", (ev) => {
      ev.stopPropagation();
      this.zettelZu();
    });
    if (getComputedStyle(mass).position === "static") mass.style.position = "relative";
    behaelter.appendChild(z);
    this.zettelEl = z;
    PebsMarkieren.offen.add(this);
    if (this.tippsBlatt) this.tippsBlatt.disabled = false;
    this._legen(z, mass, ereignis, el);
  }

  _legen(z, b, e, el) {
    const er = el && el.getBoundingClientRect ? el.getBoundingClientRect() : b.getBoundingClientRect();
    const x = e && e.clientX ? e.clientX : er.left + er.width / 2;
    const y = e && e.clientY ? e.clientY : er.top + er.height / 2;
    const br = b.getBoundingClientRect();
    const ox = br.left + b.clientLeft;
    const oy = br.top + b.clientTop;
    const zb = z.offsetWidth;
    const zh = z.offsetHeight;
    const bb = b.clientWidth;
    const bh = b.clientHeight;
    const links = Math.max(4, Math.min(x - ox - zb / 2, bb - zb - 4));
    let oben = y - oy + 16;
    if (oben + zh > bh - 4 && y - oy - zh - 16 >= 4) oben = y - oy - zh - 16;
    const st = getComputedStyle(b);
    const schneidet = st.overflowX !== "visible" || st.overflowY !== "visible";
    if (schneidet && (oben + zh > bh - 2 || oben < 2 || zb > bb - 8)) {
      // Karte zu klein und schneidet ab: über allem am Bildschirm festmachen
      z.style.position = "fixed";
      const fl = Math.max(4, Math.min(x - zb / 2, window.innerWidth - zb - 4));
      const fo = y + 16 + zh > window.innerHeight - 4 ? Math.max(4, y - zh - 16) : y + 16;
      z.style.left = `${fl}px`;
      z.style.top = `${fo}px`;
      const ist = z.getBoundingClientRect(); // ein Vorfahr mit transform verschiebt „fixed“ – ausgleichen
      z.style.left = `${2 * fl - ist.left}px`;
      z.style.top = `${2 * fo - ist.top}px`;
      return;
    }
    z.style.left = `${links}px`;
    z.style.top = `${oben}px`;
  }

  zettelZu(nachholen = true) {
    if (this.zettelEl) this.zettelEl.remove();
    this.zettelEl = null;
    PebsMarkieren.offen.delete(this);
    if (this.tippsBlatt) this.tippsBlatt.disabled = true;
    if (nachholen) PebsMarkieren.spaeter();
  }

  static async kopieren(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {
      /* weiter mit dem alten Weg */
    }
    const feld = document.createElement("textarea");
    feld.value = text;
    feld.setAttribute("readonly", "");
    feld.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;";
    document.body.appendChild(feld);
    feld.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (e) {
      ok = false;
    }
    feld.remove();
    return ok;
  }

  static spaeter(ms = 150) {
    clearTimeout(PebsMarkieren.uhr);
    PebsMarkieren.uhr = setTimeout(() => [...PebsMarkieren.wartende].forEach((m) => m.nachholen()), ms);
  }

  static global() {
    if (PebsMarkieren.bereit || typeof document === "undefined" || typeof document.addEventListener !== "function") return;
    PebsMarkieren.bereit = true;
    document.addEventListener("selectionchange", () => PebsMarkieren.spaeter());
    window.addEventListener("pointerdown", (e) => {
      PebsMarkieren.unten = true;
      const pfad = e.composedPath();
      [...PebsMarkieren.offen].forEach((m) => {
        if (!pfad.includes(m.zettelEl)) m.zettelZu();
      });
      // Tipp außerhalb einer wartenden Karte beendet deren Markierung – wo nichts markierbar ist, hebt der Browser
      // sie sonst nicht auf und die Karte bliebe angehalten
      if (!e.button) {
        [...PebsMarkieren.wartende].forEach((m) => {
          if (!pfad.includes(m.wurzel.host) && m.markiert()) {
            try {
              document.getSelection().removeAllRanges();
            } catch (e2) {
              /* nichts */
            }
          }
        });
      }
    }, true);
    const hoch = () => {
      PebsMarkieren.unten = false;
      PebsMarkieren.spaeter(300);
    };
    window.addEventListener("pointerup", hoch, true);
    window.addEventListener("pointercancel", hoch, true);
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") [...PebsMarkieren.offen].forEach((m) => m.zettelZu());
    }, true);
  }
}
PebsMarkieren.wartende = new Set();
PebsMarkieren.offen = new Set();
PebsMarkieren.unten = false;
PebsMarkieren.LEER = { halten: () => false, zeigen() {}, zettelZu() {}, markiert: () => false };
PebsMarkieren.STEUERUNG = "button, a[href], input, select, textarea, label, option, [role=tab], [role=link], [role=menuitem], "
  + "[role=option], [role=checkbox], [role=switch], [role=slider], [contenteditable]:not([contenteditable=false]), ha-icon-button, "
  + "ha-button, mwc-button, ha-switch, ha-checkbox, ha-radio, ha-select, ha-textfield, ha-slider, ha-formfield";
PebsMarkieren.AKTION = `${PebsMarkieren.STEUERUNG}, summary, [role=button], [data-aktion], [data-action], [data-a], [data-tab], [data-pick], [onclick]`;
PebsMarkieren.NICHT_MARKIERBAR = "button, label, select, option, [role=tab], [role=switch], [role=checkbox], [draggable=true], "
  + "ha-icon, ha-svg-icon, ha-state-icon, ha-icon-button, ha-button, mwc-button, ha-switch, ha-checkbox, ha-radio, ha-slider, ha-select";
// ------------------------------------------------------------------ Ende „Markieren und kopieren“

// ------------------------------------------------------------------ Fragezeichen und Zahnrad (gleich in allen peBs-Karten)
// Über der Karte steht rechts außen eine schmale Zeile mit zwei Zeichen: Fragezeichen = Erklärungen (grün umrandet),
// Zahnrad = Einstellungen (blau umrandet). Nur die Zeichen öffnen (nicht die Zeile, kein Pfeil nach unten); der Bereich
// geht direkt darunter auf und schiebt die Karte nach unten. Oben und unten hat er je eine Zeile in der Rahmenfarbe mit
// Pfeil nach oben, die auf ganzer Breite schließt. Die Erklärungen sind nach Abschnitten gegliedert (Balken über die
// ganze Breite): „Zu den Einstellungen“ (nur solange sie offen sind), „Zum Reiter …“ (nur der gerade offene), „Allgemein“.
// Muster: peBs FRITZ!Box-Infos 1.14.0 (Wünsche des Nutzers vom 30.12.2026); Stand des Bausteins: 30.12.2026.
//
// Einbinden (Karten, die alles neu zeichnen – shadowRoot.innerHTML = …):
//   direkt nach dem Zeichnen, vor dem Anbinden der Klicks:
//     PebsLeiste.zeichnen(this, { hilfe: () => [[titel, html], …], einst: () => html, geaendert: bool, neu: () => this._render() });
//   hilfe  – Abschnitte der Erklärungen; leere fallen weg. Fehlt hilfe, gibt es kein Fragezeichen.
//   einst  – eigene Einstellungen der Karte als HTML (wird in den blauen Bereich gesetzt). Fehlt einst, zeigt die Karte
//            das Zahnrad nur, wenn „peBs Menü-Zahlen“ Schalter für sie hat (es fragt dann pebsEinstellungenPlatz() ab).
//   einstHilfe – Erklärung zu den Einstellungen (HTML), steht bei offenen Einstellungen als erster Abschnitt.
//   geaendert – oranger Punkt am Zahnrad (nicht gespeicherte Änderungen).
//   schonen – true: Erklärungen und Einstellungen nur bei Änderung neu setzen, die Einstellungen nie, während darin
//            getippt wird (für Karten, die nur Teile neu zeichnen und ihre Klicks an der Wurzel abfangen).
//   neu    – zeichnet die Karte neu, wenn ein Bereich auf- oder zugeht. Fehlt neu (Karten, die ihr Gerüst nur einmal bauen),
//            zeichnet nur der Baustein seine Zeile und Bereiche neu.
//   In der Karte außerdem: pebsEinstellungenPlatz() { return PebsLeiste.platz(this); }
// Der Baustein hält seine Zeile und die beiden Bereiche in einem eigenen Knoten und setzt ihn nach jedem Zeichnen wieder
// an den Anfang – so überleben die Schalter von „peBs Menü-Zahlen“ das Neuzeichnen. Offen/zu merkt er sich selbst:
// PebsLeiste.offen(karte, "einst" | "hilfe") und PebsLeiste.oeffnen(karte, name, auf = true, zeichnen = true).
class PebsLeiste {
  static stand(karte) {
    return (karte._pl ||= { hilfe: false, einst: false, mz: 0, knoten: null, opt: {}, gebunden: false });
  }

  static offen(karte, name) { return !!PebsLeiste.stand(karte)[name === "hilfe" ? "hilfe" : "einst"]; }

  static oeffnen(karte, name, auf = true, zeichnen = true) {
    const p = PebsLeiste.stand(karte), n = name === "hilfe" ? "hilfe" : "einst";
    if (p[n] === !!auf) return;
    p[n] = !!auf;
    if (!zeichnen) return;
    if (typeof p.opt.neu === "function") p.opt.neu(); else PebsLeiste.zeichnen(karte, p.opt); // ohne „neu“ zeichnet nur der Baustein neu
  }

  // Für „peBs Menü-Zahlen“ (ab 2.14.0): Platz für seine Schalter, solange die Einstellungen offen sind
  static platz(karte) {
    const p = PebsLeiste.stand(karte), neu = !PebsLeiste.mzDa(p);
    p.mz = Date.now();
    if (neu && p.knoten) PebsLeiste.leiste(karte); // jetzt ist bekannt, dass es Schalter gibt: Zahnrad zeigen
    return p.einst && p.knoten ? p.knoten.querySelector("#pl-mz") : null;
  }

  static mzDa(p) { return Date.now() - p.mz < 20000; }

  static esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

  static bauen(karte) {
    const p = PebsLeiste.stand(karte);
    if (p.knoten) return p.knoten;
    const k = p.knoten = document.createElement("div");
    k.id = "pl";
    const zu = (name, icon, text) => `<div id="pl-${name}" class="pl pl-${name}" hidden><button type="button" class="pl-zu" data-pl="${name}-zu" title="${text} schließen"><ha-icon icon="${icon}"></ha-icon><span>${text}</span><i class="pl-version"></i><b>▴</b></button><div id="pl-${name}-inhalt" class="pl-inhalt"></div>${name === "einst" ? `<div id="pl-mz" class="pl-inhalt pl-mz"></div>` : ""}<button type="button" class="pl-zu unten" data-pl="${name}-zu" data-unten="1" title="${text} schließen"><b>▴</b>${text} schließen</button></div>`;
    k.innerHTML = `<style>${PebsLeiste.stil()}</style><div id="pl-leiste"></div>${zu("hilfe", "mdi:help-circle-outline", "Erklärungen")}${zu("einst", "mdi:cog-outline", "Einstellungen")}`;
    return k;
  }

  static binden(karte) {
    const p = PebsLeiste.stand(karte), w = karte.shadowRoot;
    if (p.gebunden || !w || typeof w.addEventListener !== "function") return;
    p.gebunden = true;
    w.addEventListener("click", (ev) => {
      const el = (ev.composedPath?.() || []).find((x) => x?.dataset?.pl);
      if (!el || !p.knoten?.contains(el)) return;
      ev.stopPropagation();
      const a = el.dataset.pl;
      if (a === "hilfe") PebsLeiste.oeffnen(karte, "hilfe", !p.hilfe);
      else if (a === "einst") PebsLeiste.oeffnen(karte, "einst", !p.einst);
      else if (a === "hilfe-zu" || a === "einst-zu") {
        PebsLeiste.oeffnen(karte, a.startsWith("hilfe") ? "hilfe" : "einst", false);
        // unten geschlossen: die Zeile mit den Zeichen wieder ins Bild holen (nur so weit wie nötig)
        if (el.dataset.unten) {
          const z = p.knoten.querySelector("#pl-leiste");
          if (typeof PebsPosition !== "undefined" && PebsPosition.zeigen) PebsPosition.zeigen(z);
        }
      }
    }, true);
  }

  static leiste(karte) {
    const p = PebsLeiste.stand(karte), o = p.opt, ziel = p.knoten.querySelector("#pl-leiste");
    const mitHilfe = typeof o.hilfe === "function", mitEinst = typeof o.einst === "function" || PebsLeiste.mzDa(p);
    if (!mitEinst && p.einst) p.einst = false;
    const html = !mitHilfe && !mitEinst ? "" : `<div class="pl-leiste">${mitHilfe ? `<button type="button" class="pl-knopf pl-k-hilfe${p.hilfe ? " an" : ""}" data-pl="hilfe" aria-expanded="${p.hilfe}" aria-label="Erklärungen" title="Erklärungen zu dem, was gerade offen ist"><ha-icon icon="mdi:help-circle-outline"></ha-icon></button>` : ""}${mitEinst ? `<button type="button" class="pl-knopf pl-k-einst${p.einst ? " an" : ""}" data-pl="einst" aria-expanded="${p.einst}" aria-label="Einstellungen" title="Einstellungen${o.geaendert ? " – nicht gespeicherte Änderungen" : ""}"><ha-icon icon="mdi:cog-outline"></ha-icon>${o.geaendert ? `<span class="pl-punkt">•</span>` : ""}</button>` : ""}</div>`;
    if (p.leisteHtml !== html) { ziel.innerHTML = html; p.leisteHtml = html; }
  }

  static zeichnen(karte, opt = {}) {
    const w = karte.shadowRoot;
    if (!w || typeof document === "undefined" || typeof w.insertBefore !== "function") return; // Tests ohne echtes DOM: ohne Zeile
    const p = PebsLeiste.stand(karte);
    p.opt = opt;
    const k = PebsLeiste.bauen(karte);
    PebsLeiste.binden(karte);
    if (w.firstChild !== k) w.insertBefore(k, w.firstChild);
    // Versionsnummer der Karte rechts in der Kopfzeile beider Bereiche (opt.version), statt unten in den Erklärungen
    k.querySelectorAll(".pl-version").forEach((v) => { const nr = opt.version || karte.pebsVersion; const s = nr ? `Version ${nr}` : ""; if (v.textContent !== s) v.textContent = s; });
    PebsLeiste.leiste(karte);
    const teil = (titel, html) => (html ? `<div class="pl-teil"><div class="pl-titel">${titel}</div>${html}</div>` : "");
    const hilfe = k.querySelector("#pl-hilfe"), einst = k.querySelector("#pl-einst");
    // zuerst die Einstellungen: Ihre Erklärung („Zu den Einstellungen“) kann dabei erst entstehen
    einst.hidden = !p.einst;
    const eigen = p.einst && typeof opt.einst === "function" ? opt.einst() || "" : "";
    const ziel = k.querySelector("#pl-einst-inhalt");
    // schonen: Bereich nur bei Änderung neu setzen und nie, während darin getippt wird (Karten, die nur Teile neu zeichnen)
    const aktiv = w.activeElement, tippt = opt.schonen && aktiv && ziel.contains(aktiv) && /^(INPUT|TEXTAREA|SELECT)$/.test(aktiv.tagName);
    if (!(opt.schonen && (tippt || p.einstHtml === eigen))) { ziel.innerHTML = eigen; p.einstHtml = eigen; }
    ziel.hidden = !eigen;
    const hilfeAuf = p.hilfe && typeof opt.hilfe === "function";
    hilfe.hidden = !hilfeAuf;
    const hilfeHtml = hilfeAuf
      ? (p.einst && opt.einstHilfe ? teil("Zu den Einstellungen", typeof opt.einstHilfe === "function" ? opt.einstHilfe() : opt.einstHilfe) : "")
        + (opt.hilfe() || []).filter(Boolean).map(([t, h]) => teil(t, h)).join("")
      : "";
    // schonen: Aufgeklapptes bleibt offen, solange sich der Text nicht ändert
    if (!(opt.schonen && p.hilfeHtml === hilfeHtml)) { k.querySelector("#pl-hilfe-inhalt").innerHTML = hilfeHtml; p.hilfeHtml = hilfeHtml; }
  }

  static stil() {
    const grund = "var(--card-background-color, var(--ha-card-background, #fff))";
    return `
      #pl { display: block; color: var(--primary-text-color); font-size: 14px; }
      .pl-leiste { display: flex; justify-content: flex-end; align-items: center; gap: 2px; min-height: 32px; padding: 0 8px; }
      .pl-knopf { position: relative; flex: none; display: flex; align-items: center; justify-content: center; width: 40px; height: 32px; padding: 0; border: 0; border-radius: 8px; background: none; color: var(--secondary-text-color); cursor: pointer; --mdc-icon-size: 20px; }
      .pl-knopf:hover, .pl-knopf:focus-visible { color: var(--primary-color); background: color-mix(in srgb, var(--primary-color) 10%, transparent); outline: none; }
      .pl-knopf.pl-k-einst.an { color: #1976d2; } .pl-knopf.pl-k-hilfe.an { color: var(--success-color, #43a047); }
      .pl-punkt { position: absolute; top: -2px; right: 4px; font-size: 20px; line-height: 1; color: var(--accent-color, #ff9800); }
      .pl { --pl-farbe: #1976d2; --pl-grund: color-mix(in srgb, var(--primary-text-color) 7%, ${grund}); --pl-kopf: color-mix(in srgb, var(--primary-text-color) 28%, ${grund});
        margin: 0 8px 8px; border: 2px solid var(--pl-farbe); border-radius: 12px; overflow: hidden; background: var(--pl-grund); color: var(--primary-text-color); }
      .pl[hidden], .pl-inhalt[hidden] { display: none; }
      .pl-hilfe { --pl-farbe: var(--success-color, #43a047); --pl-grund: color-mix(in srgb, var(--success-color, #43a047) 9%, ${grund}); --pl-kopf: color-mix(in srgb, var(--success-color, #43a047) 46%, ${grund}); }
      .pl-zu { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 26px; margin: 0; padding: 2px 12px; border: 0; border-radius: 0; background: var(--pl-farbe); font: inherit; font-size: 13px; font-weight: 600; color: #fff; cursor: pointer; text-align: left; --mdc-icon-size: 16px; }
      .pl-zu span { flex: 1; min-width: 0; } .pl-zu .pl-version { flex: none; font-style: normal; font-weight: 400; font-size: 12px; opacity: .9; } .pl-zu b { flex: none; font-size: 13px; padding: 0 6px; }
      .pl-zu.unten { justify-content: center; font-weight: 500; } .pl-zu.unten b { padding: 0 6px 0 0; }
      .pl-inhalt { padding: 6px 12px 8px; } .pl-mz:empty { display: none; } .pl-inhalt:not([hidden]) + .pl-mz { border-top: 1px solid var(--divider-color); }
      .pl-titel { margin: 10px -12px 4px; padding: 6px 12px; background: var(--pl-kopf); font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--primary-text-color); }
      .pl-hilfe .pl-inhalt { padding-top: 0; } .pl-hilfe .pl-teil:first-child > .pl-titel { margin-top: 0; }
      .pl-einst #pl-einst-inhalt h3, .pl-einst #pl-einst-inhalt h4 { margin: 14px -12px 8px; padding: 6px 12px; background: var(--pl-kopf); font-size: 13.5px; font-weight: 700; display: flex; align-items: center; gap: 6px; }
      .pl-einst #pl-einst-inhalt > :first-child > h4:first-child, .pl-einst #pl-einst-inhalt > h4:first-child { margin-top: -6px; }
      /* Einstellungen, die die Karte bisher als eigenen Kasten (.einst) in sich zeigte: ohne dessen Rahmen */
      #pl .pl-einst .einst { border: 0; border-radius: 0; padding: 0; margin: 0; background: none; }
      /* Einstellungen, die die Karte bisher als Fenster (.dialog) zeigte: hier ohne Kasten, Schatten und feste Breite */
      #pl .pl-einst .dialog { position: static; width: auto; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; border-radius: 0; box-shadow: none; background: none; overflow: visible; transform: none; animation: none; }
      /* … oder als Kasten in der Kopfzeile (.panel.settings mit eigener Überschrift .p-title) */
      #pl .pl-einst .panel { max-width: none; margin: 0; padding: 0; border: 0; border-radius: 0; box-shadow: none; background: none; }
      #pl .pl-einst .panel > .p-title:first-child { display: none; }
      /* Erklärungen als Zeilen – gleich, wie die Karte ihre zugeklappten Erklärungen baut (details.pebs-hilfe, .hilfe, .erkl …) */
      #pl .pl-hilfe details { margin: 0; padding: 0; border: 0; border-radius: 0; background: none; box-shadow: none; }
      #pl .pl-hilfe details + details { border-top: 1px solid color-mix(in srgb, var(--pl-farbe) 18%, transparent); }
      #pl .pl-hilfe details > summary { display: flex; align-items: center; gap: 6px; margin: 0; padding: 8px 0; font-size: 14px; font-weight: 400; color: var(--primary-text-color); cursor: pointer; list-style: none; }
      #pl .pl-hilfe details > summary::-webkit-details-marker { display: none; }
      #pl .pl-hilfe details > summary ha-icon { --mdc-icon-size: 18px; flex: none; color: var(--secondary-text-color); transform: none; }
      #pl .pl-hilfe details > summary .pebs-hilfe-pfeil, #pl .pl-hilfe details > summary .pfeil, #pl .pl-hilfe details > summary ha-icon[icon^="mdi:chevron"] { display: none; }
      #pl .pl-hilfe details > :not(summary) { font-size: 13.5px; line-height: 1.45; color: var(--primary-text-color); }
      #pl .pl-hilfe details ul { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 5px; }
      #pl .pl-hilfe details p { margin: 6px 0 0; }
      /* Aufklappbare Zeilen hinterlegt: zugeklappt grau, aufgeklappt oben und unten in der Farbe des Bereichs (hellgrün bzw. hellblau) */
      .pl { --pl-zeile: color-mix(in srgb, var(--primary-text-color) 9%, var(--pl-grund)); --pl-zeile-offen: color-mix(in srgb, var(--pl-farbe) 26%, var(--pl-grund)); }
      #pl .pl details > summary { background-color: var(--pl-zeile); }
      #pl .pl details[open] > summary, #pl .pl details[open]::after { background-color: var(--pl-zeile-offen); }
      #pl .pl details[open]::after { border-top: 0; color: var(--primary-text-color); }
      #pl .pl-hilfe details > summary { margin: 0 -12px; padding: 4px 42px 4px 12px; min-height: 0; }
      #pl .pl-hilfe details > summary::after { right: 12px; }
      #pl .pl-hilfe details[open]::after { margin: 10px -12px 0; padding: 2px 42px 2px 12px; background-position: right 12px center; }
      #pl .pl-einst details[open]::after { padding-top: 2px; padding-bottom: 2px; }
      /* Keine feinen Trennlinien zwischen den Abschnitten der Einstellungen: Die Überschriften-Balken trennen schon */
      #pl .pl-einst #pl-einst-inhalt section { border-top: 0; border-bottom: 0; margin: 0; padding: 0; }
      /* Kein Leerraum vor den Überschriften-Balken: oben direkt unter der Kopfzeile, dazwischen nur 6 px Luft zum Inhalt davor */
      #pl .pl-einst .pl-inhalt { padding-top: 0; }
      #pl .pl-einst #pl-einst-inhalt h3, #pl .pl-einst #pl-einst-inhalt h4 { margin-top: 6px; }
      #pl .pl-einst #pl-einst-inhalt > :first-child > h3:first-child, #pl .pl-einst #pl-einst-inhalt > :first-child > h4:first-child, #pl .pl-einst #pl-einst-inhalt > h3:first-child, #pl .pl-einst #pl-einst-inhalt > h4:first-child { margin-top: 0; }
      #pl .pl-einst #pl-einst-inhalt section > :last-child { margin-bottom: 0; }
      #pl .pl-einst #pl-einst-inhalt hr { display: none; }
      #pl .pl-hilfe details > :not(summary) { margin-top: 8px; }
      @media print { #pl { display: none; } }
    `;
  }
}
// ------------------------------------------------------------------ Ende „Fragezeichen und Zahnrad“

class PebsNewsKarte extends HTMLElement {
  // Rückmeldung beim Speichern (Knopf blinkt, dann ✓ oder ✗)
  get _sp() {
    if (!this.__sp) this.__sp = new PebsSpeichern(this.shadowRoot);
    return this.__sp;
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    PebsPosition.anbinden(this.shadowRoot);
    this._mk = new PebsMarkieren(this.shadowRoot);
    PebsLeeren.anbinden(this.shadowRoot);
    PebsZoom.anbinden(this.shadowRoot, { wahl: ".pebs-zb", min: 1 }); // Foto mit zwei Fingern größer ziehen
    PebsAktualisieren.anbinden(this.shadowRoot);
    PebsKlappen.anbinden(this.shadowRoot);
    this._d = null;
    this._fehler = "";
    this._tab = "liste"; // ab 1.11.0 immer „liste“: Die Einstellungen stehen hinter dem Zahnrad über der Karte (siehe get/set _tab)
    this._bereich = "alle"; // alle, umkreis oder Kennung eines Themas
    this._kat = ""; // leer: alle Kategorien
    this._filter = "alle";
    try { const f = localStorage.getItem(`${DOMAIN}_filter`); if (f in FILTER) this._filter = f; } catch (_e) { /* ohne Speicher: Alle */ }
    this._sort = "neueste";
    this._gruppe = "tag";
    try {
      const s = localStorage.getItem(`${DOMAIN}_sort`), g = localStorage.getItem(`${DOMAIN}_gruppe`);
      if (s in SORTIERUNG) this._sort = s;
      if (g in GRUPPEN) this._gruppe = g;
    } catch (_e) { /* ohne Speicher: neueste zuerst, nach Tag */ }
    this._beimScrollen = true; // oben hinausgescrollte Artikel als gelesen markieren
    try { this._beimScrollen = localStorage.getItem(`${DOMAIN}_scrollen`) !== "aus"; } catch (_e) { /* ohne Speicher: an */ }
    this._imBild = new Map(); // Artikel im Bild: seit wann
    this._wartet = new Set(); // beim Scrollen gelesen, noch nicht gespeichert
    this._bleibtNeu = new Set(); // zurückgeholt oder „Wieder neu“: Scrollen markiert sie nicht noch einmal
    this._ganzeGruppe = new Set(); // Kategorien, die ganz ausgeklappt sind
    this._suche = "";
    this._anzahl = 30;
    this._auf = ""; // aufgeklappter Artikel
    this._texte = new Map(); // geholte Artikeltexte
    this._bleibt = new Set(); // eben gelesen: bleibt unter „Neu“ stehen, bis man die Ansicht wechselt
    this._frage = false;
    this._thema = ""; // Eintrag der Wortliste, der gerade geändert wird
    this._aus = {}; // je Formular: Schalter Finden/Ausschließen, solange nicht gespeichert
    this._treffer = null; // Ergebnis der Ortssuche
    this._offen = new Set();
    this._teile = {};
    this._gebaut = false;
    const w = this.shadowRoot;
    w.addEventListener("toggle", (e) => {
      const n = e.target?.dataset?.offen;
      if (n) { if (e.target.open) this._offen.add(n); else this._offen.delete(n); }
    }, true);
    w.addEventListener("error", (e) => { if (e.target?.localName === "img") e.target.classList.add("weg"); }, true); // Bild nicht ladbar
    w.addEventListener("click", (e) => this._klick(e));
    w.addEventListener("change", (e) => { if (e.target?.dataset?.sofort) this._sofort(e.target);
      if (e.target?.dataset?.scrollen) {
        this._beimScrollen = e.target.checked;
        try { localStorage.setItem(`${DOMAIN}_scrollen`, this._beimScrollen ? "an" : "aus"); } catch (_e) { /* ohne Speicher */ }
        e.target.blur();
        this._imBild.clear();
        this._render();
        this._beobachten();
      }
      const wahl = e.target?.dataset?.ansicht;
      if (wahl) {
        const wert = e.target.value;
        try { localStorage.setItem(`${DOMAIN}_${wahl}`, wert); } catch (_e) { /* ohne Speicher */ }
        e.target.blur();
        this._wechseln({ [`_${wahl}`]: wert });
      }
    });
    w.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target?.localName === "input") e.target.closest("[data-form]")?.querySelector("button[data-haupt]")?.click();
    });
    w.addEventListener("input", (e) => {
      if (e.target?.id === "suche") { this._suche = e.target.value; this._anzahl = 30; this._imBild.clear(); this._render(); }
    });
  }

  static getStubConfig() { return {}; }

  setConfig(config) { this._config = config || {}; this._start = false; }

  getCardSize() { return 12; }

  getGridOptions() { return { columns: "full", min_columns: 6 }; }

  set hass(hass) {
    const erst = !this._hass;
    this._hass = hass;
    if (erst) { this._laden(); this._abonnieren(); }
  }

  connectedCallback() {
    if (this._hass && !this._abo) { this._laden(); this._abonnieren(); }
    this._minute = setInterval(() => this._ruhigZeichnen(), 60000); // „vor 3 Min.“ läuft weiter
    // Wird die App weggelegt, gleich speichern, was beim Scrollen gelesen wurde
    this._weg = this._weg || (() => { if (document.visibilityState === "hidden") this._abschicken(); });
    document.addEventListener("visibilitychange", this._weg);
    this._beobachten();
  }

  disconnectedCallback() {
    clearInterval(this._minute);
    clearTimeout(this._ruheUhr);
    document.removeEventListener("visibilitychange", this._weg);
    this._waechter?.disconnect();
    this._imBild.clear();
    this._abschicken();
    if (this._abo) { Promise.resolve(this._abo).then((ab) => ab && ab()).catch(() => {}); this._abo = null; }
  }

  async _laden() {
    try {
      const vorher = new Set((this._d?.artikel || []).filter((a) => a.gelesen).map((a) => a.id));
      const d = await this._hass.callWS({ type: `${DOMAIN}/daten` });
      for (const a of d.artikel) {
        if (this._wartet.has(a.id)) a.gelesen = true; // noch nicht gespeichert
        else if (!a.gelesen && vorher.has(a.id)) this._bleibtNeu.add(a.id);
        else if (a.gelesen) this._bleibtNeu.delete(a.id);
      }
      this._d = d;
      this._fehler = "";
    } catch (e) {
      this._fehler = e?.message || String(e);
    }
    if (this._d && !this._start) {
      this._start = true;
      const b = this._config?.bereich;
      if (b) this._bereich = b === "umkreis" ? b : this._d.themen.find((t) => t.name === b || t.id === b)?.id || "alle";
    }
    if (this._d && !["alle", "umkreis"].includes(this._bereich) && !this._suchthemen().some((t) => t.id === this._bereich)) this._bereich = "alle";
    this._ruhigZeichnen();
  }

  _abonnieren() {
    if (!this._hass?.connection || this._abo) return;
    this._abo = this._hass.connection.subscribeMessage(() => {
      clearTimeout(this._neuUhr);
      this._neuUhr = setTimeout(() => this._laden(), 300);
    }, { type: `${DOMAIN}/abonnieren` }).catch(() => { this._abo = null; });
  }

  async _dienst(name, daten = {}) {
    const r = await this._hass.callWS({ type: "call_service", domain: DOMAIN, service: name, service_data: daten, return_response: true });
    await this._laden();
    return r?.response || {};
  }

  // ------------------------------------------------------------ Auswahl

  _suchthemen() { return (this._d?.themen || []).filter((t) => t.allgemein && !t.ausschliessen); }

  _imBereich(a, b = this._bereich) { return b === "alle" || (b === "umkreis" ? a.orte.length > 0 : a.themen.includes(b)); }

  _imFilter(a) { return this._filter === "alle" || (this._filter === "gemerkt" ? a.gemerkt : this._filter === "gelesen" ? a.gelesen : !a.gelesen || this._bleibt.has(a.id)); }

  /* Eben Gelesenes bleibt beim Sortieren stehen, wo es war */
  _alsNeu(a) { return !a.gelesen || this._bleibt.has(a.id); }

  _sortiert(liste) {
    const zeit = (a) => new Date(a.datum).getTime();
    return [...liste].sort((a, b) => (this._sort === "neu" ? this._alsNeu(b) - this._alsNeu(a) : 0) || (this._sort === "aelteste" ? zeit(a) - zeit(b) : zeit(b) - zeit(a)));
  }

  _liste(ohneKat) {
    const worte = norm(this._suche).split(/\s+/).filter(Boolean);
    return this._d.artikel.filter((a) => {
      if (!this._imBereich(a) || !this._imFilter(a) || (!ohneKat && this._kat && a.kategorie !== this._kat)) return false;
      if (!worte.length) return true;
      const t = norm(`${a.titel} ${a.teaser} ${a.quelle} ${a.orte.join(" ")}`);
      return worte.every((x) => t.includes(x));
    });
  }

  _wechseln(neu) {
    Object.assign(this, { _anzahl: 30, _auf: "", _frage: false }, neu);
    this._bleibt.clear();
    this._imBild.clear();
    this._ganzeGruppe.clear();
    this._render();
  }

  // ------------------------------------------------------------ Beim Scrollen gelesen

  /* Neue Artikel beobachten: Wer lange genug im Bild war und oben hinausscrollt, ist gelesen – auch zugeklappt */
  _beobachten() {
    this._waechter?.disconnect();
    if (!this._beimScrollen || this._tab !== "liste" || !this.isConnected || typeof IntersectionObserver === "undefined") return;
    const kopf = Math.round(PebsPosition.kopf(this));
    if (!this._waechter || this._kopfHoehe !== kopf) {
      this._kopfHoehe = kopf;
      this._waechter = new IntersectionObserver((liste) => this._bewegt(liste), { rootMargin: `-${kopf}px 0px 0px 0px` });
    }
    for (const el of this.shadowRoot.querySelectorAll(".artikel.neu")) this._waechter.observe(el);
  }

  _bewegt(liste) {
    const p = PebsPosition.anbinden(this.shadowRoot), jetzt = Date.now();
    const vonSelbst = !!p && (!!p.halt || jetzt < p.frei); // die Karte hat gerollt, nicht der Nutzer
    let neu = false;
    for (const e of liste) {
      const el = e.target, id = el.dataset.id, r = e.boundingClientRect;
      if (!el.isConnected || !r.height) continue; // ersetzt oder ausgeblendet
      if (e.isIntersecting) { if (!this._imBild.has(id)) this._imBild.set(id, jetzt); continue; }
      const seit = this._imBild.get(id);
      this._imBild.delete(id);
      if (r.bottom > this._kopfHoehe + 1 || seit === undefined || jetzt - seit < GESEHEN_MS || vonSelbst || this._bleibtNeu.has(id)) continue;
      const a = this._d?.artikel.find((x) => x.id === id);
      if (!a || a.gelesen) continue;
      a.gelesen = true;
      this._bleibt.add(id);
      this._wartet.add(id);
      neu = true;
    }
    if (!neu) return;
    this._ruhigZeichnen();
    if (!this._sammelUhr) this._sammelUhr = setTimeout(() => this._abschicken(), SAMMELN_MS);
  }

  async _abschicken() {
    clearTimeout(this._sammelUhr);
    this._sammelUhr = 0;
    if (this._sendet) await this._sendet;
    const ids = [...this._wartet];
    if (!ids.length || !this._hass) return;
    this._sendet = this._hass.callWS({ type: "call_service", domain: DOMAIN, service: "alle_gelesen", service_data: { artikel: ids, sammeln: true }, return_response: true })
      .then(() => { for (const id of ids) this._wartet.delete(id); })
      .catch(() => { if (this.isConnected && !this._sammelUhr) this._sammelUhr = setTimeout(() => this._abschicken(), 15000); }) // z. B. Verbindung weg: später noch einmal
      .finally(() => { this._sendet = null; });
    await this._sendet;
  }

  /* Nicht zeichnen, während die Seite rollt – sonst ruckelt es */
  _ruhigZeichnen() {
    clearTimeout(this._ruheUhr);
    const p = PebsPosition.anbinden(this.shadowRoot);
    if (this._gebaut && p && Date.now() - p.gerollt < 250) this._ruheUhr = setTimeout(() => this._ruhigZeichnen(), 150);
    else this._render();
  }

  // ------------------------------------------------------------ Zeichnen

  // ab 1.11.0: Die Einstellungen sind keine eigene Ansicht mehr, sondern der blaue Bereich hinter dem Zahnrad über der
  // Karte (Baustein PebsLeiste). this._tab bleibt für älteren Code: Lesen ergibt immer „liste“, „einstellungen“ setzen
  // öffnet den Bereich.
  get _tab() { return "liste"; }
  set _tab(wert) { if (wert === "einstellungen") PebsLeiste.oeffnen(this, "einst", true, false); }
  pebsEinstellungenPlatz() { return PebsLeiste.platz(this); }
  get pebsVersion() { return VERSION; } // steht rechts in der Kopfzeile des grünen und des blauen Bereichs

  _render() {
    if (!this._hass) return;
    if (this._mk.halten(() => this._render())) return;
    const w = this.shadowRoot;
    if (!this._gebaut) {
      w.innerHTML = `<style>${this._css()}</style><ha-card><div id="kopf"></div><div id="stand"></div><div id="wahl"></div><div id="such"></div><div id="kats"></div><div id="leiste"></div><div id="inhalt"></div><div id="erkl"></div></ha-card>`;
      this._gebaut = true;
      this._teile = {};
    }
    const d = this._d, liste = !!d && this._tab === "liste";
    this._setzen("kopf", this._kopf());
    this._setzen("stand", d ? this._stand() : "");
    this._setzen("wahl", liste ? this._wahl() : "");
    this._setzen("such", liste && d.artikel.length ? `<input id="suche" type="search" placeholder="In den Artikeln suchen" aria-label="In den Artikeln suchen">` : "");
    this._setzen("kats", liste ? this._kats() : "");
    this._setzen("leiste", liste ? this._leiste() : "");
    this._setzen("inhalt", !d ? (this._fehler ? this._hinweis("fehler", "mdi:alert-circle-outline", `<b>${HERKUNFT} antwortet nicht.</b><br>${esc(this._fehler)}`) : `<p class="leise">Wird geladen …</p>`)
      : this._artikelListe());
    // ab 1.11.0: Erklärungen hinter dem Fragezeichen, Einstellungen hinter dem Zahnrad über der Karte
    PebsLeiste.zeichnen(this, d ? {
      hilfe: () => [["Zur Liste", this._erklaerungen("liste")], ["Allgemein", this._erklaerungen("allgemein")]],
      einst: () => this._einstellungen(),
      einstHilfe: () => this._erklaerungen("einst"),
      schonen: true,
      neu: () => this._render(),
    } : {});
  }

  /* Bereich nur neu setzen, wenn sich sein HTML geändert hat und niemand gerade darin tippt */
  _setzen(id, html) {
    const el = this.shadowRoot.getElementById(id);
    if (!el || this._teile[id] === html) return;
    const aktiv = this.shadowRoot.activeElement;
    if (aktiv && el.contains(aktiv) && /^(INPUT|TEXTAREA|SELECT)$/.test(aktiv.tagName) && html) return;
    // Angefangene Eingaben überstehen das Neuzeichnen
    const alt = new Map([...el.querySelectorAll("[data-start]")].map((f) => [f.dataset.feld, f]));
    if (id !== "inhalt" || !this._nurGeaendertes(el, html)) el.innerHTML = html;
    if (id === "inhalt") this._beobachten();
    for (const f of el.querySelectorAll("[data-start]")) {
      const v = alt.get(f.dataset.feld);
      if (!v) continue;
      if (f.type === "checkbox") { if (String(v.checked) !== v.dataset.start) f.checked = v.checked; }
      else if (v.value !== v.dataset.start) f.value = v.value;
    }
    this._teile[id] = html;
  }

  /* Artikelliste: Stehen dieselben Zeilen da, nur die geänderten tauschen – Bilder flackern nicht, die Ansicht steht */
  _nurGeaendertes(el, html) {
    const t = document.createElement("template");
    t.innerHTML = html;
    const neu = [...t.content.children], alt = this._zeilen;
    const name = (n) => n.dataset.id || n.dataset.kopf || n.dataset.fuss || n.className;
    this._zeilen = neu.map((n) => ({ name: name(n), html: n.outerHTML }));
    if (!alt || !this._teile.inhalt || el.children.length !== neu.length || alt.length !== neu.length || this._zeilen.some((z, i) => z.name !== alt[i].name)) return false;
    const da = [...el.children];
    neu.forEach((n, i) => { if (this._zeilen[i].html !== alt[i].html) da[i].replaceWith(n); });
    return true;
  }

  _hinweis(art, icon, html) { return `<div class="hinweis ${art}"><ha-icon icon="${icon}"></ha-icon><div>${html}</div></div>`; }

  _kopf() {
    const d = this._d, liste = this._tab === "liste", neu = d ? d.artikel.filter((a) => !a.gelesen).length : 0;
    return `<div class="kopf"><div class="titel"><ha-icon icon="mdi:newspaper-variant-multiple-outline"></ha-icon><span>${esc(this._config?.titel || HERKUNFT)}</span>${liste && neu ? `<span class="gesamt">${zahl(neu)} neu</span>` : ""}</div><div class="knoepfe">
      ${liste && d ? `<button type="button" class="knopf flach klein" data-pebs-ak${d.laeuft ? `="laeuft"` : ""} data-aktion="aktualisieren" title="Jetzt nach neuen Artikeln suchen"><ha-icon icon="mdi:refresh"></ha-icon><span>Aktualisieren</span></button>` : ""}</div></div>`;
  }

  _stand() {
    const d = this._d, l = d.laeuft;
    const p = l && l.von ? Math.round((l.fertig / l.von) * 100) : 0;
    return `<p class="leise stand">${l ? (l.schritt === "suche" ? "Sucht nach neuen Artikeln …" : `Liest Artikel: ${zahl(l.fertig)} von ${zahl(l.von)}`) : pebsStand(d.am)}</p>
      ${l?.von ? `<div class="fortschritt" role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100"><span style="width:${p}%"></span></div>` : ""}
      ${d.fehler && !l ? this._hinweis("fehler", "mdi:alert-circle-outline", esc(d.fehler)) : ""}
      ${d.lokal.an && d.lokal.fehler ? this._hinweis("fehler", "mdi:map-marker-alert-outline", `<b>Umkreis:</b> ${esc(d.lokal.fehler)}`) : ""}`;
  }

  _wahl() {
    const d = this._d;
    const knopf = (id, icon, text) => {
      const n = d.artikel.filter((a) => !a.gelesen && this._imBereich(a, id)).length;
      return `<button type="button" class="chip gross${this._bereich === id ? " an" : ""}" data-aktion="bereich" data-bereich="${esc(id)}" aria-pressed="${this._bereich === id}">${icon ? `<ha-icon icon="${icon}"></ha-icon>` : ""}<span>${esc(text)}</span>${n ? `<i title="${n} neue">${zahl(n)}</i>` : ""}</button>`;
    };
    return `<div class="chips" role="group" aria-label="Bereich">${knopf("alle", "", "Alle")}${d.lokal.an ? knopf("umkreis", "mdi:map-marker-radius", `Lokalnews ${zahl(d.lokal.radius, 1)} km`) : ""}${this._suchthemen().map((t) => knopf(t.id, "", t.name)).join("")}
      <button type="button" class="chip gross plus" data-aktion="neues-thema"><ha-icon icon="mdi:plus"></ha-icon><span>Wort</span></button></div>`;
  }

  _kats() {
    const d = this._d, je = {}, neue = {};
    for (const a of this._liste(true)) { je[a.kategorie] = (je[a.kategorie] || 0) + 1; if (!a.gelesen) neue[a.kategorie] = (neue[a.kategorie] || 0) + 1; }
    const da = Object.keys(d.kategorien).filter((k) => je[k] || k === this._kat);
    if (da.length < 2 && !this._kat) return "";
    return `<div class="chips" role="group" aria-label="Kategorie">${this._kat ? `<button type="button" class="chip" data-aktion="kat" data-kat=""><ha-icon icon="mdi:close"></ha-icon><span>Alle Kategorien</span></button>` : ""}${da.map((k) => `<button type="button" class="chip${this._kat === k ? " an" : ""}" data-aktion="kat" data-kat="${k}" aria-pressed="${this._kat === k}"><ha-icon icon="${KATEGORIE[k][0]}" style="color:${this._kat === k ? "inherit" : `var(--k-${k})`}"></ha-icon><span>${esc(d.kategorien[k])}</span>${neue[k] ? `<i title="${neue[k]} neue">${zahl(neue[k])}</i>` : ""}</button>`).join("")}</div>`;
  }

  _leiste() {
    const d = this._d;
    if (!d.artikel.length) return "";
    const wahl = (name, texte, wert, titel) => `<select data-ansicht="${name}" aria-label="${titel}" title="${titel}">${Object.entries(texte).map(([id, t]) => `<option value="${id}"${id === wert ? " selected" : ""}>${t}</option>`).join("")}</select>`;
    return `<div class="leiste">${wahl("sort", SORTIERUNG, this._sort, "Sortieren")}${wahl("gruppe", GRUPPEN, this._gruppe, "Gruppieren")}</div><div class="leiste"><div class="umschalter" role="group" aria-label="Anzeigen">${Object.entries(FILTER).map(([id, t]) => `<button type="button" class="${this._filter === id ? "an" : ""}" data-aktion="filter" data-filter="${id}" aria-pressed="${this._filter === id}">${t}</button>`).join("")}</div>
      ${d.rueckgaengig ? `<button type="button" class="knopf flach klein" data-aktion="rueck"><ha-icon icon="mdi:undo"></ha-icon><span>Rückgängig (${zahl(d.rueckgaengig)})</span></button>` : ""}
      ${this._alleKnopf()}</div>
      <label class="haken scrollen"><input type="checkbox" data-scrollen="1"${this._beimScrollen ? " checked" : ""}> Beim Scrollen als gelesen markieren</label>`;
  }

  /* Die letzten Artikel können oben nicht hinausscrollen – dafür dieser Knopf ganz unten */
  _restKnopf(gezeigt) {
    const n = this._beimScrollen ? gezeigt.filter((a) => !a.gelesen).length : 0;
    return n ? `<div class="gruppe-fuss rest"><button type="button" class="knopf klein" data-aktion="rest"><ha-icon icon="mdi:check-all"></ha-icon><span>Rest als gelesen markieren (${zahl(n)})</span></button></div>` : "";
  }

  /* „Alle gelesen“ für die ganze Auswahl, mit Rückfrage – oben und, wenn es keine Gruppen gibt, auch unter der Liste */
  _alleKnopf() {
    const neu = this._liste().filter((a) => !a.gelesen).length, wo = this._kat ? this._d.kategorien[this._kat] : "";
    if (!neu) return "";
    return this._frage ? `<span class="frage">${zahl(neu)} als gelesen markieren? <button type="button" class="knopf klein" data-aktion="alle-ja">Ja</button><button type="button" class="knopf flach klein" data-aktion="alle-nein">Nein</button></span>`
      : `<button type="button" class="knopf flach klein" data-aktion="alle"><ha-icon icon="mdi:check-all"></ha-icon><span>${wo ? `${esc(wo)}: alle` : "Alle"} gelesen</span></button>`;
  }

  _artikelListe() {
    const d = this._d, alle = this._sortiert(this._liste());
    if (!d.lokal.an && !this._suchthemen().length) return this._hinweis("", "mdi:information-outline", `<b>Noch nichts zu suchen.</b><br>Lege über „+ Wort“ ein Suchwort an oder schalte hinter dem Zahnrad den Umkreis ein.`);
    if (!alle.length) {
      const gefiltert = this._suche || this._kat;
      return this._hinweis("", d.laeuft ? "mdi:magnify" : "mdi:check-circle-outline", d.laeuft && !d.artikel.length ? "Die erste Suche läuft. Das dauert ein paar Minuten, Artikel erscheinen nach und nach."
        : gefiltert ? "Dazu gibt es keinen Artikel." : this._filter === "neu" ? "Alles gelesen." : this._filter === "gelesen" ? "Hier ist noch nichts gelesen." : this._filter === "gemerkt" ? "Noch nichts gemerkt." : "Zurzeit gibt es hier keine Artikel.");
    }
    // Überschrift mit der Zahl der neuen Artikel; „Alle gelesen“ gilt nur für diese Gruppe
    const kopf = (schluessel, text, liste, farbe, icon = "") => {
      const neu = liste.filter((a) => !a.gelesen).length;
      return `<div class="gruppe" data-kopf="${esc(schluessel)}" style="--g:${farbe}"><h2>${icon}${esc(text)}${neu ? `<span class="gesamt">${zahl(neu)} neu</span>` : ""}</h2>${neu ? `<button type="button" class="knopf flach klein" data-aktion="gruppe-gelesen" data-gruppe="${esc(schluessel)}" title="${esc(text)}: alle als gelesen markieren"><ha-icon icon="mdi:check-all"></ha-icon><span>Alle gelesen</span></button>` : ""}</div>`;
    };
    // Derselbe Knopf noch einmal unter der Gruppe, damit man nach dem Lesen nicht hochscrollen muss.
    // data-kopf/data-fuss: eindeutige Merkmale für PebsPosition, sonst springt die Ansicht beim Verschwinden zur nächsten Gruppe
    // Kopf, Artikel und Fuß bilden zusammen einen farbigen Kasten. Sie liegen bewusst nebeneinander statt in einem Element: PebsPosition sucht den Nachbarn.
    const fuss = (schluessel, text, liste, farbe, gezeigt = liste.length) => {
      const neu = liste.filter((a) => !a.gelesen).length, n = liste.length;
      return `<div class="fuss" data-fuss="${esc(schluessel)}" style="--g:${farbe}"><span>${gezeigt < n ? `<b>${esc(text)}</b> · ${zahl(gezeigt)} von ${zahl(n)} Artikeln` : `Ende <b>${esc(text)}</b> · ${zahl(n)} Artikel`}</span>${neu ? `<button type="button" class="knopf flach klein" data-aktion="gruppe-gelesen" data-gruppe="${esc(schluessel)}" title="${esc(text)}: alle als gelesen markieren"><ha-icon icon="mdi:check-all"></ha-icon><span>Alle gelesen (${zahl(neu)})</span></button>` : ""}</div>`;
    };
    if (this._gruppe === "kategorie" && !this._kat) {
      const gezeigt = [];
      return Object.keys(d.kategorien).map((k) => {
        const liste = alle.filter((a) => a.kategorie === k), ganz = this._ganzeGruppe.has(k) || liste.length <= JE_GRUPPE + 1;
        if (!liste.length) return "";
        const farbe = KATEGORIE[k][1], sichtbar = ganz ? liste : liste.slice(0, JE_GRUPPE);
        gezeigt.push(...sichtbar);
        return kopf(`k:${k}`, d.kategorien[k], liste, farbe, `<ha-icon icon="${KATEGORIE[k][0]}"></ha-icon>`) + sichtbar.map((a) => this._zeile(a, farbe)).join("")
          + (ganz ? "" : `<div class="mitte ing" style="--g:${farbe}"><button type="button" class="knopf flach klein" data-aktion="gruppe-ganz" data-gruppe="${k}">Alle ${zahl(liste.length)} zeigen</button></div>`) + fuss(`k:${k}`, d.kategorien[k], liste, farbe, sichtbar.length);
      }).join("") + this._restKnopf(gezeigt);
    }
    const inGruppe = (a) => this._gruppenName(a);
    const sichtbar = alle.slice(0, this._anzahl);
    const ende = (t) => (t ? fuss(`t:${t}`, t, alle.filter((x) => inGruppe(x) === t), farbe, sichtbar.filter((x) => inGruppe(x) === t).length) : "");
    let letzter = "", farbe = "";
    const zeilen = sichtbar.map((a) => {
      const t = inGruppe(a);
      let h = "";
      if (t && t !== letzter) {
        h = ende(letzter);
        farbe = this._gruppenFarbe(a);
        h += kopf(`t:${t}`, t, alle.filter((x) => inGruppe(x) === t), farbe);
      }
      letzter = t;
      return h + this._zeile(a, farbe);
    }).join("");
    const mehr = alle.length - this._anzahl;
    return zeilen + (mehr > 0 ? `<div class="mitte${letzter ? " ing" : ""}"${letzter ? ` style="--g:${farbe}"` : ""}><button type="button" class="knopf flach klein" data-aktion="mehr">${Math.min(mehr, 30)} weitere zeigen (noch ${zahl(mehr)})</button></div>` : "")
      + (letzter ? ende(letzter) : (mehr > 0 || !this._beimScrollen) && this._alleKnopf() && `<div class="gruppe-fuss">${this._alleKnopf()}</div>` || "") + (mehr > 0 ? "" : this._restKnopf(sichtbar));
  }

  /* Bei „Neue Artikel oben“ wären Tage doppelt – dann heißen die Gruppen Neu und Gelesen */
  _gruppenName(a) { return this._gruppe !== "tag" ? "" : this._sort === "neu" ? (this._alsNeu(a) ? "Neu" : "Gelesen") : tag(a.datum); }

  _gruppenFarbe(a) { return this._sort === "neu" ? (this._alsNeu(a) ? "#0b6fa4" : "#5f6b76") : TAGESFARBE[new Date(a.datum).getDay()] || "#5f6b76"; }

  _marke(a) { const [icon] = KATEGORIE[a.kategorie]; return `<span class="marke" style="--k:var(--k-${a.kategorie})"><ha-icon icon="${icon}"></ha-icon>${esc(this._d.kategorien[a.kategorie])}</span>`; }

  _zeile(a, farbe = "") {
    const auf = this._auf === a.id, neu = !a.gelesen;
    const themen = this._d.themen.filter((t) => a.themen.includes(t.id)).map((t) => t.name);
    const wo = [a.orte.length ? `${a.orte[0]}${a.km === null ? "" : ` (${zahl(a.km, a.km < 10 ? 1 : 0)} km)`}` : "", ...themen].filter(Boolean);
    return `<article class="artikel${neu ? " neu" : ""}${auf ? " auf" : ""}${farbe ? " ing" : ""}" data-id="${esc(a.id)}"${farbe ? ` style="--g:${farbe}"` : ""}><button type="button" class="zeile" data-aktion="auf" data-artikel="${esc(a.id)}"${PebsKlappen.kopf(auf)} aria-expanded="${auf}">
      ${web(a.bild) && !auf ? `<span class="bild"><img src="${esc(a.bild)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>` : ""}
      <span class="z-text"><span class="oben">${neu ? `<span class="neu-marke">NEU</span>` : ""}${this._marke(a)}${a.gemerkt ? `<ha-icon class="stern" icon="mdi:bookmark" title="Gemerkt"></ha-icon>` : ""}</span>
      <b>${esc(a.titel)}</b>${wo.length ? `<small class="wo"><ha-icon icon="${a.orte.length ? "mdi:map-marker" : "mdi:tag-outline"}"></ha-icon>${esc(wo.join(" · "))}</small>` : ""}</span></button><p class="quelle"><a href="${esc(web(a.url))}" target="_blank" rel="noopener noreferrer" title="Artikel auf der Webseite öffnen">${esc(a.quelle)}<ha-icon icon="mdi:open-in-new"></ha-icon></a> · ${new Date(a.datum).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" })}, ${uhr(a.datum)} Uhr · ${alter(a.datum)}${a.auch.length ? ` · auch bei ${a.auch.length} anderen` : ""}</p>${auf ? this._ganz(a) : ""}</article>`;
  }

  _ganz(a) {
    const t = this._texte.get(a.id);
    let text = `<p class="leise">Wird geladen …</p>`;
    if (t?.fehler) text = this._hinweis("fehler", "mdi:alert-circle-outline", esc(t.fehler));
    else if (t) {
      let html = "", liste = false;
      for (const [art, s] of t.text) {
        if ((art === "li") !== liste) { html += liste ? "</ul>" : "<ul>"; liste = !liste; }
        html += { h: `<h3>${esc(s)}</h3>`, li: `<li>${esc(s)}</li>`, z: `<blockquote>${esc(s)}</blockquote>` }[art] || `<p>${esc(s)}</p>`;
      }
      text = html + (liste ? "</ul>" : "");
    }
    const id = esc(a.id);
    return `<div class="ganz">${web(a.bild) ? `<div class="pebs-zb"><img class="titelbild" src="${esc(a.bild)}" alt="" referrerpolicy="no-referrer"${pebsAnsehen({ bild: a.bild, titel: a.titel, link: web(a.url), linkText: "Quelle" })}></div>` : ""}
      ${a.orte.length > 1 ? `<p class="leise">Orte: ${esc(a.orte.join(", "))}</p>` : ""}
      ${a.ganz ? "" : this._hinweis("", "mdi:text-short", "Hier ist nur ein Auszug lesbar, der ganze Text steht auf der Webseite.")}<div class="text">${text}</div>
      <div class="knoepfe"><a class="knopf klein" href="${esc(web(a.url))}" target="_blank" rel="noopener noreferrer"><ha-icon icon="mdi:open-in-new"></ha-icon><span>Quelle öffnen</span></a>
      <button type="button" class="knopf flach klein" data-aktion="weiterleiten" data-artikel="${id}"><ha-icon icon="mdi:share-variant"></ha-icon><span>Weiterleiten</span></button>
      ${web(a.bild) && pebsAnsehenDa() ? `<button type="button" class="knopf flach klein"${pebsAnsehen({ bild: a.bild, titel: a.titel, link: web(a.url), linkText: "Quelle", drucken: true })}><ha-icon icon="mdi:printer-outline"></ha-icon><span>Bild drucken</span></button>` : ""}
      <button type="button" class="knopf flach klein" data-aktion="aendern" data-artikel="${id}" data-was="gemerkt" data-wert="${a.gemerkt ? 0 : 1}"><ha-icon icon="mdi:bookmark${a.gemerkt ? "-remove" : "-plus"}-outline"></ha-icon><span>${a.gemerkt ? "Nicht mehr merken" : "Merken"}</span></button>
      <button type="button" class="knopf flach klein" data-aktion="aendern" data-artikel="${id}" data-was="gelesen" data-wert="0"><ha-icon icon="mdi:email-mark-as-unread"></ha-icon><span>Wieder neu</span></button>
      ${this._admin ? `<button type="button" class="knopf flach klein" data-aktion="seite-aus" data-seite="${esc(a.rechner)}"><ha-icon icon="mdi:eye-off-outline"></ha-icon><span>${esc(a.rechner)} ausblenden</span></button>` : ""}</div>
      ${PebsKlappen.fuss(`data-aktion="auf" data-artikel="${id}"`)}
      ${a.auch.length ? `<p class="leise">Dieselbe Meldung bei: ${a.auch.map((x) => `<a href="${esc(web(x.url))}" target="_blank" rel="noopener noreferrer">${esc(x.quelle)}${x.titel && x.titel !== a.titel ? `: ${esc(x.titel)}` : ""}</a>`).join(" · ")}</p>` : ""}</div>`;
  }

  // ------------------------------------------------------------ Einstellungen

  get _admin() { return !!this._hass?.user?.is_admin; }

  _einstellungen() {
    const d = this._d, l = d.lokal, e = d.einstellungen, admin = this._admin;
    const offen = (n) => `data-offen="${n}"${this._offen.has(n) ? " open" : ""}`;
    const feld = (name, wert, platz, mehr = `type="text"`) => `<input ${mehr} data-feld="${name}" data-start="${esc(wert)}" value="${esc(wert)}" placeholder="${esc(platz)}">`;
    const haken = (name, an, text) => `<label class="haken"><input type="checkbox" data-feld="${name}" data-start="${an}"${an ? " checked" : ""}> ${text}</label>`;
    const thema = (t) => {
      const id = t?.id || "neu", aus = this._aus[id] ?? !!t?.ausschliessen;
      return `<div class="kasten" data-form data-key="${esc(id)}"><label>Ein oder mehrere Wörter, durch Komma getrennt${feld(`worte-${id}`, t?.worte.join(", ") || "", aus ? "z. B. Horoskop, Gewinnspiel" : "z. B. Borussia Dortmund, BVB")}</label>
      <div class="regel"><div class="umschalter" role="group" aria-label="Finden oder ausschließen"><button type="button" class="${aus ? "" : "an"}" data-aktion="art" data-thema="${esc(id)}" data-aus="0" aria-pressed="${!aus}">Finden</button><button type="button" class="${aus ? "an aus" : ""}" data-aktion="art" data-thema="${esc(id)}" data-aus="1" aria-pressed="${aus}">Ausschließen</button></div>
      ${haken(`lokal-${id}`, !!t?.lokal, "Lokalnews")}${haken(`allgemein-${id}`, t ? t.allgemein : true, "News allgemein")}</div>
      <p class="leise">${aus ? "Artikel, in denen eines der Wörter vorkommt, erscheinen im angekreuzten Bereich nicht." : "<b>News allgemein:</b> sucht überall danach. <b>Lokalnews:</b> zeigt aus dem Umkreis nur noch Artikel mit einem dieser Wörter."}</p>
      ${aus ? "" : `<label>Name des Knopfs (leer: erstes Wort)${feld(`name-${id}`, t && t.name !== t.worte[0] ? t.name : "", "z. B. BVB")}</label>`}
      <div class="knoepfe"><button type="button" class="knopf klein" data-haupt data-aktion="thema-speichern" data-thema="${esc(t?.id || "")}">${t ? "Speichern" : "Hinzufügen"}</button>${t ? `<button type="button" class="knopf flach klein" data-aktion="thema-zu">Abbrechen</button><button type="button" class="knopf flach klein rot" data-aktion="thema-weg" data-thema="${esc(t.id)}">${this._frage === t.id ? "Wirklich löschen?" : "Löschen"}</button>` : ""}</div></div>`;
    };
    const zeile = (t) => this._thema === t.id ? thema(t) : `<div class="eintrag"><span><b>${esc(t.worte.join(", "))}</b><small><span class="art${t.ausschliessen ? " aus" : ""}"><ha-icon icon="mdi:${t.ausschliessen ? "minus-circle-outline" : "magnify"}"></ha-icon>${t.ausschliessen ? "Ausschließen" : "Finden"}</span> · ${[t.lokal ? "Lokalnews" : "", t.allgemein ? "News allgemein" : ""].filter(Boolean).join(" und ")}</small></span><button type="button" class="knopf flach klein" data-aktion="thema-auf" data-thema="${esc(t.id)}"><ha-icon icon="mdi:pencil-outline"></ha-icon><span>Ändern</span></button></div>`;
    const themen = `<section id="themen"><h3><ha-icon icon="mdi:text-search"></ha-icon> Wörter</h3><p class="leise">Wonach gesucht wird und was wegbleiben soll, getrennt für Lokalnews und News allgemein.</p>
      ${[...d.themen].sort((x, y) => x.ausschliessen - y.ausschliessen).map(zeile).join("")}
      ${this._thema ? "" : `<h4>Neuer Eintrag</h4>${thema(null)}`}</section>`;
    if (!admin) return `${themen}<p class="leise">Umkreis, Quellen und Einstellungen ändert ein Administrator.</p>`;
    const umkreis = `<section><h3><ha-icon icon="mdi:map-marker-radius"></ha-icon> Lokalnews im Umkreis</h3><p class="leise">Alle Nachrichten aus der Gegend, egal zu welchem Thema.</p>
      <label class="haken"><input type="checkbox" data-sofort="an"${l.an ? " checked" : ""}> Alle Nachrichten im Umkreis zeigen</label>
      ${l.an ? `<div class="kasten"><p>Mittelpunkt: <b>${esc(l.name)}</b>${l.zuhause ? " (dein Zuhause in Home Assistant)" : ""}</p>
      <div class="reihe" data-form>${feld("ort", "", "Anderer Ort oder Adresse", `type="search" aria-label="Mittelpunkt suchen"`)}<button type="button" class="knopf flach klein" data-haupt data-aktion="ort-suchen">Suchen</button>${l.zuhause ? "" : `<button type="button" class="knopf flach klein" data-aktion="zuhause">Zuhause nehmen</button>`}</div>
      ${this._treffer ? (this._treffer.length ? this._treffer.map((o, i) => `<div class="eintrag"><span><b>${esc(o.name)}</b><small>${esc(o.genau)}</small></span><button type="button" class="knopf klein" data-aktion="ort-nehmen" data-nr="${i}">Nehmen</button></div>`).join("") : `<p class="leise">Kein Ort gefunden.</p>`) : ""}
      <div class="reihe unten" data-form><label>Umkreis in Kilometern (0,5 bis 60)${feld("radius", String(l.radius).replace(".", ","), "12", `type="text" inputmode="decimal"`)}</label><button type="button" class="knopf klein" data-haupt data-aktion="radius">Speichern</button></div>
      <details ${offen("orte")}><summary>${zahl(l.orte.length)} ${l.orte.length === 1 ? "Ort" : "Orte"} im Umkreis</summary><p class="leise">${l.orte.map((o) => `${esc(o.name)} (${zahl(o.km, 1)} km)`).join(", ") || "Die Orte werden noch geholt."}</p></details></div>` : ""}</section>`;
    const kat = `<section><h3><ha-icon icon="mdi:shape-outline"></ha-icon> Kategorien</h3><p class="leise">Ohne Haken erscheinen Artikel dieser Kategorie nirgends.</p><div class="haken-liste">${Object.entries(d.kategorien).map(([k, n]) => `<label class="haken"><input type="checkbox" data-sofort="kategorie" data-kat="${k}"${e.ohne_kategorien.includes(k) ? "" : " checked"}> <ha-icon icon="${KATEGORIE[k][0]}" style="color:var(--k-${k})"></ha-icon> ${esc(n)}</label>`).join("")}</div></section>`;
    const hand = d.quellen.filter((q) => q.von === "hand"), gefunden = d.quellen.filter((q) => q.von !== "hand");
    const quelle = (q) => `<div class="eintrag"><label class="haken"><input type="checkbox" data-sofort="quelle" data-quelle="${esc(q.id)}"${q.an ? " checked" : ""}><span><b>${esc(q.name)}</b><small>${esc(q.url)}</small>${q.fehler ? `<small class="rot">${esc(q.fehler)}</small>` : ""}</span></label><button type="button" class="knopf flach klein" data-aktion="quelle-weg" data-quelle="${esc(q.id)}" aria-label="${esc(q.name)} entfernen" title="Entfernen"><ha-icon icon="mdi:delete-outline"></ha-icon></button></div>`;
    const a = d.ausgelassen;
    const quellen = `<section><h3><ha-icon icon="mdi:web"></ha-icon> Quellen</h3><p class="leise">Gesucht wird über die Nachrichtensuche von Bing. Seiten mit passenden freien Artikeln liest die Integration danach zusätzlich direkt mit.</p>
      ${hand.map(quelle).join("")}<div class="reihe" data-form>${feld("link", "", "Webseite, z. B. ka-news.de", `type="url" aria-label="Webseite hinzufügen"`)}<button type="button" class="knopf klein" data-haupt data-aktion="quelle-neu">Hinzufügen</button></div>
      ${gefunden.length ? `<details ${offen("gefunden")}><summary>${zahl(gefunden.length)} selbst gefundene ${gefunden.length === 1 ? "Quelle" : "Quellen"}</summary>${gefunden.map(quelle).join("")}</details>` : ""}
      ${d.aus.length ? `<h4>Ausgeblendete Seiten</h4>${d.aus.map((s) => `<div class="eintrag"><span><b>${esc(s)}</b></span><button type="button" class="knopf flach klein" data-aktion="seite-an" data-seite="${esc(s)}">Wieder zeigen</button></div>`).join("")}` : ""}
      <details ${offen("ausgelassen")}><summary>Was nicht gezeigt wird</summary><ul><li>${zahl(a.bezahl)} Bezahlartikel${a.bezahl_bei.length ? `: ${a.bezahl_bei.map(([s, n]) => `${esc(s)} (${zahl(n)})`).join(", ")}` : ""}</li><li>${zahl(a.kurz)} ohne ganzen lesbaren Text (z. B. nur ein Video)</li><li>${zahl(a.gesperrt)} nicht abrufbar oder von der Seite nicht erlaubt</li><li>${zahl(a.fremd)} passten weder zum Umkreis noch zu einem Suchwort</li><li>${zahl(a.sprache)} nicht auf Deutsch</li><li>${zahl(a.gefiltert)} durch deine Wörter ausgeschlossen</li><li>${zahl(a.doppelt || 0)} doppelt, stehen beim schon vorhandenen Artikel</li></ul></details></section>`;
    const mehr = `<section><h3><ha-icon icon="mdi:tune"></ha-icon> Suche</h3><div class="kasten" data-form><label>Neu suchen alle … Minuten (mindestens 30)${feld("minuten", e.minuten, "60", `type="number" min="30" max="1440"`)}</label><label>Artikel höchstens … Tage alt (1 bis 30)${feld("tage", e.tage, "2", `type="number" min="1" max="30"`)}</label>
      <button type="button" class="knopf klein" data-haupt data-aktion="suche-speichern">Speichern</button></div>
      <label class="haken"><input type="checkbox" data-sofort="kurze"${e.kurze ? " checked" : ""}> Auch Artikel zeigen, von denen hier nur ein Auszug lesbar ist</label></section>`;
    return themen + umkreis + kat + quellen + mehr;
  }

  // ------------------------------------------------------------ Erklärungen (zugeklappt)

  /* was: „liste“ (Lesen), „einst“ (Wörter und Umkreis – steht bei offenen Einstellungen oben) oder „allgemein“ */
  _erklaerungen(was) {
    const teil = (id, icon, titel, punkte) => `<details class="erkl" data-offen="e-${id}"${this._offen.has(`e-${id}`) ? " open" : ""}><summary><ha-icon icon="${icon}"></ha-icon>${titel}</summary><ul>${punkte.map((p) => `<li>${p}</li>`).join("")}</ul></details>`;
    return (was === "liste" ? teil("lesen", "mdi:help-circle-outline", "So funktioniert’s: Lesen", [
      "<b>Zuletzt aktualisiert (neu in 1.7):</b> Beim ⟳ steht immer mit Datum und Uhrzeit, wann die Daten zuletzt geholt wurden. Drückst du darauf, dreht es sich, bis es fertig ist – danach steht dort die neue Zeit.",
      "<b>Artikel antippen</b> klappt den ganzen Text auf und markiert ihn als gelesen. Neue sind farbig und tragen „NEU“. Der Lesestand gilt für alle, die das Dashboard nutzen.",
      "<b>Beim Scrollen als gelesen markieren (neu in 1.9):</b> Scrollt ein Artikel oben aus dem Bild, gilt er als gelesen, auch zugeklappt. Er verliert nur die Farbe und „NEU“ und bleibt stehen, bis du die Ansicht wechselst oder neu öffnest. Was weniger als eine halbe Sekunde zu sehen war, bleibt neu, zum Beispiel bei sehr schnellem Wischen.",
      "<b>Doch nicht gelesen?</b> „Rückgängig“ oben holt alles zurück, was du zuletzt beim Scrollen gelesen hast. Zurückgeholte Artikel und solche mit „Wieder neu“ markiert das Scrollen nicht noch einmal, solange die Seite offen ist. Das geht bis 10 Minuten nach dem letzten Markieren.",
      "<b>„Rest als gelesen markieren“</b> steht ganz unten, weil die letzten Artikel oben nicht hinausscrollen können. Der Haken unter „Neu, Gelesen, Alle“ schaltet das Markieren beim Scrollen aus, auf jedem Gerät für sich.",
      "<b>Oben</b> wählst du den Bereich: alles, der Umkreis oder eines deiner Suchwörter. Die Zahl daneben zählt die neuen Artikel, ebenso bei den Kategorien und an jeder Gruppe.",
      "<b>Sortieren und gruppieren:</b> nach Datum des Artikels oder neue zuerst, gruppiert nach Tag oder Kategorie. Dieses Gerät merkt sich deine Wahl.",
      "<b>Farbige Kästen:</b> Jede Gruppe hat eine eigene Farbe, vom Balken oben bis zur Zeile „Ende …“ unten. Bei Tagen hat jeder Wochentag seine Farbe, bei Kategorien ist es die Farbe der Kategorie.",
      "<b>„Alle … zeigen“ und „weitere zeigen“</b> hängen die nächsten Artikel unten an. Die Ansicht bleibt stehen, du blätterst einfach weiter.",
      "<b>Quelle und Datum</b> stehen unter jedem Artikel. Ein Tipp auf die Quelle öffnet das Original.",
      "<b>Weiterleiten (neu in 1.8):</b> Der Knopf steht im aufgeklappten Artikel neben „Quelle öffnen“ und öffnet die Teilen-Auswahl von Android, zum Beispiel für WhatsApp oder E-Mail. Verschickt werden Titel, Quelle, Datum und Link. Kennt ein Gerät keine Teilen-Auswahl, wird der Text kopiert und du fügst ihn selbst ein. Fragt Android „Nur einmal“ oder „Immer“, nimm „Nur einmal“, sonst geht es künftig immer in dieselbe App.",
      "<b>Im Menü links</b> steht neben „News“ dieselbe Zahl neuer Artikel wie oben in der Karte. Ist alles gelesen, verschwindet sie.",
      "<b>Kategorien</b> (Polizei, Politik, Sport …) erkennt die Integration an Wörtern im Artikel. Rubrik der Webseite und Titel zählen am meisten, dann der Vorspann, der Text nur begrenzt. Das liegt manchmal daneben.",
      "<b>„Alle gelesen“</b> oben gilt für alles, was du gerade ausgewählt hast, an einer Gruppe nur für diese Gruppe. Derselbe Knopf steht auch <b>unter jeder Gruppe</b> (ohne Gruppen unter der Liste), mit der Zahl der Artikel, die er markiert. Es lässt sich 10 Minuten lang rückgängig machen.",
      "<b>Merken</b> bewahrt einen Artikel dauerhaft auf, andere verschwinden nach der eingestellten Zahl von Tagen.",
      "<b>Nur Aktuelles:</b> Gezeigt werden Artikel, die höchstens 2 Tage alt sind. Die Zahl der Tage änderst du hinter dem Zahnrad unter „Suche“.",
      "<b>Dieselbe Meldung</b> auf mehreren Seiten steht nur einmal in der Liste, die anderen Seiten stehen unten im Artikel. Das gilt auch, wenn eine andere Seite mit eigenen Worten über dasselbe Ereignis schreibt. Hast du die Meldung schon gelesen, kommt sie nicht noch einmal als neu.",
      "<b>Alte Artikel mit neuem Datum:</b> Manche Seiten veröffentlichen denselben Artikel Tage später noch einmal. Er wird 14 Tage lang wiedererkannt und nicht erneut gezeigt.",
      "<b>Auf- und Zuklappen (neu in 1.10):</b> Jede aufklappbare Zeile zeigt rechts einen Doppelpfeil – nach unten heißt: lässt sich aufklappen, nach oben: ist offen. Du kannst die Zeile irgendwo antippen, nicht nur am Pfeil. Ein Tipp auf eine offene Überschrift klappt wieder zu, ebenso die Zeile „Zuklappen“ am Ende des aufgeklappten Bereichs. Neu in 1.11.1: Aufklappbare Zeilen sind hinterlegt (zugeklappt grau, offen hellgrün bzw. in den Einstellungen hellblau) und schmaler, in den Einstellungen gibt es keine Trennlinien und Leerräume mehr vor den Überschriften, und die Versionsnummer steht rechts in der Kopfzeile neben dem Pfeil. Neu in 1.14: Am Ende einer offenen Meldung steht die Zeile „Zuklappen“ auf ganzer Breite statt eines kleinen Knopfs.",
      "<b>Markieren und kopieren:</b> Texte und Zahlen lange antippen (Handy, Tablet) oder mit der Maus ziehen bzw. doppelt klicken – dann wie gewohnt kopieren. Solange etwas markiert ist, zeichnet sich die Karte nicht neu, damit die Markierung bleibt; danach holt sie es nach.",
      "<b>Ansicht bleibt stehen:</b> Was du antippst, bleibt an seiner Stelle auf dem Bildschirm – auch wenn die Karte neu zeichnet oder kurz lädt. Aufgeklapptes rollt nur so weit ins Bild, dass sein Anfang zu sehen ist.",
      "<b>Volle Breite:</b> Die Karte nutzt immer die ganze Breite des Fensters – am Handy, am Tablet und am Rechner.",
      "<b>✕ zum Leeren:</b> Steht in einem Such- oder Eingabefeld etwas, zeigt es rechts ein ✕ – in Suchfeldern immer, in den anderen Feldern, während du darin schreibst (am Rechner auch beim Darüberfahren). Ein Tipp darauf leert das Feld; ein Suchfeld leert sich, ohne dass die Tastatur aufgeht. Strg+Z holt den Text gleich danach zurück. Datum und Uhrzeit haben kein ✕.",
    ]) : "") + (was === "einst" ? teil("suche", "mdi:magnify", "So funktioniert’s: Wörter und Umkreis", [
      "<b>Finden</b> bei „News allgemein“ sucht überall nach dem Wort und bekommt oben einen eigenen Knopf. Das Wort muss im Titel oder Vorspann stehen oder mindestens zweimal im Text. „E-Autos“ findet auch „E-Auto“, aber nicht „Elektroauto“: solche Wörter mit Komma dazuschreiben.",
      "<b>Ausschließen</b> lässt Artikel weg, in denen eines der Wörter irgendwo vorkommt, auch mitten im Wort: „Unfall“ trifft „Verkehrsunfall“. Wörter unter fünf Buchstaben zählen nur als ganzes Wort.",
      "<b>Lokalnews und News allgemein</b> werden getrennt gefiltert. Ist ein Wort nur bei „News allgemein“ ausgeschlossen, bleiben örtliche Artikel damit sichtbar.",
      "<b>Finden bei „Lokalnews“</b> schränkt ein: Aus dem Umkreis kommen dann nur noch Artikel mit einem dieser Wörter. Ohne solchen Eintrag kommen alle.",
      "<b>Der Umkreis</b> ist davon unabhängig: Er zeigt alles, worin es um einen Ort in diesem Abstand vom Mittelpunkt geht. Der Abstand gilt bis zur Ortsmitte.",
      "<b>Mehrdeutige Orte</b> wie Neustadt oder Steinbach zählen nur, wenn im Artikel noch ein anderer Ort der Gegend vorkommt.",
      "<b>Nur Deutsch:</b> Artikel in anderen Sprachen werden weggelassen, zum Beispiel französische aus dem Elsass. Deutsche Artikel über Orte dort bleiben.",
      "<b>Bezahlartikel</b> werden erkannt und weggelassen. Rutscht einer durch, kannst du die Seite im Artikel ausblenden.",
      "<b>Nicht alles im Internet</b> ist auffindbar: Gezeigt wird, was die Nachrichtensuche kennt und was deine Quellen melden. Fehlt eine Seite, trag sie unter „Quellen“ ein.",
    ]) : "") + (was === "allgemein" ? teil("leiste", "mdi:help-circle-outline", "Fragezeichen und Zahnrad (neu in 1.11)", [
      "<b>Mit zwei Fingern zoomen (neu in 1.12):</b> Das Bild eines geöffneten Artikels lässt sich mit zwei Fingern größer und kleiner ziehen; die Stelle zwischen den Fingern bleibt stehen, mit einem Finger schiebst du den Ausschnitt. Am Rechner: Strg + Mausrad. Gezoomt wird nur die Datei in ihrem Rahmen, nicht die ganze Seite.",
      "<b>Groß ansehen und drucken (neu in 1.13):</b> Das Bild eines geöffneten Artikels öffnet beim Antippen groß, darunter steht „Bild drucken“. Dort gibt es Plus und Minus, zwei Finger zum Zoomen und „Drucken“: Das schickt es direkt an den Drucker zu Hause (Schwarzweiß voreingestellt; Farbe, Seiten und Exemplare wählst du vorher), gespeichert wird nichts. Das Kreuz oder die Zurück-Taste schließt die Ansicht, du bist wieder an derselben Stelle. Braucht den peBs Assistenten (ab 1.122). Zum Drucken holt Home Assistant das Bild von der Nachrichtenseite. Die kleinen Bilder in der Liste öffnen groß, wenn du zwei Finger darauf auseinanderziehst (mit dem peBs Assistenten ab 1.124); ein einzelner Tipp klappt den Artikel auf wie bisher.",
      "Alle Erklärungen stehen jetzt hinter dem <b>Fragezeichen</b> rechts über der Karte: „Zur Liste“ und „Allgemein“, bei offenen Einstellungen zuerst „Zu den Einstellungen“.",
      "Das <b>Zahnrad</b> daneben öffnet Wörter, Umkreis, Quellen und Einstellungen direkt unter der Zeile – die Artikel bleiben darunter stehen. Dort stehen auch die Schalter „Im Menü mitzählen“.",
      "Nur die beiden Zeichen öffnen. Der Bereich ist grün (Erklärungen) bzw. blau (Einstellungen) umrandet und lässt sich oben und unten über die Zeile mit dem Pfeil schließen.",
    ]) + teil("technik", "mdi:shield-check-outline", "Datenschutz und Automationen", [
      "Home Assistant fragt direkt bei Bing und den Nachrichtenseiten an. Die Orte kommen von OpenStreetMap, dorthin geht der Mittelpunkt auf etwa 100 m gerundet. Bilder lädt dein Gerät von den Nachrichtenseiten.",
      "<code>sensor.pebs_news_ungelesen</code> zählt die neuen Artikel, mit Zahlen je Suchwort und den neuesten Titeln. <code>button.pebs_news_aktualisieren</code> sucht sofort.",
      "Mit <code>bereich: umkreis</code> oder dem Namen eines Suchworts in der Kartenkonfiguration startet die Karte gleich dort.",
    ]) + "" : "");
  }

  // ------------------------------------------------------------ Bedienen

  _wert(feld) { return this.shadowRoot.querySelector(`[data-feld="${feld}"]`)?.value.trim() ?? ""; }

  /* Nach dem Speichern gelten die gespeicherten Werte wieder als Ausgangsstand */
  _fertig(...felder) {
    for (const n of felder) { const f = this.shadowRoot.querySelector(`[data-feld="${n}"]`); if (f) f.dataset.start = f.value; }
    this.shadowRoot.activeElement?.blur?.();
  }

  /* „Weitere zeigen“: den Artikel über dem Knopf festhalten statt Knopf oder Fußzeile – die neuen Artikel wachsen dann nach unten */
  _nachUnten(knopf) {
    const p = PebsPosition.anbinden(this.shadowRoot), davor = knopf.closest(".mitte")?.previousElementSibling;
    const eintrag = p?.halt && davor && p.eintrag(davor);
    if (eintrag) p.halt.kette = [eintrag];
  }

  /* Öffnet die Teilen-Auswahl (null = am Knopf bleibt nichts stehen); ohne Teilen-Auswahl kommt der Text in die Zwischenablage */
  async _weiterleiten(a) {
    const text = teilenText(a);
    if (inAndroidApp(navigator.userAgent)) { window.location.href = teilenIntent(a.titel, text); return null; }
    if (navigator.share) {
      try { await navigator.share({ title: a.titel, text }); return null; } catch (e) { if (e?.name === "AbortError") return null; }
    }
    return PebsMarkieren.kopieren(text);
  }

  async _aufklappen(id) {
    const zu = this._auf === id;
    this._auf = zu ? "" : id;
    const a = this._d.artikel.find((x) => x.id === id);
    const war = a && !a.gelesen;
    if (!zu && war) { a.gelesen = true; this._bleibt.add(id); }
    this._render();
    if (zu) { PebsPosition.zeigen(this.shadowRoot.querySelector(`.artikel[data-id="${id}"]`), { glatt: false }); return; }
    if (!this._texte.has(id) || this._texte.get(id).fehler) {
      try { this._texte.set(id, await this._hass.callWS({ type: `${DOMAIN}/artikel`, artikel: id })); } catch (e) { this._texte.set(id, { fehler: e?.message || String(e) }); }
      this._render();
    }
    if (war) this._dienst("artikel_aendern", { artikel: id, gelesen: true }).catch((e) => { this._fehler = e?.message || String(e); });
  }

  async _sofort(el) {
    const s = el.dataset.sofort;
    const [dienst, daten] = s === "an" ? ["umkreis", { an: el.checked }] : s === "kurze" ? ["einstellungen", { kurze: el.checked }]
      : s === "quelle" ? ["quelle_aendern", { quelle: el.dataset.quelle, an: el.checked }]
        : ["einstellungen", { ohne_kategorien: Object.keys(this._d.kategorien).filter((k) => (k === el.dataset.kat ? !el.checked : this._d.einstellungen.ohne_kategorien.includes(k))) }];
    const zeile = el.closest("label");
    el.blur();
    zeile.classList.add("speichert");
    let marke = "✓ Gespeichert", ok = true;
    try { await this._dienst(dienst, daten); } catch (e) { marke = `✗ ${e?.message || e}`; ok = false; }
    // Die Zeile kann inzwischen neu gezeichnet sein
    const jetzt = [...this.shadowRoot.querySelectorAll(`[data-sofort="${s}"]`)].find((x) => x.dataset.kat === el.dataset.kat && x.dataset.quelle === el.dataset.quelle);
    if (!jetzt) return;
    if (!ok) jetzt.checked = !el.checked;
    const l = jetzt.closest("label");
    l.classList.remove("speichert");
    l.querySelector(".gesagt")?.remove();
    l.insertAdjacentHTML("beforeend", `<em class="gesagt${ok ? "" : " rot"}">${esc(marke)}</em>`);
    setTimeout(() => l.querySelector(".gesagt")?.remove(), ok ? 2500 : 8000);
  }

  _klick(e) {
    const k = e.target?.closest?.("[data-aktion]");
    if (!k) return;
    const d = k.dataset, w = this.shadowRoot;
    const speichern = (arbeit, texte) => this._sp.speichern(k, arbeit, texte);
    switch (d.aktion) {
      case "aktualisieren": PebsAktualisieren.anbinden(w).aktualisieren(k, () => this._dienst("aktualisieren")); break;
      case "neues-thema": this._thema = ""; this._wechseln({ _tab: "einstellungen" }); { const f = w.querySelector('[data-feld="worte-neu"]'); PebsPosition.zeigen(f, { glatt: false }); f?.focus({ preventScroll: true }); } break;
      case "bereich": this._wechseln({ _bereich: d.bereich, _kat: "" }); break;
      case "kat": this._wechseln({ _kat: this._kat === d.kat ? "" : d.kat }); break;
      case "filter":
        try { localStorage.setItem(`${DOMAIN}_filter`, d.filter); } catch (_e) { /* ohne Speicher */ }
        this._wechseln({ _filter: d.filter });
        break;
      case "mehr": this._nachUnten(k); this._anzahl += 30; this._render(); break;
      case "auf": this._aufklappen(d.artikel); break;
      case "aendern":
        speichern(async () => {
          await this._dienst("artikel_aendern", { artikel: d.artikel, [d.was]: d.wert === "1" });
          if (d.was === "gelesen") { this._bleibt.delete(d.artikel); this._auf = ""; this._render(); }
        }, { ok: d.was === "gemerkt" && d.wert === "1" ? "✓ Gemerkt" : "✓ Geändert" });
        break;
      case "weiterleiten": {
        const a = this._d.artikel.find((x) => x.id === d.artikel);
        if (a) speichern(() => this._weiterleiten(a), { laeuft: "Wird geöffnet …", ok: "✓ Text kopiert", fehler: "✗ Nicht möglich" });
        break;
      }
      case "alle": this._frage = true; this._render(); break;
      case "alle-nein": this._frage = false; this._render(); break;
      case "alle-ja": {
        const ids = this._liste().filter((a) => !a.gelesen).map((a) => a.id);
        speichern(async () => { await this._dienst("alle_gelesen", { artikel: ids }); this._frage = false; this._bleibt.clear(); this._render(); });
        break;
      }
      case "gruppe-gelesen": {
        const [art, ...rest] = d.gruppe.split(":"), name = rest.join(":");
        const ids = this._liste().filter((a) => !a.gelesen && (art === "k" ? a.kategorie === name : this._gruppenName(a) === name)).map((a) => a.id);
        speichern(async () => { await this._dienst("alle_gelesen", { artikel: ids }); });
        break;
      }
      case "gruppe-ganz": this._nachUnten(k); this._ganzeGruppe.add(d.gruppe); this._render(); break;
      case "rest": {
        const ids = [...w.querySelectorAll(".artikel.neu")].map((x) => x.dataset.id);
        speichern(async () => { await this._abschicken(); await this._dienst("alle_gelesen", { artikel: ids }); });
        break;
      }
      case "rueck": speichern(async () => { await this._abschicken(); await this._dienst("alle_gelesen", { rueckgaengig: true }); }, { ok: "✓ Zurückgeholt" }); break;
      case "seite-aus": speichern(async () => { await this._dienst("quelle_aendern", { seite: d.seite, ausblenden: true }); }, { ok: "✓ Ausgeblendet" }); break;
      case "seite-an": speichern(() => this._dienst("quelle_aendern", { seite: d.seite, ausblenden: false })); break;
      case "art": this._aus[d.thema] = d.aus === "1"; this._render(); break;
      case "thema-auf": this._thema = d.thema; this._frage = false; this._render(); break;
      case "thema-zu": delete this._aus[this._thema]; this._thema = ""; this._frage = false; this._render(); break;
      case "thema-speichern": {
        const id = d.thema || "neu", felder = [`worte-${id}`, `name-${id}`, `lokal-${id}`, `allgemein-${id}`];
        const an = (n) => !!w.querySelector(`[data-feld="${n}"]`)?.checked;
        const daten = { worte: this._wert(felder[0]), name: this._wert(felder[1]), lokal: an(felder[2]), allgemein: an(felder[3]),
          ausschliessen: this._aus[id] ?? !!this._d.themen.find((t) => t.id === id)?.ausschliessen };
        speichern(async () => {
          const dienst = d.thema ? "thema_aendern" : "thema_anlegen";
          const r = await this._hass.callWS({ type: "call_service", domain: DOMAIN, service: dienst, service_data: d.thema ? { thema: d.thema, ...daten } : daten, return_response: true });
          for (const n of felder) {
            const f = w.querySelector(`[data-feld="${n}"]`);
            if (!f) continue;
            if (f.type === "checkbox") { if (d.thema) f.dataset.start = String(f.checked); else f.checked = f.dataset.start === "true"; }
            else if (!d.thema) f.value = "";
          }
          if (d.thema) this._fertig(felder[0], felder[1]); else this._fertig();
          delete this._aus[id];
          if (d.thema) setTimeout(() => { this._thema = ""; this._render(); }, 1200);
          await this._laden();
          return r?.response || {};
        }, { ok: d.thema ? "✓ Gespeichert" : "✓ Hinzugefügt" });
        break;
      }
      case "thema-weg":
        if (this._frage !== d.thema) { this._frage = d.thema; this._render(); break; }
        speichern(async () => { await this._dienst("thema_entfernen", { thema: d.thema }); this._thema = ""; this._frage = false; this._render(); }, { ok: "✓ Gelöscht" });
        break;
      case "ort-suchen": {
        const text = this._wert("ort");
        if (!text) break;
        speichern(async () => { this._treffer = await this._hass.callWS({ type: `${DOMAIN}/ortssuche`, text }); this._fertig(); this._render(); }, { laeuft: "Sucht …", ok: "✓ Gefunden", fehler: "✗ Nicht gefunden" });
        break;
      }
      case "ort-nehmen": {
        const o = this._treffer?.[Number(d.nr)];
        if (o) speichern(async () => { await this._dienst("umkreis", { lat: o.lat, lon: o.lon, name: o.name }); const f = w.querySelector('[data-feld="ort"]'); if (f) f.value = ""; this._treffer = null; this._render(); });
        break;
      }
      case "zuhause": speichern(() => this._dienst("umkreis", { zuhause: true })); break;
      case "radius": speichern(async () => { const radius = this._wert("radius"); this._fertig("radius"); return this._dienst("umkreis", { radius }); }); break;
      case "quelle-neu": {
        const link = this._wert("link");
        if (link) speichern(async () => { await this._hass.callWS({ type: "call_service", domain: DOMAIN, service: "quelle_hinzufuegen", service_data: { link }, return_response: true }); const f = w.querySelector('[data-feld="link"]'); if (f) f.value = ""; this._fertig(); await this._laden(); }, { laeuft: "Wird geprüft …", ok: "✓ Hinzugefügt", fehler: "✗ Nicht hinzugefügt" });
        break;
      }
      case "quelle-weg": speichern(() => this._dienst("quelle_aendern", { quelle: d.quelle, entfernen: true }), { ok: "✓ Entfernt" }); break;
      case "suche-speichern": speichern(async () => { const daten = { minuten: this._wert("minuten"), tage: this._wert("tage") }; this._fertig("minuten", "tage"); return this._dienst("einstellungen", daten); }); break;
      default:
    }
  }

  _css() {
    return `
      :host { display: block; --akzent: var(--primary-color, #03a9f4); --rand: var(--divider-color, #ddd); --ink2: var(--secondary-text-color, #666); --wash: var(--secondary-background-color, #f2f2f2); --rot: var(--error-color, #db4437);
        ${Object.entries(KATEGORIE).map(([k, [, f]]) => `--k-${k}: color-mix(in srgb, ${f} 70%, var(--primary-text-color, #222));`).join(" ")} }
      ha-card { padding: 14px; } [hidden] { display: none; } button { font: inherit; } a { color: var(--akzent); }
      .kopf { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; } .titel { display: flex; align-items: center; gap: 8px; font-size: 20px; font-weight: 500; }
      .knoepfe { display: flex; gap: 8px; flex-wrap: wrap; } .leise { color: var(--ink2); font-size: 13px; margin: 6px 0; } .stand { margin: 2px 0 8px; } .rot { color: var(--rot) !important; }
      .knopf { display: inline-flex; align-items: center; justify-content: center; gap: 6px; border: 1px solid var(--akzent); border-radius: 10px; background: var(--akzent); color: var(--text-primary-color, #fff); padding: 10px 14px; cursor: pointer; text-decoration: none; font-size: 14px; }
      .knopf.flach { background: transparent; color: var(--primary-text-color); border-color: var(--rand); } .knopf.klein { padding: 7px 11px; min-height: 40px; box-sizing: border-box; } .knopf ha-icon { --mdc-icon-size: 18px; }
      :is(button, a, input, summary):focus-visible { outline: 2px solid var(--akzent); outline-offset: 2px; }
      .chips { display: flex; gap: 6px; flex-wrap: wrap; margin: 8px 0; } .chip { display: inline-flex; align-items: center; gap: 5px; border: 1px solid var(--rand); border-radius: 999px; background: transparent; color: var(--primary-text-color); padding: 5px 11px; min-height: 34px; font-size: 13px; cursor: pointer; } .chip ha-icon { --mdc-icon-size: 16px; }
      .chip.gross { font-size: 14px; min-height: 40px; padding: 7px 13px; } .chip.an { background: var(--akzent); border-color: var(--akzent); color: var(--text-primary-color, #fff); } .chip i { font-style: normal; font-weight: 700; font-size: 12px; border-radius: 999px; padding: 1px 7px; background: var(--akzent); color: var(--text-primary-color, #fff); } .chip.an i { background: rgba(0,0,0,.28); color: #fff; } .chip.plus { border-style: dashed; }
      input:not([type=checkbox]) { font: inherit; font-size: 16px; padding: 9px 10px; border: 1px solid var(--rand); border-radius: 10px; background-color: var(--card-background-color, #fff); color: var(--primary-text-color); box-sizing: border-box; min-width: 0; width: 100%; } input[type=checkbox] { width: 20px; height: 20px; flex: none; accent-color: var(--akzent); }
      .leiste { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 10px 0 4px; } .umschalter { display: inline-flex; border: 1px solid var(--rand); border-radius: 10px; overflow: hidden; } .umschalter button { border: 0; background: transparent; color: var(--primary-text-color); padding: 8px 13px; min-height: 40px; cursor: pointer; font-size: 14px; } .umschalter .an { background: var(--akzent); color: var(--text-primary-color, #fff); } .frage { display: inline-flex; gap: 6px; align-items: center; flex-wrap: wrap; font-size: 14px; }
      .haken.scrollen { display: inline-flex; align-items: center; gap: 8px; min-height: 40px; font-size: 14px; cursor: pointer; }
      .gruppe-fuss { display: flex; justify-content: flex-end; padding: 10px 0 4px; }
      .gruppe, .ing, .fuss { --gf: color-mix(in srgb, var(--g) 88%, #000); box-sizing: border-box; }
      .gruppe { display: flex; align-items: center; justify-content: space-between; gap: 6px 8px; flex-wrap: wrap; margin: 28px 0 0; padding: 8px 10px 8px 14px; min-height: 56px; border-radius: 16px 16px 0 0; background: var(--gf); } .gruppe h2 { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 18px; font-weight: 700; color: #fff; }
      .gruppe .gesamt { background: #fff; color: var(--gf); } .gruppe .knopf.flach { color: #fff; border-color: rgba(255,255,255,.65); } .gruppe .knopf:focus-visible { outline-color: #fff; }
      .ing { border-left: 3px solid var(--gf); border-right: 3px solid var(--gf); background: color-mix(in srgb, var(--g) 7%, transparent); }
      .fuss { display: flex; align-items: center; justify-content: space-between; gap: 6px 10px; flex-wrap: wrap; margin: 0 0 28px; padding: 8px 10px 8px 14px; min-height: 44px; border: 3px solid var(--gf); border-top: 0; border-radius: 0 0 16px 16px; background: color-mix(in srgb, var(--g) 24%, transparent); font-size: 13.5px; } .fuss .knopf.flach { background: var(--card-background-color, #fff); border-color: var(--gf); }
      .gesamt { display: inline-block; background: var(--akzent); color: var(--text-primary-color, #fff); border-radius: 999px; padding: 2px 10px; font-size: 13px; font-weight: 700; line-height: 1.4; }
      .quelle { margin: 0; padding: 0 12px 10px 4px; font-size: 12.5px; color: var(--ink2); } .neu .quelle, .auf .quelle { padding-left: 12px; } .quelle a { font-weight: 600; text-decoration: none; padding: 6px 0; } .quelle a:hover { text-decoration: underline; } .quelle ha-icon { --mdc-icon-size: 13px; margin-left: 2px; }
      select { font: inherit; font-size: 14px; padding: 8px 9px; min-height: 40px; border: 1px solid var(--rand); border-radius: 10px; background: var(--card-background-color, #fff); color: var(--primary-text-color); min-width: 0; flex: 0 1 auto; }
      .artikel { border-bottom: 1px solid var(--rand); } .artikel.neu { background: color-mix(in srgb, var(--akzent) 11%, transparent); box-shadow: inset 4px 0 0 var(--akzent); } .artikel.neu .zeile { padding-left: 12px; }
      .artikel.auf { background: var(--wash); border-radius: 12px; margin: 6px 0; } .artikel.auf .zeile { padding-left: 12px; }
      .artikel.ing .zeile { padding-left: 10px; padding-right: 6px; } .artikel.ing .quelle { padding-left: 10px; } .artikel.ing.neu .zeile, .artikel.ing.neu .quelle { padding-left: 14px; } .artikel.ing.auf { border-radius: 0; margin: 0; } .mitte.ing { margin: 0; padding: 14px 0; }
      .zeile { display: flex; align-items: flex-start; gap: 11px; width: 100%; border: 0; background: none; color: inherit; text-align: left; padding: 11px 4px 5px; cursor: pointer; } .pfeil { flex: none; align-self: center; color: var(--ink2); }
      .bild { flex: 0 0 104px; aspect-ratio: 4/3; border-radius: 9px; overflow: hidden; background: var(--wash); } .bild img { width: 100%; height: 100%; object-fit: cover; display: block; } .bild:has(img.weg), img.weg { display: none; }
      .z-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; } .z-text b { font-weight: 500; font-size: 15.5px; line-height: 1.3; overflow-wrap: anywhere; } .neu .z-text b, .auf .z-text b { font-weight: 700; } .z-text small { color: var(--ink2); font-size: 12.5px; } .wo { display: flex; align-items: center; gap: 3px; } .wo ha-icon { --mdc-icon-size: 14px; }
      .oben { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; } .neu-marke { background: var(--akzent); color: var(--text-primary-color, #fff); border-radius: 6px; padding: 1px 7px; font-size: 11px; font-weight: 700; letter-spacing: .04em; } .marke { display: inline-flex; align-items: center; gap: 4px; color: var(--k); font-size: 12px; font-weight: 600; } .marke ha-icon { --mdc-icon-size: 15px; } .stern { --mdc-icon-size: 16px; color: var(--akzent); }
      .ganz { padding: 0 12px 14px; } .pebs-zb { overflow: auto; max-width: 100%; max-height: 75vh; touch-action: pan-x pan-y; -webkit-overflow-scrolling: touch; } .titelbild { display: block; width: 100%; max-height: 380px; object-fit: cover; border-radius: 10px; } .text { font-size: 16.5px; line-height: 1.6; max-width: 70ch; overflow-wrap: anywhere; } .text p { margin: 0 0 13px; } .text h3 { font-size: 18px; margin: 20px 0 6px; line-height: 1.3; } .text blockquote { margin: 0 0 13px; padding-left: 12px; border-left: 3px solid var(--akzent); font-style: italic; } .text ul { margin: 0 0 13px; padding-left: 22px; }
      .regel { display: flex; align-items: center; gap: 6px 16px; flex-wrap: wrap; margin: 8px 0; } .umschalter .an.aus { background: var(--rot); color: #fff; } .art { display: inline-flex; align-items: center; gap: 3px; font-weight: 600; color: var(--akzent); } .art.aus { color: var(--rot); } .art ha-icon { --mdc-icon-size: 14px; }
      .hinweis { display: flex; gap: 10px; padding: 11px 12px; border-radius: 10px; background: var(--wash); margin: 10px 0; font-size: 14px; } .hinweis ha-icon { flex: none; color: var(--akzent); } .hinweis.fehler ha-icon { color: var(--rot); }
      .fortschritt { height: 5px; border-radius: 3px; background: var(--wash); overflow: hidden; margin: 0 0 8px; } .fortschritt span { display: block; height: 100%; background: var(--akzent); transition: width .4s; } .mitte { display: flex; justify-content: center; margin: 14px 0; }
      section { border-top: 1px solid var(--rand); padding: 8px 0 14px; margin-top: 10px; } h3 { display: flex; align-items: center; gap: 7px; font-size: 17px; margin: 8px 0 4px; } h4 { font-size: 14px; margin: 14px 0 4px; } .kasten { background: var(--wash); border-radius: 12px; padding: 8px 12px 12px; margin: 8px 0; } .kasten p { margin: 6px 0; }
      section label { display: flex; flex-direction: column; gap: 4px; margin: 8px 0; font-size: 13px; } section label.haken { flex-direction: row; align-items: center; gap: 8px; font-size: 14px; min-height: 36px; margin: 2px 0; cursor: pointer; } .haken-liste { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); column-gap: 12px; }
      .eintrag { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 7px 0; border-bottom: 1px solid var(--rand); } .eintrag span { min-width: 0; } .eintrag small { display: block; color: var(--ink2); overflow-wrap: anywhere; } .eintrag .knopf { flex: none; }
      .reihe { display: flex; gap: 8px; margin: 8px 0; flex-wrap: wrap; align-items: center; } .reihe > input { flex: 1 1 180px; } .reihe label { flex: 1 1 180px; margin: 0; } .reihe.unten { align-items: flex-end; } summary { cursor: pointer; padding: 8px 0; font-size: 14px; }
      .speichert { animation: blinken .9s ease-in-out infinite; } @keyframes blinken { 50% { opacity: .35; } } .gesagt { font-style: normal; font-size: 12px; font-weight: 600; color: var(--success-color, #43a047); }
      .erkl { border-top: 1px solid var(--rand); font-size: 13.5px; } .erkl summary { display: flex; align-items: center; gap: 6px; color: var(--ink2); list-style: none; min-height: 28px; } .erkl summary::-webkit-details-marker { display: none; } .erkl ha-icon { --mdc-icon-size: 17px; } .erkl ul { padding-left: 18px; margin: 4px 0 10px; } .erkl li { margin: 5px 0; } #erkl { margin-top: 16px; } .version { font-size: 11px; color: var(--ink2); }
      @media (max-width: 560px) { .bild { flex-basis: 84px; } ha-card { padding: 12px 10px; } }
      @media (prefers-reduced-motion: reduce) { .speichert { animation: none; opacity: .6; } .fortschritt span { transition: none; } }
    `;
  }
}

/* Zahl der neuen Artikel am Menüpunkt „News“ in der Seitenleiste.
 * Home Assistant hat dafür keine Schnittstelle. Die Zahl hängt deshalb als eigenes Element am Menüpunkt und nutzt die
 * Darstellung (.badge) der Benachrichtigungen. Findet sich der Menüpunkt nicht, passiert nichts. */
const PebsNewsMenue = {
  pfad: "pebs-news",
  anzahl(hass) {
    const id = Object.values(hass.entities || {}).find((e) => e.platform === DOMAIN && e.translation_key === "ungelesen")?.entity_id;
    return Math.max(0, parseInt(hass.states?.[id || `sensor.${DOMAIN}_ungelesen`]?.state, 10) || 0);
  },
  zeigen() {
    const ha = document.querySelector("home-assistant");
    const leiste = ha?.shadowRoot?.querySelector("home-assistant-main")?.shadowRoot?.querySelector("ha-sidebar");
    const punkt = leiste?.shadowRoot?.getElementById(`sidebar-panel-${this.pfad}`);
    if (!punkt || !ha.hass) return;
    const n = this.anzahl(ha.hass), text = n > 999 ? "999+" : String(n);
    // „end“ steht rechts im offenen Menü, „start“ am Symbol, wenn das Menü eingeklappt ist
    for (const platz of ["start", "end"]) {
      let el = punkt.querySelector(`:scope > .pebs-news-zahl[slot="${platz}"]`);
      if (!n) { el?.remove(); continue; }
      if (!el) {
        el = document.createElement("span");
        el.className = "badge pebs-news-zahl";
        el.slot = platz;
        if (platz === "start") {
          el.setAttribute("aria-hidden", "true");
          el.style.cssText = "position:absolute;top:4px;left:26px;font-size:.65em;line-height:1.6;padding:0 4px;";
        }
        punkt.append(el);
      }
      if (el.textContent !== text) { el.textContent = text; el.title = `${text} neue Artikel`; }
    }
  },
  starten() {
    if (window.__pebsNewsMenue) return;
    const los = () => { try { this.zeigen(); } catch (_e) { /* Menü anders aufgebaut: ohne Zahl */ } };
    window.__pebsNewsMenue = setInterval(los, 1500);
    los();
  },
};
PebsNewsMenue.starten();

if (!customElements.get("pebs-news-karte")) {
  customElements.define("pebs-news-karte", PebsNewsKarte);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: "pebs-news-karte", name: "peBs News", description: "Nachrichten zu eigenen Suchwörtern und aus dem Umkreis, zum Lesen im Dashboard und ohne Bezahlartikel" });
}

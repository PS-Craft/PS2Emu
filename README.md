# PS2 Emulator für iPad (Browser)

PS2-Emulator, der komplett im Browser läuft und für das iPad (A16) als Homescreen-App gedacht ist.
Der Emulator-Kern ist [Play!](https://github.com/jpd002/Play-) (BSD-2-Clause), nach WebAssembly kompiliert (Threads, WebGL2).
Das Frontend (`web/`) ist neu geschrieben: Apple-Design, Touch-Controller, Bibliothek, PWA. Es gibt keinen Bundler, nur ES-Module.

Es sind keine Spiele und keine BIOS-Dateien enthalten. Play! braucht kein BIOS, Kompatibilität und Geschwindigkeit sind aber
deutlich geringer als bei nativen Emulatoren.

## Funktionen
- **Bibliothek**: Raster oder Liste mit Covern (generiert, oder eigenes Bild), Suche, Sortierung, Seriennummer-Erkennung aus dem ISO-Image.
  Lange drücken (oder Rechtsklick) öffnet das Menü: Umbenennen, Cover ändern, Löschen. Die Spieldatei wird einmal in den
  App-Speicher (OPFS) kopiert, ohne sie ganz in den Arbeitsspeicher zu laden.
- **Spielen**: ISO, BIN, IMG, CSO, CHD, ISZ und ELF. Spielzeit wird mitgezählt. Der Bildschirm bleibt an (Wake Lock).
- **Steuerung**: Touch-Controller mit echten Analogsticks, Multitouch, frei anordnbar (Layout-Editor, getrennt für Quer- und Hochformat).
  Gamepads über die Gamepad-API (Xbox, DualSense, MFi), Hardware-Tastatur, jeweils mit Tastenbelegung.
- **Pausenmenü** (Menü-Taste, Controller-Menütaste oder Esc): Zustand speichern/laden in 8 Slots mit Vorschaubild, Zurücksetzen,
  Geschwindigkeit 0,5x bis 3x, interne Auflösung 1x bis 4x, Seitenverhältnis, Ton, Touch-Optionen, Screenshot, Problem melden, Beenden.
  Einstellungen gelten global oder nur für ein Spiel.
- **Autosave**: alle N Minuten (Standard 2) und sofort, wenn die App in den Hintergrund geht. Beim nächsten Start des Spiels gibt es „Fortsetzen“.
  Memory Cards und Konfiguration liegen in IndexedDB (`/persist`) und werden bei Pause, Beenden und Hintergrund gesichert.
- **PWA**: Service Worker setzt COOP/COEP (nötig für Threads auf GitHub Pages), cached App und Kern und startet offline.
  Bei einer neuen Version erscheint „Update verfügbar“. Es wird nie mitten im Spiel neu geladen.
- **Sprachen**: Deutsch und Englisch, automatisch nach Systemsprache, umstellbar in den Einstellungen.
- **Diagnose** (siehe unten).

## Auf dem iPad installieren
1. Die Seite auf GitHub Pages in Safari öffnen (Repo-Einstellungen: Pages, Quelle „GitHub Actions“).
2. Teilen, dann **Zum Home-Bildschirm**. Das ist wichtig: Nur installierte Apps sind vor dem automatischen Löschen von Website-Daten
   (Safari entfernt Daten nach rund 7 Tagen ohne Nutzung) einigermaßen geschützt.
3. App starten, mit „+“ ein Disc-Image aus „Dateien“ hinzufügen. Beim ersten Besuch lädt die Seite einmal neu (Service Worker).

## Probleme melden und Diagnose
Wenn etwas schiefgeht, soll es sich beheben lassen, ohne dass Daten heimlich abfließen. Deshalb gibt es keinen Server:
- Die App sammelt lokal ein Protokoll (Kern-Ausgabe, JS-Fehler, `console.error/warn`, fps-Verlauf, Systeminfos wie WebGL-Renderer,
  Isolation, Gerätespeicher). Spieldateien und Inhalte werden nie erfasst.
- Bei Stillstand (15 s lang 0 fps), Kernabbruch oder Skriptfehler im Spiel bietet die App einen Bericht an.
  Manuell: Einstellungen oder Pausenmenü, „Problem melden“.
- Wurde die App während des Spielens ohne Abmeldung beendet (typisch bei Speichermangel auf dem iPad), erkennt sie das beim nächsten Start
  und bietet den Bericht der abgebrochenen Sitzung an.
- Der Bericht zeigt genau, was gesendet wird. Der Spielname ist standardmäßig entfernt (opt-in). Ein Tipp auf „Auf GitHub melden“ öffnet
  ein vorausgefülltes Issue, das du selbst abschickst. Alternativ „Bericht kopieren“.

## Grenzen (ehrlich)
- **Leistung**: Der Kern läuft per WebAssembly ohne JIT-Recompiler. Ob ein Spiel auf dem A16 flüssig läuft, ist nicht getestet.
  Höhere Auflösung und Geschwindigkeit über 100 % können es zusätzlich verlangsamen. Schneller Vorlauf ändert wegen der Audio-Tonhöhe auch den Klang.
- **Getestet** wurde mit Headless-Chromium und einer synthetischen Test-ISO, nicht mit echten Spielen und nicht auf einem echten iPad oder in Safari.
  Grafik, Audio, Memory-Card-Schreiben, Haptik und Gamepads auf iPadOS sind ungeprüft.
- **Haptik**: `navigator.vibrate` gibt es auf iOS nicht. Es wird ein Schalter-Trick versucht (iOS 18+), nicht verifiziert.
- **Speicher**: Safari kann OPFS/IndexedDB räumen. Der Speicherstatus steht in den Einstellungen. Ohne OPFS bleiben Spiele nur bis zum Schließen.
  Sehr große Spiele und Savestates brauchen viel Arbeitsspeicher, iPadOS kann die App dann beenden.
- Save/Load-State blockieren den Hauptthread kurz (bei echten Spielen länger als im Test).
- Auf dem iPhone gibt es keine Vollbild-API, und die Steuerung ist für das iPad ausgelegt.
- Das Menü ist nicht per Gamepad bedienbar (nur Touch, Maus, Tastatur).
- Thumbnails und Screenshots lesen den WebGL-Canvas. Kommt ein leeres Bild, braucht der Kern `preserveDrawingBuffer`.
- Disc-Formate CSO/CHD/ISZ werden vom Kern gelesen, die Seriennummer-Erkennung kennt nur ISO/BIN/IMG.
- Rechtliches: nur selbst erstellte Backups eigener Spiele verwenden.

## Entwickeln
```bash
node tools/serve.mjs 8080      # lokaler Server mit COOP/COEP-Headern
node tools/gen-precache.mjs    # Offline-Dateiliste/Version für coi-sw.js (macht der Pages-Workflow selbst)
tools/build-core.sh            # Play.js/Play.wasm neu bauen (Emscripten nötig, wendet tools/core.patch an)
```
Tests (Playwright/Chromium, `NODE_PATH=$(npm root -g)`):
```bash
node tests/app.e2e.test.mjs    # ganze App: Import, Start, Menü, Autosave, Absturz-Erkennung, Bericht (SHOTS=/dir für Screenshots)
node tests/core.test.mjs       # WASM-Kern: Pause, Save/Load, Speed, Eingabe, Persistenz
node tests/library.test.mjs    node tests/input.test.mjs    node tests/menu.test.mjs
node tests/pwa.test.mjs        node tests/report.test.mjs
```

### Aufbau (`web/`)
| Datei | Aufgabe |
| --- | --- |
| `index.html`, `style.css`, `app.js` | App-Hülle, Verdrahtung aller Module |
| `library.js` | Bibliothek (OPFS, IndexedDB), ISO-Seriennummer, Cover |
| `input.js` | Touch-Controller, Layout-Editor, Gamepad, Tastatur |
| `menu.js`, `states.js` | Pausenmenü, Savestate-Slots, Autosave |
| `diag.js`, `report.js` | Diagnoseprotokoll und Problembericht |
| `i18n.js` | Deutsch/Englisch |
| `coi-sw.js`, `coi-sw-register.js` | Service Worker (COOP/COEP, Offline, Update) |
| `DiscImageDevice.js` | Chunk-Leser für Disc-Images im Kern |
| `Play.js`, `Play.wasm` | Kern (Build aus Play!, Patch in `tools/core.patch`) |

Deployment: Push auf `main`, der Workflow `.github/workflows/pages.yml` erzeugt das Precache-Manifest und veröffentlicht `web/`.

Lizenz: Frontend wie im Repo angegeben. Der Kern Play! steht unter BSD-2-Clause.

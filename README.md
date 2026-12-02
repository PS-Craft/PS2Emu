# PS2 Emulator für iPad (Browser)

PS2-Emulator, der komplett im Browser läuft und für das iPad (A16) als Homescreen-App gedacht ist.
Der Emulator-Kern ist [Play!](https://github.com/jpd002/Play-) (BSD-2-Clause), nach WebAssembly kompiliert (Threads, WebGL2).
Das Frontend (`web/`) ist neu: Apple-Design, Touch-Controller, PWA.

## Benutzen
1. Die Seite auf GitHub Pages in Safari öffnen.
2. Teilen → **Zum Home-Bildschirm**.
3. App starten, ISO/CSO/CHD/ISZ/BIN/ELF aus „Dateien“ auswählen. Es wird kein BIOS benötigt.

Die Seite braucht Cross-Origin-Isolation für Threads. Auf GitHub Pages sorgt dafür `web/coi-sw.js`
(Service Worker, lädt die Seite beim ersten Besuch einmal neu).

## Entwickeln
```bash
node tools/serve.mjs 8080      # lokaler Server mit COOP/COEP-Headern
tools/build-core.sh            # Play.js/Play.wasm neu bauen (Emscripten nötig)
```
Deployment: Push auf `main` → Workflow `.github/workflows/pages.yml` veröffentlicht `web/`.
In den Repo-Einstellungen unter Pages die Quelle auf „GitHub Actions“ stellen.

Eigene Spiele-Dumps sind nicht enthalten.

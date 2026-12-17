# Emulator Elektroniczny

Aplikacja desktopowa dla systemu Windows do projektowania obwodów elektronicznych, symulacji ich działania w czasie rzeczywistym, emulacji mikrokontrolerów **Arduino Uno** oraz **ESP32** i zarządzania własną biblioteką komponentów.

## Główne funkcje
- **Edytor obwodów (SVG)**: siatka 20px, rysowanie kolorowych przewodów z animacją przepływu prądu, Undo/Redo, kopiowanie/wklejanie (`Ctrl+C`/`Ctrl+V`/`Ctrl+D`), zaznaczanie wielu elementów (`Ctrl+klik`), eksport schematu do SVG oraz lista części **BOM (CSV)**.
- **Silnik symulacji MNA (Modified Nodal Analysis)**:
  - Obwody DC i AC (sinusoida 230V / dowolne napięcie i częstotliwość),
  - Stany nieustalone **RC** (kondensatory) i **RL** (cewki),
  - **Transformatory** z izolacją galwaniczną, **mostki prostownicze Graetza**, **diody 1N4007**, **diody Zenera**, **stabilizatory napięcia** (`7805`, `7812`, `AMS1117-3.3`),
  - **Tranzystory**: NPN, PNP, N-MOSFET, P-MOSFET,
  - **Bramki logiczne** (`AND`, `OR`, `NOT`, `NAND`, `XOR`), przekaźniki 5V,
  - Diody LED (z wykrywaniem przeciążenia/przepalenia), diody RGB, wyświetlacze 7-segmentowe, LCD 16×2 I2C, silniki DC, serwomechanizmy SG90, buzzery z dźwiękiem Web Audio API.
- **Wirtualne przyrządy pomiarowe**: stawiany na schemacie **Multimetr cyfrowy** (`V` / `mA`), 4-kanałowy **Oscyloskop U(t)** (z obsługą przebiegów dwubiegunowych AC) oraz nakładka napięć na pinach.
- **Emulator mikrokontrolerów Arduino Uno & ESP32**: wbudowany edytor C++ (CodeMirror 6) z walidacją składni, lokalnym interpreterem (zero zewnętrznych kompilatorów), monitorem szeregowym (`Serial`), podglądem pinów GPIO i zmiennych globalnych na żywo. Interpreter rozumie typowe szkice: `#define`, deklaracje `Servo` / `LiquidCrystal_I2C`, typy `uint8_t`…, rzutowania, dzielenie całkowite i formatowanie `Serial.print` jak w Arduino.
- **Biblioteka Komponentów**: wizualny kreator własnych elementów (piny, wymiary, kolor, model elektryczny), zapis na dysku oraz import/eksport JSON.

## Uruchomienie i budowanie
```bash
npm install
npm run dev        # tryb deweloperski (Electron + Vite)
npm test           # testy jednostkowe (Vitest)
npm run typecheck  # kontrola typów TypeScript
npm run dist       # budowanie pliku release/EmulatorElektroniczny.exe
```

Pojedynczy plik testów: `npx vitest run tests/mcuInterpreter.test.ts`.

## Dla agentów AI
- `CLAUDE.md` — architektura i polecenia dla Claude Code.
- `AGENTS.md` — mapa katalogów, checklista dodawania komponentu, zasady techniczne.
- `docs/orkiestracja.md` — współpraca Claude Code z Antigravity CLI (Gemini); plany i stan zadań w `docs/plany/`.

Repozytorium: https://github.com/viktorpykacz/EmulatorElektroniczny

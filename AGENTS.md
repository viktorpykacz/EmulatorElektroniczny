# AGENTS.md — Przewodnik dla agentów AI (Emulator Elektroniczny)

Ten plik opisuje architekturę, konwencje, kluczowe moduły oraz zasady rozwijania aplikacji **Emulator Elektroniczny**.

## 1. Stos technologiczny i komendy
- **Desktop**: Electron 33 (`electron/main.ts`, `electron/preload.ts`), pakowanie `.exe` przez `electron-builder`.
- **Frontend**: React 19 + TypeScript (strict) + Vite 6 + Tailwind CSS 3 + Zustand 5 + CodeMirror 6 + Lucide React.
- **Testy**: Vitest (`tests/`).
- **Język UI**: W całości **język polski** (etykiety, komunikaty błędów, diagnostyka, opisy komponentów).

### Najważniejsze polecenia (Windows PowerShell)
> Uwaga: w starszym Windows PowerShell 5.1 zamiast `&&` używaj `; if ($LASTEXITCODE -eq 0) { ... }`.
- `npm run dev` — uruchamia Vite + okno Electrona w trybie deweloperskim.
- `npm run typecheck` — sprawdza typy TypeScript zarówno dla `src/` (`tsconfig.json`), jak i `electron/` (`tsconfig.electron.json`).
- `npm test` — uruchamia wszystkie testy jednostkowe Vitest.
- `npx vitest run tests/mcuInterpreter.test.ts` — jeden plik testów; `npx vitest run -t "fragment nazwy"` — wybrane testy.
- `npm run build` — buduje `dist-electron/` oraz `dist/`.
- `npm run dist` — buduje gotowy plik wykonywalny `release/EmulatorElektroniczny.exe` (wersja portable) oraz `release/win-unpacked/EmulatorElektroniczny.exe`.

---

## 2. Mapa katalogów
```text
electron/
  main.ts                  # Proces główny Electron, IPC zapisu projektów (.elec.json) i biblioteki komponentów (userData)
  preload.ts               # Bezpieczny contextBridge (window.electronAPI)
src/
  types/electronics.ts     # Wszystkie interfejsy (ComponentDefinition, PlacedComponent, Wire, SimulationSnapshot, itd.)
  data/
    defaultComponents.ts   # Definicje wszystkich wbudowanych komponentów elektronicznych (siatka 20px!)
    exampleProjects.ts     # Gotowe projekty demonstracyjne (menu "Przykłady")
  engine/
    circuitSolver.ts       # Solver MNA (Modified Nodal Analysis) + stany nieustalone RC/RL + modele nieliniowe
    simulationLoop.ts      # Pętla symulacji: łączy VM mikrokontrolerów, podkroki AC/RC/RL oraz Web Audio
    audioEngine.ts         # Syntezator Web Audio API dla buzzera i funkcji tone()
    mcu/
      boards.ts            # Specyfikacje płytek Arduino Uno (5V, 10-bit ADC) i ESP32 (3.3V, 12-bit ADC)
      lexer.ts             # Tokenizer C++/Arduino (obsługuje #define, komentarze, literały hex/bin)
      parser.ts            # Parser rekurencyjny AST (deklaracje obiektów Servo/LiquidCrystal_I2C, uint8_t…, rzutowania, int a, b;)
      interpreter.ts       # Generatorowy interpreter krokowy (nieblokujące delay(), millis(), Serial, Servo, LCD, tone; semantyka typów C)
  store/
    circuitStore.ts        # Stan schematu, przewody, Undo/Redo, zaznaczanie grupowe, kopiuj/wklej, nakładka napięć
    libraryStore.ts        # Biblioteka komponentów (wbudowane + własne CRUD + import/eksport JSON)
    simulationStore.ts     # Stan uruchomionej symulacji, sondy i historia oscyloskopu, logi Serial, wyciszenie dźwięku
  components/
    TopNavBar.tsx          # Poziomy pasek nawigacyjny na samej górze
    canvas/                # CircuitCanvas.tsx (płótno SVG), ComponentRenderer.tsx (symbole SVG wszystkich elementów)
    panels/                # ComponentPalette, InspectorPanel, SerialMonitorPanel (z Oscyloskopem), BomModal
    mcu/                   # CodeEditorView.tsx (CodeMirror 6 + monitor GPIO + podgląd zmiennych globalnych)
    library/               # LibraryManagerView.tsx + ComponentCreatorModal.tsx
  utils/geometry.ts        # Przyciąganie do siatki, pozycje pinów po obrocie
tests/
  circuitSolver.test.ts    # Testy fizyki MNA (prawo Ohma, LED, silnik DC, tranzystory, RC, RL, zasilacz 230V→5V) + symulacja wszystkich projektów przykładowych
  mcuInterpreter.test.ts   # Testy interpretera Arduino Uno i ESP32 (w tym semantyka C i formatowanie Serial.print)
  libraryStore.test.ts     # Testy CRUD i serializacji biblioteki komponentów
docs/
  orkiestracja.md          # Zasady współpracy Claude Code (prowadzący) i Antigravity CLI / Gemini (wykonawca)
  plany/                   # Plany etapów: jedyne miejsce ze stanem zadań ([ ] / [~] / [?] / [x])
tools/
  zlec-gemini.mjs          # Zlecenie zadania dla agy w osobnym git worktree (sprawdza pliki, typy, testy)
  agy/zasady-zlecenia.md   # Zasady dopisywane do każdego zlecenia
  zlecenia/                # Opisy zleceń (<id>.md)
```

---

## 3. Jak dodać nowy komponent elektroniczny (Checklista)
Każdy nowy komponent wbudowany powinien przejść przez te kroki:
1. **Typy** (`src/types/electronics.ts`): dodaj nowy `ElectricalModelType`, wpis w `MODEL_TYPE_LABELS` oraz ewentualne pola w `ComponentProperties` i `ComponentSimState`.
2. **Definicja** (`src/data/defaultComponents.ts`): dodaj obiekt w `DEFAULT_COMPONENTS`. **Zasada siatki**: `width`, `height` oraz współrzędne wszystkich pinów (`x`, `y`) MUSZĄ być wielokrotnościami `20` px (`GRID_SIZE = 20`).
3. **Fizyka MNA** (`src/engine/circuitSolver.ts`):
   - Elementy liniowe dodawaj do tablicy `resistors` lub `vSources`.
   - Elementy nieliniowe (diody, tranzystory, przekaźniki, stabilizatory, bramki) przechowuj w mapie stanu i aktualizuj w pętli zbieżności (`maxIterations = 14`).
   - Elementy ze stanem czasowym (jak `capacitor` / `inductor`) wykorzystują metodę *Backward Euler* i przekazują stan przez `TransientContext` oraz `SimulationEngine` (`src/engine/simulationLoop.ts`).
4. **Wygląd SVG** (`src/components/canvas/ComponentRenderer.tsx`): dodaj dedykowany `case` w `renderBody()`.
5. **Inspektor i Kreator**: dodaj pola edycji parametrów w `src/components/panels/InspectorPanel.tsx` oraz dopisz model do `CREATABLE_MODELS` w `src/components/library/ComponentCreatorModal.tsx`.
6. **Testy**: dopisz test w `tests/circuitSolver.test.ts` i uruchom `npm run typecheck`, `npm test`, a na koniec `npm run dist`.

---

## 4. Ważne zasady techniczne
- **Pakowanie Windows (`package.json`)**: zostaw `"signAndEditExecutable": false` w sekcji `build.win` — zapobiega to błędom uprawnień symlinków `winCodeSign` w systemie Windows bez trybu deweloperskiego.
- **Otwarty przełącznik w MNA**: gdy przełącznik jest otwarty (`!props.closed`), NIE dodajemy rezystora upływowego, aby nie tworzyć fałszywych dzielników napięcia z bazami tranzystorów.
- **Izolowane uzwojenia AC**: `ac_source` dodaje miękką referencję `1e6 Ω` do masy od przewodu `N`, co gwarantuje stabilność numeryczną przy transformatorach z izolacją galwaniczną.
- **Napięcia dokładne vs wyświetlane**: `pinVoltages` z solvera są zaokrąglone do 1 mV (do wyświetlania). Prądy komponentów i stan kondensatorów liczymy z niezaokrąglonych napięć węzłów (`exactPinVoltages`) — inaczej przełącznik 0,05 Ω pokazuje prąd skwantowany do 20 mA.
- **Interpreter MCU — semantyka C**: zmienne pamiętają zadeklarowany typ (`Scope.define(name, value, type)`); przy zapisie liczby całkowite obcinają ułamek i zawijają się na szerokości typu (`int` ma 16 bitów na Uno i 32 na ESP32 — `McuBoardSpec.intBits`; `long` 32, `byte` 8), `bool` to `true/false`. Zawijanie dzieje się przy zapisie do zmiennej, nie w środku wyrażenia. `/` jest dzieleniem całkowitym, chyba że któryś operand jest statycznie zmiennoprzecinkowy (`isFloatExpr`). `Serial.print`/`lcd.print` formatują jak Arduino (float z 2 miejscami, `HEX`/`BIN`/`OCT`/`DEC`, `char` jako znak).
- **API Electrona**: typ `ElectronAPI` jest zadeklarowany dwa razy (`electron/preload.ts` i `src/types/electronics.ts`) — zmieniaj oba. Błędy plików wracają jako `{ error }`, a nie odrzucona obietnica. Każde wywołanie ma wariant przeglądarkowy (bez `window.electronAPI`).
- **PostCSS**: konfiguracja to `postcss.config.mjs` (`package.json` nie ma `"type": "module"`, bo proces główny Electrona jest kompilowany do CommonJS).

---

## 5. Współpraca z Gemini (Antigravity CLI)
Claude Code prowadzi pracę; dobrze opisane zadania (testy, czyste moduły, powtarzalne zmiany według wzoru) zleca przez:
```
node tools/zlec-gemini.mjs --zadanie <id> --opis tools/zlecenia/<id>.md --pliki "<dozwolone pliki>"
```
Wykonawca pracuje w osobnym worktree na gałęzi `agy/<id>`, skrypt sam sprawdza listę zmienionych plików, `npm run typecheck` i testy, i robi commit na tej gałęzi. Na `main` scala tylko Claude po przeczytaniu `git diff main...agy/<id>`. Pliki wspólne dla całej aplikacji (typy, solver, pętla symulacji, store'y, Electron, konfiguracja, instrukcje agentów) zmienia tylko Claude. Szczegóły: `docs/orkiestracja.md`, stan zadań: `docs/plany/`.

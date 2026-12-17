# Plan: poprawki po przeglądzie (2026-12-17)

Stany: `[ ]` do zrobienia, `[~]` w trakcie (gałąź), `[?]` czeka na odbiór, `[x]` przyjęte na `main`. Wykonawca: **C** = Claude, **G** = Gemini (`tools/zlec-gemini.mjs`, zasady w `docs/orkiestracja.md`).

## Etap A: błędy znalezione w przeglądzie

| # | Stan | Wyk. | Zadanie | Pliki |
|---|---|---|---|---|
| A1 | [x] | C | Interpreter nie parsował deklaracji obiektów bibliotek (`Servo myServo;`, `LiquidCrystal_I2C lcd(0x27,16,2);`), typów `uint8_t`/`int16_t`/…, rzutowań `(int)x` ani deklaracji `int a, b;`. | `src/engine/mcu/parser.ts`, `src/engine/mcu/interpreter.ts` |
| A2 | [x] | C | Semantyka C: `7/2` dawało `3.5`, zmienne `int`/`byte` trzymały ułamki (teraz obcinanie i zawijanie 8/16-bit), `bool` jako 0/1. | `src/engine/mcu/interpreter.ts` |
| A3 | [x] | C | `Serial.print`/`lcd.print`: float z 2 miejscami (`print(x, n)`), `HEX`/`BIN`/`OCT`/`DEC`, `char` jako znak, `bool` jako 1/0. | `src/engine/mcu/interpreter.ts` |
| A4 | [x] | C | `continue` w `switch` wewnątrz pętli nie przerywał iteracji; `tone(pin, f, czas)` nigdy się nie wyłączał. | `src/engine/mcu/interpreter.ts` |
| A5 | [x] | C | Solver liczył prądy i stan kondensatorów z napięć zaokrąglonych do 1 mV (przełącznik 0,05 Ω pokazywał 20 mA lub 0 mA zamiast prądu obwodu). | `src/engine/circuitSolver.ts` |
| A6 | [x] | C | Błąd zapisu/odczytu pliku w Electronie kończył się cichym odrzuceniem obietnicy; teraz komunikat dla użytkownika. Ostrzeżenie PostCSS o typie modułu (plik → `postcss.config.mjs`). | `electron/main.ts`, `electron/preload.ts`, `src/types/electronics.ts`, `TopNavBar.tsx`, `LibraryManagerView.tsx` |
| A8 | [x] | C | `<<=` i `>>=` były dzielone na `<<` + `=` (błąd składni w szkicu); wykryte przez testy B1. | `lexer.ts`, `parser.ts`, `interpreter.ts`, testy |
| A7 | [x] | C | Testy regresyjne: wszystkie projekty przykładowe symulują się bez NaN i błędów; nowe przypadki interpretera. | `tests/circuitSolver.test.ts`, `tests/mcuInterpreter.test.ts` |

## Etap B: dalsze usprawnienia

| # | Stan | Wyk. | Zadanie | Pliki |
|---|---|---|---|---|
| B1 | [x] | G | **Testy lexera i parsera** (dziś testowane tylko pośrednio przez interpreter). Opis: `tools/zlecenia/B1.md`. | `tests/lexer.test.ts`, `tests/parser.test.ts` |
| B2 | [x] | C | Prądy w stanie komponentów: mostek Graetza, stabilizator i transformator pokazywały 0 mA. Przyczyna kondensatora „rozładowującego się” zbyt słabo: stabilizator nie pobierał z wejścia prądu obciążenia. Teraz `IN` pobiera prąd wyjściowy, a raportowane prądy spełniają prawo Kirchhoffa (test). | `src/engine/circuitSolver.ts`, testy |
| B3 | [x] | C | Brakujące API Arduino w interpreterze: `Serial.parseInt/parseFloat/readStringUntil/peek/write`, metody `String` (`indexOf`, `substring`, `charAt`, `equals`, `trim`/`toUpperCase`/`replace` w miejscu…). Opis: `tools/zlecenia/B3.md`. Zrobił Claude: skrypt odmówił zlecenia (limit Gemini 9% < 15%). | `src/engine/mcu/interpreter.ts`, `tests/mcuInterpreter.test.ts` |
| B4 | [x] | C | 16-bitowy `int` na Arduino Uno (decyzja użytkownika: emulować; przepełnienie przy 32767 jak w sprzęcie), 32-bitowy na ESP32; `long` zawija się na 32 bitach. Szerokość w `McuBoardSpec.intBits`. | `src/engine/mcu/interpreter.ts`, `boards.ts` |
| B5 | [x] | C | Pakiet JS ma ponad 500 kB (CodeMirror): leniwe ładowanie widoku `Kod MCU` (główny pakiet 978 → 440 kB). | `src/App.tsx` |

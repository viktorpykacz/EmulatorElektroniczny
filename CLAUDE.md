# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Emulator Elektroniczny: a Windows desktop app (Electron 33 + React 19 + TypeScript strict + Vite 6 + Tailwind 3 + Zustand 5 + CodeMirror 6) for drawing circuits, simulating them in real time (MNA solver) and emulating Arduino Uno / ESP32 sketches with a built-in C++ interpreter (no external compiler). **All user-facing text (labels, errors, diagnostics, component descriptions) is Polish**; keep new text Polish. `AGENTS.md` is the Polish guide for other agents (directory map, new-component checklist): keep it consistent when conventions change. GitHub: `viktorpykacz/EmulatorElektroniczny`.

## Commands

```powershell
npm run dev                 # builds electron/ then runs Vite (:5173, strictPort) + Electron
npm run typecheck           # tsc for src/+tests (tsconfig.json) AND electron/ (tsconfig.electron.json)
npm test                    # vitest run (tests/*.test.ts)
npx vitest run tests/mcuInterpreter.test.ts      # one file
npx vitest run -t "integer division"            # tests whose name matches
npm run build               # dist-electron/ (tsc, CommonJS) + dist/ (vite)
npm run dist                # release/EmulatorElektroniczny.exe (portable) + release/win-unpacked/
```

No linter/formatter is configured. Windows PowerShell 5.1 has no `&&`: use `; if ($LASTEXITCODE -eq 0) { ... }`. Keep `"signAndEditExecutable": false` in `package.json` `build.win` (avoids winCodeSign symlink permission errors without Developer Mode). `postcss.config.mjs` must stay `.mjs` (package.json has no `"type": "module"`; the Electron main process compiles to CommonJS).

## Working with Antigravity CLI (Gemini)
Claude leads; well-specified tasks (new tests, a pure module such as lexer/parser features, a new component's SVG/Inspector fields following an existing pattern, reading large files) can be delegated with `node tools/zlec-gemini.mjs --zadanie <id> --opis tools/zlecenia/<id>.md --pliki "<allowed files>"`. It runs `agy` in its own worktree (`%USERPROFILE%\.agy-worktrees\EmulatorElektroniczny\<id>`) on branch `agy/<id>`, runs `npm ci` there first (no network in the agy sandbox), then itself checks the changed files against the list, runs `npm run typecheck` and Vitest (parsed from its JSON report) and commits on that branch. Worktrees see only committed code, so commit before delegating. Only Claude merges to `main`, after reading `git diff main...agy/<id>`; clean up with `--zadanie <id> --sprzataj`. The script refuses to delegate agent instructions, `docs/plany/`, `tools/`, config files, `electron/`, `src/types/electronics.ts`, `src/engine/circuitSolver.ts`, `src/engine/simulationLoop.ts`, `src/store/`, `App.tsx`/`main.tsx`. Task state lives in `docs/plany/` (`[ ]`/`[~]`/`[?]`/`[x]`). Rules: `docs/orkiestracja.md`; executor rules appended to every brief: `tools/agy/zasady-zlecenia.md`.

## Architecture

**Simulation frame (the main data flow).** `simulationStore.start()` builds a `SimulationEngine` and drives it with `requestAnimationFrame`; each frame `engine.tick(dt, speed, components, wires, defsMap)` reads the *current* `circuitStore` and `libraryStore` state (editing during a run takes effect immediately) and returns a `SimulationSnapshot` that the canvas, inspector, serial monitor and oscilloscope render. Inside `tick` (`src/engine/simulationLoop.ts`):
1. every MCU VM runs `step(timeMs, 1500)` (an op budget per frame);
2. `solveCircuit` runs once, or 5 sub-steps when an `ac_source` exists, carrying `capacitorVoltages` / `inductorCurrents` between calls (Backward Euler state lives in the engine, not the solver);
3. the buzzer frequency goes to the Web Audio singleton `audioEngine`;
4. solved pin voltages are written back into the VMs (`setPinVoltage`) — so `digitalRead`/`analogRead` see the circuit with one frame of latency.

**Solver (`solveCircuit`, pure function, `src/engine/circuitSolver.ts`).** Wires merge pins into nets with a union-find keyed `"<componentId>:<pinId>"`; nets become MNA nodes (node 0 = ground). Linear parts are stamped as `resistors` / `vSources`; nonlinear ones (diodes/LED, BJT, MOSFET, relays, regulators, bridge, logic gates) keep a state map and are re-evaluated in a fixed-point loop (`maxIterations = 14`). MCU pins in `OUTPUT` mode become a source of `duty × logicVoltage` through a small output impedance; `INPUT` pins are 10 MΩ to ground, `INPUT_PULLUP` a pull-up. Results: `pinVoltages` (rounded to 1 mV, for display), per-component `componentStates` (current, brightness, rpm, LCD lines, MCU pin modes/variables…) and `diagnostics` (Polish messages, e.g. LED burn-out). Currents and transient state must be computed from the unrounded node voltages. A `voltage_regulator` is a Norton source at `OUT` plus a current source `IN → GND` equal to its output current (`regulatorIout`, iterated with the other nonlinear states), so the filter capacitor sees the load; transformer currents come from the MNA branch variables. An open switch adds no leakage resistor (would form false dividers with transistor bases); `ac_source` adds a soft 1 MΩ reference from `N` to ground so galvanically isolated transformer windings stay solvable.

**MCU emulation (`src/engine/mcu/`).** `lexer.ts` (with `#define` substitution, `#include` dropped) → `parser.ts` (recursive descent to an AST; `IDENT IDENT` is treated as a declaration, so `uint8_t x`, `Servo s`, `LiquidCrystal_I2C lcd(0x27,16,2)` work; C casts; `int a, b;` → `DeclGroup`) → `interpreter.ts`, a **generator-based** stepper: every statement yields, `delay()` yields `{type:'delay'}` so the VM sleeps until `wakeUpTimeMs` without blocking the UI. Variables carry their declared type in `Scope` and are coerced on store (int truncation, 8/16-bit wrap, bool); `/` is integer division unless either operand is statically float (`isFloatExpr`); `Serial.print`/`lcd.print` follow Arduino formatting (float → 2 decimals, `HEX`/`BIN`…). Serial input is a char queue (`serialInputQueue`) read without blocking (`parseInt`, `readStringUntil`…); `String` methods live in `callStringMethod`, and mutating ones (`trim`, `toUpperCase`, `replace`) write back to the variable. Library objects are recognised by declared type (`Servo`, `LiquidCrystal*`), falling back to names (`lcd`, `*servo*`). Board differences (logic voltage 5 V vs 3.3 V, ADC 10-bit vs 12-bit, pin aliases like `A0`/`LED_BUILTIN`) live only in `boards.ts`; a component is an MCU iff `getBoardSpec(modelType)` returns a spec, and its pins map to GPIO numbers via `pin.gpio`. Hardware effects (pin modes/outputs, PWM duty 0..1, tones, servo angles, LCD lines) are plain data in `vm.hw`, which the solver reads.

**Components are data.** A `ComponentDefinition` (`src/types/electronics.ts`) has a `modelType` that selects behaviour in the solver and the SVG in `ComponentRenderer.tsx`; `defaultProps` are merged under each `PlacedComponent.props`. Built-ins are in `src/data/defaultComponents.ts`; custom ones are created in the library UI and reuse existing `modelType`s. Adding a new behaviour touches types → definition → solver → renderer → Inspector + `CREATABLE_MODELS` → tests (checklist in `AGENTS.md` §3). Grid is 20 px: component `width`/`height` and pin `x`/`y` must be multiples of 20.

**State and persistence.** `circuitStore` holds the schematic (components, wires, selection, clipboard, undo/redo history, active view, project name) and (de)serializes projects; `libraryStore` merges built-in and custom definitions (`getDefinitionsMap()`), and persists custom ones via `window.electronAPI` (`userData/custom-components.json`) or `localStorage` when running in a plain browser. Every Electron call has a browser fallback (download link / file input), so the renderer also runs under `npm run dev:vite` alone. IPC: `electron/main.ts` handlers `project:save|open`, `library:load|save|export|import`, exposed by `preload.ts` (context isolation, no node integration); file errors come back as `{ error }` rather than a rejected promise. The `ElectronAPI` type is declared twice (`electron/preload.ts` and `src/types/electronics.ts`) — change both.

**Renderer bundle.** `CodeEditorView` (CodeMirror, about half of the JS) is `React.lazy`-loaded in `App.tsx` when the "Kod MCU" view opens; keep other imports of it out of the eagerly loaded tree or the split is lost.

**Examples.** `src/data/exampleProjects.ts` are full `CircuitProject`s shown in the "Przykłady" menu; `tests/circuitSolver.test.ts` simulates every example for 120 frames and fails on NaN voltages or error diagnostics, so a new example is automatically regression-tested.

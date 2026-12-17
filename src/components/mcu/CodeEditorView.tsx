import React, { useMemo } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { cpp } from '@codemirror/lang-cpp';
import { oneDark } from '@codemirror/theme-one-dark';
import { AlertCircle, CheckCircle2, Cpu, Play, Plus, RotateCcw } from 'lucide-react';
import { parseArduinoCode } from '../../engine/mcu/parser';
import { useCircuitStore } from '../../store/circuitStore';
import { useLibraryStore } from '../../store/libraryStore';
import { useSimulationStore } from '../../store/simulationStore';

const CODE_TEMPLATES: { name: string; code: string }[] = [
  {
    name: 'Blink LED (Pin 13 / GPIO 2)',
    code: `const int LED_PIN = LED_BUILTIN;

void setup() {
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("Start Blink!");
}

void loop() {
  digitalWrite(LED_PIN, HIGH);
  Serial.println("HIGH");
  delay(500);
  digitalWrite(LED_PIN, LOW);
  Serial.println("LOW");
  delay(500);
}
`,
  },
  {
    name: 'Płynne ściemnianie PWM (Fade)',
    code: `const int PWM_PIN = 9; // Dla ESP32 zmień np. na 18

void setup() {
  pinMode(PWM_PIN, OUTPUT);
  Serial.begin(115200);
}

void loop() {
  for (int i = 0; i <= 255; i += 15) {
    analogWrite(PWM_PIN, i);
    delay(60);
  }
  for (int i = 255; i >= 0; i -= 15) {
    analogWrite(PWM_PIN, i);
    delay(60);
  }
}
`,
  },
  {
    name: 'Odczyt potencjometru -> PWM',
    code: `const int POT_PIN = A0; // Dla ESP32 użyj np. 32
const int OUT_PIN = 9;  // Dla ESP32 użyj np. 18

void setup() {
  pinMode(POT_PIN, INPUT);
  pinMode(OUT_PIN, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int val = analogRead(POT_PIN);
  int pwm = map(val, 0, 1023, 0, 255);
  analogWrite(OUT_PIN, pwm);
  Serial.print("ADC=");
  Serial.print(val);
  Serial.print(" PWM=");
  Serial.println(pwm);
  delay(200);
}
`,
  },
  {
    name: 'LCD 16×2 + Serwo SG90 + Buzzer',
    code: `int angle = 0;

void setup() {
  servo.attach(9);
  lcd.init();
  lcd.clear();
  Serial.begin(9600);
}

void loop() {
  angle = (angle + 45) % 181;
  servo.write(angle);
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Serwo SG90:");
  lcd.setCursor(0, 1);
  lcd.print("Kat = " + String(angle) + " deg");
  tone(8, 440 + angle * 3);
  delay(200);
  noTone(8);
  delay(600);
}
`,
  },
];

export const CodeEditorView: React.FC = () => {
  const {
    components,
    activeMcuId,
    setActiveMcuId,
    updateComponentCode,
    addPlacedComponent,
  } = useCircuitStore();

  const definitionsMap = useLibraryStore((s) => s.getDefinitionsMap)();
  const { running, snapshot, start, stop } = useSimulationStore();

  const mcuComponents = useMemo(
    () =>
      components.filter((c) => {
        const def = definitionsMap[c.definitionId];
        return def && (def.modelType === 'mcu_arduino_uno' || def.modelType === 'mcu_esp32');
      }),
    [components, definitionsMap]
  );

  const selectedMcu =
    mcuComponents.find((c) => c.id === activeMcuId) ?? mcuComponents[0] ?? null;
  const selectedDef = selectedMcu ? definitionsMap[selectedMcu.definitionId] : undefined;
  const code = selectedMcu ? selectedMcu.code ?? selectedDef?.defaultCode ?? '' : '';

  const syntaxStatus = useMemo(() => {
    if (!selectedMcu) return null;
    try {
      parseArduinoCode(code);
      return { ok: true, message: 'Składnia poprawna' };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : String(err),
      };
    }
  }, [selectedMcu, code]);

  const handleRestartSimulation = () => {
    if (running) stop();
    start();
  };

  if (mcuComponents.length === 0) {
    const unoDef = definitionsMap['arduino_uno'];
    const espDef = definitionsMap['esp32_devkit'];
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-[#0d1117] p-8 text-center">
        <Cpu className="w-12 h-12 text-slate-600 mb-3" />
        <h2 className="text-base font-semibold text-slate-200">
          Brak mikrokontrolera na schemacie
        </h2>
        <p className="text-xs text-slate-400 mt-1 max-w-md">
          Dodaj płytkę Arduino Uno lub ESP32 na obszar roboczy, aby móc napisać program w języku
          Arduino C++ i uruchomić jego emulację.
        </p>
        <div className="flex items-center gap-3 mt-5">
          {unoDef && (
            <button
              onClick={() => addPlacedComponent(unoDef, 200, 180)}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-700 hover:bg-cyan-600 text-white text-xs font-semibold transition"
            >
              <Plus className="w-4 h-4" />
              <span>Dodaj Arduino Uno</span>
            </button>
          )}
          {espDef && (
            <button
              onClick={() => addPlacedComponent(espDef, 200, 180)}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold transition"
            >
              <Plus className="w-4 h-4" />
              <span>Dodaj ESP32 DevKit</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  const simState = selectedMcu && running ? snapshot.componentStates[selectedMcu.id] : undefined;

  return (
    <div className="flex-1 flex min-h-0 bg-[#0d1117]">
      {/* Left MCU selector */}
      <aside className="w-56 bg-[#161b22] border-r border-[#30363d] p-3 flex flex-col gap-2 shrink-0">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-1">
          Mikrokontrolery w obwodzie
        </div>
        {mcuComponents.map((mcu) => {
          const def = definitionsMap[mcu.definitionId];
          const isSelected = selectedMcu?.id === mcu.id;
          return (
            <button
              key={mcu.id}
              onClick={() => setActiveMcuId(mcu.id)}
              className={`w-full text-left p-2.5 rounded-lg border transition ${
                isSelected
                  ? 'bg-blue-600/20 border-blue-500/60 text-white'
                  : 'bg-[#0d1117] border-[#30363d] text-slate-300 hover:bg-[#1f2630]'
              }`}
            >
              <div className="text-xs font-semibold truncate">{mcu.label}</div>
              <div className="text-[10px] text-slate-400">{def?.name}</div>
            </button>
          );
        })}

        <div className="mt-4 pt-3 border-t border-[#30363d]">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-1 mb-2">
            Szablony kodu
          </div>
          <div className="space-y-1.5">
            {CODE_TEMPLATES.map((tpl) => (
              <button
                key={tpl.name}
                onClick={() => selectedMcu && updateComponentCode(selectedMcu.id, tpl.code)}
                className="w-full text-left px-2.5 py-1.5 rounded bg-[#0d1117] hover:bg-[#1f2630] border border-[#30363d] text-[11px] text-slate-300 transition"
              >
                {tpl.name}
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* Center Code Editor */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="h-11 px-4 bg-[#161b22] border-b border-[#30363d] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-xs font-semibold text-slate-200 truncate">
              {selectedMcu?.label} ({selectedDef?.name})
            </span>
            {syntaxStatus && (
              <div
                className={`flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] ${
                  syntaxStatus.ok
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'bg-rose-500/15 text-rose-300 border border-rose-500/40'
                }`}
              >
                {syntaxStatus.ok ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate max-w-md">{syntaxStatus.message}</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() =>
                selectedMcu && selectedDef?.defaultCode && updateComponentCode(selectedMcu.id, selectedDef.defaultCode)
              }
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#1f2630] hover:bg-[#2b3441] text-slate-300 text-xs transition"
              title="Przywróć domyślny kod"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Domyślny</span>
            </button>
            <button
              onClick={handleRestartSimulation}
              disabled={!syntaxStatus?.ok}
              className="flex items-center gap-1.5 px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold transition"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{running ? 'Wgraj i restartuj' : 'Wgraj i uruchom'}</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto text-sm">
          <CodeMirror
            value={code}
            height="100%"
            theme={oneDark}
            extensions={[cpp()]}
            onChange={(val) => selectedMcu && updateComponentCode(selectedMcu.id, val)}
            className="h-full"
          />
        </div>
      </div>

      {/* Right Live GPIO Pin Monitor & Global Variables */}
      <aside className="w-64 bg-[#161b22] border-l border-[#30363d] p-3 flex flex-col gap-3 shrink-0 overflow-hidden">
        <div className="flex-1 flex flex-col min-h-0">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
            Stan pinów GPIO (na żywo)
          </div>
          {!running ? (
            <div className="text-xs text-slate-500 bg-[#0d1117] p-3 rounded-lg border border-[#30363d]">
              Uruchom symulację, aby podglądać tryby (INPUT/OUTPUT), PWM i napięcia na pinach mikrokontrolera.
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto space-y-1 font-mono text-[11px]">
              {selectedDef?.pins
                .filter((p) => p.gpio !== undefined)
                .map((pin) => {
                  const mode = simState?.mcuPinModes?.[pin.id] ?? 'INPUT';
                  const duty = simState?.mcuPinOutputs?.[pin.id] ?? 0;
                  const v = simState?.pinVoltages?.[pin.id] ?? 0;
                  return (
                    <div
                      key={pin.id}
                      className="flex items-center justify-between px-2 py-1 rounded bg-[#0d1117] border border-[#30363d]/70"
                    >
                      <span className="text-slate-200 font-semibold">{pin.id}</span>
                      <span
                        className={`text-[10px] px-1 rounded ${
                          mode === 'OUTPUT'
                            ? 'bg-blue-500/20 text-blue-300'
                            : 'bg-slate-700/60 text-slate-400'
                        }`}
                      >
                        {mode === 'OUTPUT' ? `OUT ${Math.round(duty * 100)}%` : 'IN'}
                      </span>
                      <span className={v > 1.5 ? 'text-emerald-400' : 'text-slate-500'}>
                        {v.toFixed(1)}V
                      </span>
                    </div>
                  );
                })}
            </div>
          )}
        </div>

        {/* Live Global Variables Inspector */}
        <div className="border-t border-[#30363d] pt-2.5 max-h-44 flex flex-col shrink-0">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
            Zmienne programu (na żywo)
          </div>
          {!running || !simState?.mcuVariables || Object.keys(simState.mcuVariables).length === 0 ? (
            <div className="text-[11px] text-slate-500 bg-[#0d1117] p-2 rounded border border-[#30363d]">
              {running ? 'Brak zmiennych globalnych.' : 'Uruchom symulację, aby śledzić zmienne.'}
            </div>
          ) : (
            <div className="overflow-y-auto space-y-1 font-mono text-[11px]">
              {Object.entries(simState.mcuVariables).map(([name, val]) => (
                <div
                  key={name}
                  className="flex items-center justify-between px-2 py-1 rounded bg-[#0d1117] border border-[#30363d]/70"
                >
                  <span className="text-amber-300 truncate">{name}</span>
                  <span className="text-cyan-300 truncate ml-2">{val}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};

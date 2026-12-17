import React from 'react';
import { Activity, Code2, RotateCw, Sliders, Trash2, Zap } from 'lucide-react';
import { useCircuitStore } from '../../store/circuitStore';
import { useLibraryStore } from '../../store/libraryStore';
import { useSimulationStore } from '../../store/simulationStore';

const LED_COLORS = [
  { name: 'Czerwona', color: '#ef4444', vf: 2.0 },
  { name: 'Zielona', color: '#22c55e', vf: 2.1 },
  { name: 'Niebieska', color: '#3b82f6', vf: 3.0 },
  { name: 'Żółta', color: '#eab308', vf: 2.0 },
  { name: 'Biała', color: '#f8fafc', vf: 3.1 },
];

export const InspectorPanel: React.FC = () => {
  const {
    components,
    wires,
    selectedComponentId,
    selectedWireId,
    updateComponentProps,
    updateComponentLabel,
    rotateComponent,
    deleteSelected,
    setActiveView,
    setActiveMcuId,
  } = useCircuitStore();

  const definitionsMap = useLibraryStore((s) => s.getDefinitionsMap)();
  const { running, snapshot, addProbe } = useSimulationStore();

  const selectedComp = components.find((c) => c.id === selectedComponentId);
  const selectedDef = selectedComp ? definitionsMap[selectedComp.definitionId] : undefined;
  const selectedWire = wires.find((w) => w.id === selectedWireId);

  if (selectedWire) {
    return (
      <aside className="w-72 bg-[#161b22] border-l border-[#30363d] p-4 flex flex-col gap-4 shrink-0">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Przewód połączeniowy
          </h3>
          <button
            onClick={deleteSelected}
            className="p-1.5 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-400"
            title="Usuń przewód"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="text-xs text-slate-400 space-y-1.5 bg-[#0d1117] p-3 rounded-lg border border-[#30363d]">
          <div>
            Od pinu: <span className="text-slate-200 font-mono">{selectedWire.fromPinId}</span>
          </div>
          <div>
            Do pinu: <span className="text-slate-200 font-mono">{selectedWire.toPinId}</span>
          </div>
          {running && (
            <div className="pt-2 border-t border-[#30363d] text-emerald-400 font-mono">
              Prąd w gałęzi: {(snapshot.wireCurrents[selectedWire.id] ?? 0).toFixed(2)} mA
            </div>
          )}
        </div>
      </aside>
    );
  }

  if (!selectedComp || !selectedDef) {
    return (
      <aside className="w-72 bg-[#161b22] border-l border-[#30363d] p-4 flex flex-col justify-center items-center text-center shrink-0">
        <Sliders className="w-8 h-8 text-slate-600 mb-2" />
        <p className="text-xs font-medium text-slate-300">Inspektor właściwości</p>
        <p className="text-[11px] text-slate-500 mt-1">
          Zaznacz dowolny komponent lub przewód na schemacie, aby edytować jego parametry i podglądać pomiary.
        </p>
      </aside>
    );
  }

  const props = { ...selectedDef.defaultProps, ...selectedComp.props };
  const simState = running ? snapshot.componentStates[selectedComp.id] : undefined;
  const isMcu =
    selectedDef.modelType === 'mcu_arduino_uno' || selectedDef.modelType === 'mcu_esp32';

  return (
    <aside className="w-72 bg-[#161b22] border-l border-[#30363d] flex flex-col shrink-0 overflow-y-auto">
      <div className="p-3.5 border-b border-[#30363d] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-100 truncate">{selectedDef.name}</div>
          <div className="text-[10px] text-slate-400 truncate">{selectedDef.description}</div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => rotateComponent(selectedComp.id)}
            className="p-1.5 rounded bg-[#1f2630] hover:bg-[#2b3441] text-slate-300"
            title="Obróć o 90° (R)"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={deleteSelected}
            className="p-1.5 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-400"
            title="Usuń komponent (Del)"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="p-3.5 space-y-4">
        {/* Label */}
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Etykieta na schemacie</label>
          <input
            type="text"
            value={selectedComp.label}
            onChange={(e) => updateComponentLabel(selectedComp.id, e.target.value)}
            className="w-full bg-[#0d1117] border border-[#30363d] focus:border-blue-500 rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none"
          />
        </div>

        {/* MCU Quick Action */}
        {isMcu && (
          <button
            onClick={() => {
              setActiveMcuId(selectedComp.id);
              setActiveView('code');
            }}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition shadow-sm"
          >
            <Code2 className="w-4 h-4" />
            <span>Edytuj program ({selectedDef.shortName})</span>
          </button>
        )}

        {/* Model-specific properties */}
        {selectedDef.modelType === 'resistor' && (
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Rezystancja (Ω)</label>
            <input
              type="number"
              min={1}
              max={10000000}
              value={props.resistance ?? 220}
              onChange={(e) =>
                updateComponentProps(selectedComp.id, { resistance: Math.max(1, Number(e.target.value)) })
              }
              className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none"
            />
            <div className="flex flex-wrap gap-1 mt-1.5">
              {[100, 220, 330, 1000, 4700, 10000].map((v) => (
                <button
                  key={v}
                  onClick={() => updateComponentProps(selectedComp.id, { resistance: v })}
                  className="px-1.5 py-0.5 rounded bg-[#0d1117] hover:bg-[#1f2630] border border-[#30363d] text-[10px] text-slate-300"
                >
                  {v >= 1000 ? `${v / 1000}k` : v}Ω
                </button>
              ))}
            </div>
          </div>
        )}

        {selectedDef.modelType === 'inductor' && (
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Indukcyjność (mH)</label>
            <input
              type="number"
              min={0.1}
              max={100000}
              step={1}
              value={props.inductanceMh ?? 100}
              onChange={(e) =>
                updateComponentProps(selectedComp.id, { inductanceMh: Math.max(0.1, Number(e.target.value)) })
              }
              className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none"
            />
            <div className="flex flex-wrap gap-1 mt-1.5">
              {[1, 10, 100, 500, 1000].map((v) => (
                <button
                  key={v}
                  onClick={() => updateComponentProps(selectedComp.id, { inductanceMh: v })}
                  className="px-1.5 py-0.5 rounded bg-[#0d1117] hover:bg-[#1f2630] border border-[#30363d] text-[10px] text-slate-300"
                >
                  {v}mH
                </button>
              ))}
            </div>
          </div>
        )}

        {selectedDef.modelType === 'capacitor' && (
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Pojemność (µF)</label>
            <input
              type="number"
              min={1}
              max={100000}
              value={props.capacitanceUf ?? 470}
              onChange={(e) =>
                updateComponentProps(selectedComp.id, { capacitanceUf: Math.max(1, Number(e.target.value)) })
              }
              className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none"
            />
            <div className="flex flex-wrap gap-1 mt-1.5">
              {[10, 100, 470, 1000, 4700].map((v) => (
                <button
                  key={v}
                  onClick={() => updateComponentProps(selectedComp.id, { capacitanceUf: v })}
                  className="px-1.5 py-0.5 rounded bg-[#0d1117] hover:bg-[#1f2630] border border-[#30363d] text-[10px] text-slate-300"
                >
                  {v}µF
                </button>
              ))}
            </div>
          </div>
        )}

        {selectedDef.modelType === 'multimeter' && (
          <div>
            <label className="block text-[11px] text-slate-400 mb-1.5">Tryb pomiarowy multimetru</label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => updateComponentProps(selectedComp.id, { meterMode: 'voltmeter' })}
                className={`py-1.5 px-2 rounded text-xs font-medium border transition ${
                  props.meterMode !== 'ammeter'
                    ? 'bg-amber-600/30 border-amber-500 text-amber-200'
                    : 'bg-[#0d1117] border-[#30363d] text-slate-400'
                }`}
              >
                Woltomierz (V)
              </button>
              <button
                onClick={() => updateComponentProps(selectedComp.id, { meterMode: 'ammeter' })}
                className={`py-1.5 px-2 rounded text-xs font-medium border transition ${
                  props.meterMode === 'ammeter'
                    ? 'bg-amber-600/30 border-amber-500 text-amber-200'
                    : 'bg-[#0d1117] border-[#30363d] text-slate-400'
                }`}
              >
                Amperomierz (mA)
              </button>
            </div>
          </div>
        )}

        {selectedDef.modelType === 'buzzer' && (
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Częstotliwość tonu (Hz)</label>
            <input
              type="number"
              min={100}
              max={5000}
              step={20}
              value={props.frequency ?? 880}
              onChange={(e) =>
                updateComponentProps(selectedComp.id, { frequency: Number(e.target.value) })
              }
              className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none"
            />
          </div>
        )}

        {selectedDef.modelType === 'voltage_source' && (
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Napięcie źródła (V)</label>
            <input
              type="number"
              step={0.1}
              min={0}
              max={48}
              value={props.voltage ?? 5}
              onChange={(e) => updateComponentProps(selectedComp.id, { voltage: Number(e.target.value) })}
              className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none"
            />
          </div>
        )}

        {selectedDef.modelType === 'ac_source' && (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">Napięcie RMS (V)</label>
              <input
                type="number"
                step={1}
                min={1}
                max={400}
                value={props.voltage ?? 230}
                onChange={(e) => updateComponentProps(selectedComp.id, { voltage: Number(e.target.value) })}
                className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2 py-1 text-xs text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">Częstotliwość (Hz)</label>
              <input
                type="number"
                step={1}
                min={0.5}
                max={1000}
                value={props.frequency ?? 50}
                onChange={(e) => updateComponentProps(selectedComp.id, { frequency: Number(e.target.value) })}
                className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2 py-1 text-xs text-slate-100"
              />
            </div>
          </div>
        )}

        {selectedDef.modelType === 'transformer' && (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">Pierwotne (V)</label>
              <input
                type="number"
                min={1}
                max={1000}
                value={props.primaryVoltage ?? 230}
                onChange={(e) =>
                  updateComponentProps(selectedComp.id, { primaryVoltage: Math.max(1, Number(e.target.value)) })
                }
                className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2 py-1 text-xs text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">Wtórne (V)</label>
              <input
                type="number"
                min={1}
                max={1000}
                value={props.secondaryVoltage ?? 9}
                onChange={(e) =>
                  updateComponentProps(selectedComp.id, { secondaryVoltage: Math.max(0.5, Number(e.target.value)) })
                }
                className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2 py-1 text-xs text-slate-100"
              />
            </div>
          </div>
        )}

        {selectedDef.modelType === 'voltage_regulator' && (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">Wyjście U_out (V)</label>
              <input
                type="number"
                step={0.1}
                min={1.2}
                max={24}
                value={props.outputVoltage ?? 5.0}
                onChange={(e) =>
                  updateComponentProps(selectedComp.id, { outputVoltage: Number(e.target.value) })
                }
                className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2 py-1 text-xs text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">Dropout (V)</label>
              <input
                type="number"
                step={0.1}
                min={0.2}
                max={5}
                value={props.dropoutVoltage ?? 2.0}
                onChange={(e) =>
                  updateComponentProps(selectedComp.id, { dropoutVoltage: Number(e.target.value) })
                }
                className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2 py-1 text-xs text-slate-100"
              />
            </div>
          </div>
        )}

        {selectedDef.modelType === 'zener_diode' && (
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Napięcie Zenera Uz (V)</label>
            <input
              type="number"
              step={0.1}
              min={1.8}
              max={30}
              value={props.zenerVoltage ?? 5.1}
              onChange={(e) =>
                updateComponentProps(selectedComp.id, { zenerVoltage: Number(e.target.value) })
              }
              className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none"
            />
          </div>
        )}

        {selectedDef.modelType === 'led' && (
          <div className="space-y-3">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1.5">Kolor diody LED</label>
              <div className="flex items-center gap-2">
                {LED_COLORS.map((c) => (
                  <button
                    key={c.color}
                    onClick={() =>
                      updateComponentProps(selectedComp.id, {
                        ledColor: c.color,
                        forwardVoltage: c.vf,
                      })
                    }
                    className={`w-6 h-6 rounded-full border-2 transition ${
                      props.ledColor === c.color ? 'border-white scale-110' : 'border-transparent opacity-75'
                    }`}
                    style={{ backgroundColor: c.color }}
                    title={`${c.name} (Vf = ${c.vf}V)`}
                  />
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Napięcie Vf (V)</label>
                <input
                  type="number"
                  step={0.1}
                  min={1.0}
                  max={5.0}
                  value={props.forwardVoltage ?? 2.0}
                  onChange={(e) =>
                    updateComponentProps(selectedComp.id, { forwardVoltage: Number(e.target.value) })
                  }
                  className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2 py-1 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Max prąd (mA)</label>
                <input
                  type="number"
                  min={5}
                  max={200}
                  value={props.maxCurrentMa ?? 30}
                  onChange={(e) =>
                    updateComponentProps(selectedComp.id, { maxCurrentMa: Number(e.target.value) })
                  }
                  className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2 py-1 text-xs text-slate-100"
                />
              </div>
            </div>
          </div>
        )}

        {(selectedDef.modelType === 'potentiometer' || selectedDef.modelType === 'analog_sensor') && (
          <div>
            <div className="flex justify-between text-[11px] text-slate-400 mb-1">
              <span>
                {selectedDef.modelType === 'analog_sensor' ? 'Wartość czujnika' : 'Położenie suwaka'}
              </span>
              <span className="font-mono text-cyan-400">
                {Math.round(
                  (selectedDef.modelType === 'analog_sensor'
                    ? props.sensorValue ?? 0.5
                    : props.position ?? 0.5) * 100
                )}
                %
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(
                (selectedDef.modelType === 'analog_sensor'
                  ? props.sensorValue ?? 0.5
                  : props.position ?? 0.5) * 100
              )}
              onChange={(e) => {
                const v = Number(e.target.value) / 100;
                updateComponentProps(
                  selectedComp.id,
                  selectedDef.modelType === 'analog_sensor' ? { sensorValue: v } : { position: v }
                );
              }}
              className="w-full accent-blue-500"
            />
          </div>
        )}

        {(selectedDef.modelType === 'pushbutton' || selectedDef.modelType === 'switch') && (
          <div className="flex items-center justify-between bg-[#0d1117] p-2.5 rounded-lg border border-[#30363d]">
            <span className="text-xs text-slate-300">Stan styków:</span>
            <button
              onClick={() => updateComponentProps(selectedComp.id, { closed: !props.closed })}
              className={`px-3 py-1 rounded text-xs font-semibold transition ${
                props.closed
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[#1f2630] text-slate-400 border border-[#30363d]'
              }`}
            >
              {props.closed ? 'ZAMKNIĘTY (ON)' : 'OTWARTY (OFF)'}
            </button>
          </div>
        )}

        {(selectedDef.modelType === 'transistor_npn' || selectedDef.modelType === 'transistor_pnp') && (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">Wzmocnienie (hFE)</label>
              <input
                type="number"
                min={10}
                max={1000}
                value={props.gain ?? 100}
                onChange={(e) =>
                  updateComponentProps(selectedComp.id, { gain: Math.max(10, Number(e.target.value)) })
                }
                className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2 py-1 text-xs text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">Napięcie Vbe (V)</label>
              <input
                type="number"
                step={0.05}
                min={0.3}
                max={1.5}
                value={props.forwardVoltage ?? 0.7}
                onChange={(e) =>
                  updateComponentProps(selectedComp.id, { forwardVoltage: Number(e.target.value) })
                }
                className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2 py-1 text-xs text-slate-100"
              />
            </div>
          </div>
        )}

        {(selectedDef.modelType === 'transistor_nmos' || selectedDef.modelType === 'transistor_pmos') && (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">Próg Vth (V)</label>
              <input
                type="number"
                step={0.1}
                min={0.5}
                max={10}
                value={props.thresholdVoltage ?? 2.0}
                onChange={(e) =>
                  updateComponentProps(selectedComp.id, { thresholdVoltage: Number(e.target.value) })
                }
                className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2 py-1 text-xs text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">Rds(on) (Ω)</label>
              <input
                type="number"
                step={0.05}
                min={0.05}
                max={50}
                value={props.rdsOn ?? 0.2}
                onChange={(e) =>
                  updateComponentProps(selectedComp.id, { rdsOn: Math.max(0.05, Number(e.target.value)) })
                }
                className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2 py-1 text-xs text-slate-100"
              />
            </div>
          </div>
        )}

        {selectedDef.modelType === 'dc_motor' && (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">Napięcie nom. (V)</label>
              <input
                type="number"
                step={0.5}
                min={1}
                max={24}
                value={props.nominalVoltage ?? 5}
                onChange={(e) =>
                  updateComponentProps(selectedComp.id, { nominalVoltage: Number(e.target.value) })
                }
                className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2 py-1 text-xs text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">Rezystancja (Ω)</label>
              <input
                type="number"
                min={2}
                max={500}
                value={props.motorResistance ?? 25}
                onChange={(e) =>
                  updateComponentProps(selectedComp.id, { motorResistance: Number(e.target.value) })
                }
                className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2 py-1 text-xs text-slate-100"
              />
            </div>
          </div>
        )}

        {/* Live Telemetry */}
        <div className="pt-3 border-t border-[#30363d]">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
            <Zap className="w-3.5 h-3.5 text-amber-400" />
            <span>Pomiary na żywo</span>
          </div>
          {!running || !simState ? (
            <div className="text-[11px] text-slate-500 bg-[#0d1117] p-2.5 rounded-lg border border-[#30363d]">
              Uruchom symulację, aby zobaczyć napięcia i prądy.
            </div>
          ) : (
            <div className="space-y-2 text-xs bg-[#0d1117] p-2.5 rounded-lg border border-[#30363d] font-mono">
              {!isMcu && (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Napięcie ΔU:</span>
                    <span className="text-cyan-300">{simState.voltageDiff.toFixed(2)} V</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Prąd I:</span>
                    <span className="text-emerald-300">{simState.currentMa.toFixed(2)} mA</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Moc P:</span>
                    <span className="text-amber-300">{simState.powerMw.toFixed(1)} mW</span>
                  </div>
                </>
              )}
              {simState.conducting !== undefined && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Stan kanału:</span>
                  <span className={simState.conducting ? 'text-emerald-400 font-semibold' : 'text-slate-500'}>
                    {simState.conducting ? 'PRZEWODZI (ON)' : 'ZATKANY (OFF)'}
                  </span>
                </div>
              )}
              {simState.controlVoltage !== undefined && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Sterowanie:</span>
                  <span className="text-purple-300">{simState.controlVoltage.toFixed(2)} V</span>
                </div>
              )}
              {simState.rpm !== undefined && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Prędkość:</span>
                  <span className="text-blue-300">{simState.rpm} RPM</span>
                </div>
              )}
              {simState.burnedOut && (
                <div className="text-[11px] text-rose-400 font-sans font-semibold pt-1">
                  UWAGA: Przekroczono dopuszczalny prąd LED!
                </div>
              )}
              {simState.mcuError && (
                <div className="text-[11px] text-rose-400 font-sans pt-1">{simState.mcuError}</div>
              )}
              <div className="pt-2 border-t border-[#30363d]/70">
                <div className="text-[10px] text-slate-500 mb-1 font-sans">
                  Napięcia na pinach (kliknij ikonę, aby dodać do oscyloskopu):
                </div>
                <div className="grid grid-cols-2 gap-1 max-h-36 overflow-y-auto">
                  {Object.entries(simState.pinVoltages).map(([pid, v]) => (
                    <div
                      key={pid}
                      className="flex items-center justify-between text-[10px] bg-[#161b22] px-1.5 py-0.5 rounded gap-1"
                    >
                      <span className="text-slate-400 truncate">{pid}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className={v > 0.5 ? 'text-emerald-400' : 'text-slate-500'}>
                          {v.toFixed(2)}V
                        </span>
                        <button
                          onClick={() => addProbe(selectedComp.id, pid, `${selectedComp.label}:${pid}`)}
                          className="text-cyan-400 hover:text-cyan-200"
                          title="Dodaj sondę oscyloskopu na ten pin"
                        >
                          <Activity className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};

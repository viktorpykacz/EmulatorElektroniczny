import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Plus,
  Send,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { useCircuitStore } from '../../store/circuitStore';
import { useLibraryStore } from '../../store/libraryStore';
import { useSimulationStore } from '../../store/simulationStore';

export const SerialMonitorPanel: React.FC = () => {
  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState<'serial' | 'oscilloscope' | 'diagnostics'>('serial');
  const [inputText, setInputText] = useState('');
  const [selectedProbePin, setSelectedProbePin] = useState('');

  const {
    serialLogs,
    clearSerialLogs,
    sendSerialInput,
    snapshot,
    probes,
    oscHistory,
    addProbe,
    removeProbe,
    clearOscHistory,
  } = useSimulationStore();
  const { components, activeMcuId } = useCircuitStore();
  const definitionsMap = useLibraryStore((s) => s.getDefinitionsMap)();

  const targetMcuId =
    activeMcuId ??
    components.find((c) => c.definitionId === 'arduino_uno' || c.definitionId === 'esp32_devkit')?.id ??
    null;

  const availablePins = useMemo(() => {
    const list: { key: string; compId: string; pinId: string; label: string }[] = [];
    for (const c of components) {
      const def = definitionsMap[c.definitionId];
      if (!def) continue;
      for (const p of def.pins) {
        list.push({
          key: `${c.id}::${p.id}`,
          compId: c.id,
          pinId: p.id,
          label: `${c.label}:${p.id}`,
        });
      }
    }
    return list;
  }, [components, definitionsMap]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetMcuId || !inputText.trim()) return;
    sendSerialInput(targetMcuId, inputText + '\n');
    setInputText('');
  };

  const handleAddProbeSelect = () => {
    const found = availablePins.find((p) => p.key === selectedProbePin);
    if (!found) return;
    addProbe(found.compId, found.pinId, found.label);
  };

  const { minV, maxV } = useMemo(() => {
    let hi = 5;
    let lo = 0;
    for (const s of oscHistory) {
      for (const v of Object.values(s.values)) {
        if (v > hi) hi = Math.ceil(v);
        if (v < lo) lo = Math.floor(v);
      }
    }
    if (lo < 0) {
      const sym = Math.min(400, Math.max(Math.abs(hi), Math.abs(lo), 5));
      return { minV: -sym, maxV: sym };
    }
    return { minV: 0, maxV: Math.min(400, Math.max(5, hi)) };
  }, [oscHistory]);

  return (
    <div
      className={`bg-[#161b22] border-t border-[#30363d] flex flex-col shrink-0 transition-all ${
        open ? 'h-48' : 'h-9'
      }`}
    >
      {/* Header bar */}
      <div className="h-9 px-3 flex items-center justify-between border-b border-[#30363d]/70">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => {
              setTab('serial');
              setOpen(true);
            }}
            className={`flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium transition ${
              tab === 'serial' ? 'bg-[#1f2630] text-slate-100' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Terminal className="w-3.5 h-3.5 text-emerald-400" />
            <span>Monitor szeregowy</span>
            <span className="text-[10px] text-slate-500">({serialLogs.length})</span>
          </button>

          <button
            onClick={() => {
              setTab('oscilloscope');
              setOpen(true);
            }}
            className={`flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium transition ${
              tab === 'oscilloscope'
                ? 'bg-[#1f2630] text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Activity className="w-3.5 h-3.5 text-cyan-400" />
            <span>Oscyloskop U(t)</span>
            {probes.length > 0 && (
              <span className="px-1.5 rounded-full bg-cyan-500/20 text-cyan-300 text-[10px]">
                {probes.length}
              </span>
            )}
          </button>

          <button
            onClick={() => {
              setTab('diagnostics');
              setOpen(true);
            }}
            className={`flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium transition ${
              tab === 'diagnostics'
                ? 'bg-[#1f2630] text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <AlertTriangle
              className={`w-3.5 h-3.5 ${
                snapshot.diagnostics.length > 0 ? 'text-amber-400' : 'text-slate-500'
              }`}
            />
            <span>Diagnostyka</span>
            {snapshot.diagnostics.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-300 text-[10px]">
                {snapshot.diagnostics.length}
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {tab === 'serial' && open && (
            <button
              onClick={clearSerialLogs}
              className="p-1 rounded hover:bg-[#1f2630] text-slate-400 hover:text-slate-200"
              title="Wyczyść konsolę"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          {tab === 'oscilloscope' && open && (
            <button
              onClick={clearOscHistory}
              className="p-1 rounded hover:bg-[#1f2630] text-slate-400 hover:text-slate-200"
              title="Wyczyść wykres"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            onClick={() => setOpen((v) => !v)}
            className="p-1 rounded hover:bg-[#1f2630] text-slate-400 hover:text-slate-200"
          >
            {open ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Tab 1: Serial Monitor */}
      {open && tab === 'serial' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto px-3 py-2 font-mono text-xs space-y-0.5 bg-[#0d1117]">
            {serialLogs.length === 0 ? (
              <div className="text-slate-500 italic">
                Brak danych wyjściowych. Uruchom symulację, aby zobaczyć komunikaty z Serial.println().
              </div>
            ) : (
              serialLogs.map((entry) => (
                <div key={entry.id} className="flex gap-2">
                  <span className="text-slate-600 shrink-0">
                    [{(entry.timeMs / 1000).toFixed(2)}s]
                  </span>
                  <span className="text-cyan-400 shrink-0">{entry.componentLabel}:</span>
                  <span className="text-slate-200 break-all">{entry.text}</span>
                </div>
              ))
            )}
          </div>
          <form onSubmit={handleSend} className="flex items-center border-t border-[#30363d] bg-[#161b22]">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={
                targetMcuId
                  ? 'Wyślij tekst do Serial.read()...'
                  : 'Dodaj Arduino Uno lub ESP32, aby używać portu szeregowego'
              }
              disabled={!targetMcuId}
              className="flex-1 bg-transparent px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 outline-none"
            />
            <button
              type="submit"
              disabled={!targetMcuId || !inputText.trim()}
              className="px-3 py-1.5 text-xs text-blue-400 hover:text-blue-300 disabled:opacity-40 flex items-center gap-1"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Wyślij</span>
            </button>
          </form>
        </div>
      )}

      {/* Tab 2: Oscilloscope U(t) */}
      {open && tab === 'oscilloscope' && (
        <div className="flex-1 flex min-h-0 bg-[#0d1117]">
          {/* Left probe manager */}
          <div className="w-60 border-r border-[#30363d] p-2.5 flex flex-col gap-2 shrink-0 overflow-y-auto">
            <div className="flex gap-1">
              <select
                value={selectedProbePin}
                onChange={(e) => setSelectedProbePin(e.target.value)}
                className="flex-1 min-w-0 bg-[#161b22] border border-[#30363d] rounded px-1.5 py-1 text-[11px] text-slate-200 outline-none"
              >
                <option value="">Wybierz pin...</option>
                {availablePins.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
              <button
                onClick={handleAddProbeSelect}
                disabled={!selectedProbePin || probes.length >= 4}
                className="px-2 py-1 rounded bg-cyan-600/25 hover:bg-cyan-600/40 border border-cyan-500/40 text-cyan-300 disabled:opacity-40"
                title="Dodaj sondę (max 4)"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {probes.length === 0 ? (
              <div className="text-[11px] text-slate-500">
                Dodaj sondę (do 4 kanałów) powyżej lub w inspektorze pinów, aby śledzić przebieg napięcia U(t).
              </div>
            ) : (
              <div className="space-y-1">
                {probes.map((pr) => {
                  const lastVal =
                    oscHistory.length > 0 ? oscHistory[oscHistory.length - 1].values[pr.id] ?? 0 : 0;
                  return (
                    <div
                      key={pr.id}
                      className="flex items-center justify-between px-2 py-1 rounded bg-[#161b22] border border-[#30363d] text-[11px]"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: pr.color }}
                        />
                        <span className="text-slate-200 truncate">{pr.label}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 font-mono">
                        <span style={{ color: pr.color }}>{lastVal.toFixed(2)}V</span>
                        <button
                          onClick={() => removeProbe(pr.id)}
                          className="text-slate-500 hover:text-rose-400"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right SVG live trace */}
          <div className="flex-1 p-2 relative overflow-hidden">
            <svg viewBox="0 0 600 120" preserveAspectRatio="none" className="w-full h-full bg-[#090d13] rounded border border-[#1f2937]">
              {/* Grid lines */}
              {[0.25, 0.5, 0.75].map((frac) => (
                <line
                  key={frac}
                  x1={0}
                  y1={120 * frac}
                  x2={600}
                  y2={120 * frac}
                  stroke="#1f2937"
                  strokeDasharray="4 4"
                />
              ))}
              {/* Traces */}
              {probes.map((pr) => {
                if (oscHistory.length < 2) return null;
                const span = Math.max(1, maxV - minV);
                const points = oscHistory
                  .map((sample, idx) => {
                    const x = (idx / Math.max(1, oscHistory.length - 1)) * 600;
                    const v = sample.values[pr.id] ?? 0;
                    const norm = Math.max(0, Math.min(1, (v - minV) / span));
                    const y = 112 - norm * 102;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ');
                return (
                  <polyline
                    key={pr.id}
                    fill="none"
                    stroke={pr.color}
                    strokeWidth={2}
                    points={points}
                  />
                );
              })}
            </svg>
            <div className="absolute top-3 left-4 text-[10px] font-mono text-slate-500 pointer-events-none">
              Skala: {minV}V – {maxV}V
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Diagnostics */}
      {open && tab === 'diagnostics' && (
        <div className="flex-1 overflow-y-auto p-3 bg-[#0d1117] space-y-1.5 text-xs">
          {snapshot.diagnostics.length === 0 ? (
            <div className="text-emerald-400/80">
              Brak błędów i ostrzeżeń w obwodzie.
            </div>
          ) : (
            snapshot.diagnostics.map((d) => (
              <div
                key={d.id}
                className={`px-3 py-2 rounded border ${
                  d.severity === 'error'
                    ? 'bg-rose-500/10 border-rose-500/40 text-rose-300'
                    : 'bg-amber-500/10 border-amber-500/40 text-amber-300'
                }`}
              >
                {d.message}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

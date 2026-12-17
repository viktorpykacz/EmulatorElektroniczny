import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  ComponentCategory,
  ComponentDefinition,
  ComponentProperties,
  ElectricalModelType,
  MODEL_TYPE_LABELS,
  PinDefinition,
  PinSide,
  PinType,
} from '../../types/electronics';

interface ComponentCreatorModalProps {
  initial?: ComponentDefinition | null;
  onClose: () => void;
  onSave: (def: Omit<ComponentDefinition, 'id' | 'builtIn'>) => void;
}

const CREATABLE_MODELS: ElectricalModelType[] = [
  'resistor',
  'capacitor',
  'inductor',
  'diode',
  'zener_diode',
  'led',
  'voltage_source',
  'ac_source',
  'transformer',
  'bridge_rectifier',
  'voltage_regulator',
  'transistor_npn',
  'transistor_pnp',
  'transistor_nmos',
  'transistor_pmos',
  'dc_motor',
  'pushbutton',
  'switch',
  'buzzer',
  'potentiometer',
  'analog_sensor',
  'passive_custom',
];

const PIN_TYPES: { id: PinType; label: string }[] = [
  { id: 'passive', label: 'Pasywny' },
  { id: 'power', label: 'Zasilanie (+)' },
  { id: 'ground', label: 'Masa (GND)' },
  { id: 'anode', label: 'Anoda (+)' },
  { id: 'cathode', label: 'Katoda (-)' },
  { id: 'digital', label: 'Cyfrowy' },
  { id: 'analog', label: 'Analogowy' },
];

function computePinCoords(side: PinSide, indexOnSide: number, width: number, height: number) {
  const offset = 20 + indexOnSide * 20;
  if (side === 'left') return { x: 0, y: Math.min(height - 20, offset) };
  if (side === 'right') return { x: width, y: Math.min(height - 20, offset) };
  if (side === 'top') return { x: Math.min(width - 20, offset), y: 0 };
  return { x: Math.min(width - 20, offset), y: height };
}

export const ComponentCreatorModal: React.FC<ComponentCreatorModalProps> = ({
  initial,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState(initial?.name ?? 'Mój Komponent');
  const [shortName, setShortName] = useState(initial?.shortName ?? 'MOD');
  const [category, setCategory] = useState<ComponentCategory>(initial?.category ?? 'custom');
  const [description, setDescription] = useState(
    initial?.description ?? 'Własny komponent zdefiniowany w bibliotece.'
  );
  const [color, setColor] = useState(initial?.color ?? '#3b82f6');
  const [width, setWidth] = useState(initial?.width ?? 80);
  const [height, setHeight] = useState(initial?.height ?? 60);
  const [modelType, setModelType] = useState<ElectricalModelType>(
    initial?.modelType ?? 'resistor'
  );
  const [defaultProps, setDefaultProps] = useState<ComponentProperties>(
    initial?.defaultProps ?? { resistance: 1000 }
  );
  const [pins, setPins] = useState<PinDefinition[]>(
    initial?.pins.map((p) => ({ ...p })) ?? [
      { id: 'P1', name: '1', type: 'passive', x: 0, y: 20, side: 'left' },
      { id: 'P2', name: '2', type: 'passive', x: 80, y: 20, side: 'right' },
    ]
  );

  const handleAddPin = () => {
    const nextIdx = pins.length + 1;
    const side: PinSide = nextIdx % 2 === 1 ? 'left' : 'right';
    const sameSideCount = pins.filter((p) => (p.side ?? 'left') === side).length;
    const coords = computePinCoords(side, sameSideCount, width, height);
    setPins([
      ...pins,
      {
        id: `P${nextIdx}`,
        name: `${nextIdx}`,
        type: 'passive',
        side,
        x: coords.x,
        y: coords.y,
      },
    ]);
  };

  const updatePin = (idx: number, patch: Partial<PinDefinition>) => {
    setPins((prev) =>
      prev.map((p, i) => {
        if (i !== idx) return p;
        const next = { ...p, ...patch };
        if (patch.side) {
          const coords = computePinCoords(patch.side, 0, width, height);
          next.x = coords.x;
          next.y = coords.y;
        }
        return next;
      })
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({
      name: name.trim(),
      shortName: shortName.trim() || name.trim().slice(0, 4).toUpperCase(),
      category,
      description: description.trim(),
      color,
      width,
      height,
      modelType,
      defaultProps,
      pins,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#161b22] border border-[#30363d] rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#30363d] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-100">
              {initial ? 'Edytuj komponent w bibliotece' : 'Kreator nowego komponentu'}
            </h2>
            <p className="text-[11px] text-slate-400">
              Zdefiniuj wygląd, piny oraz model elektryczny, aby używać komponentu w symulacji.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded hover:bg-[#1f2630] text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left column: Metadata & Electrical Model */}
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-[11px] text-slate-400 mb-1">Nazwa komponentu</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-[#0d1117] border border-[#30363d] focus:border-blue-500 rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Skrót</label>
                <input
                  type="text"
                  maxLength={6}
                  value={shortName}
                  onChange={(e) => setShortName(e.target.value)}
                  className="w-full bg-[#0d1117] border border-[#30363d] focus:border-blue-500 rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Kategoria</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ComponentCategory)}
                  className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none"
                >
                  {(Object.keys(CATEGORY_LABELS) as ComponentCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Model elektryczny</label>
                <select
                  value={modelType}
                  onChange={(e) => setModelType(e.target.value as ElectricalModelType)}
                  className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none"
                >
                  {CREATABLE_MODELS.map((m) => (
                    <option key={m} value={m}>
                      {MODEL_TYPE_LABELS[m]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Opis</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full bg-[#0d1117] border border-[#30363d] focus:border-blue-500 rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none resize-none"
              />
            </div>

            {/* Dimensions & Color */}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Szerokość (px)</label>
                <input
                  type="number"
                  step={20}
                  min={40}
                  max={280}
                  value={width}
                  onChange={(e) => setWidth(Math.max(40, Math.round(Number(e.target.value) / 20) * 20))}
                  className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2.5 py-1.5 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Wysokość (px)</label>
                <input
                  type="number"
                  step={20}
                  min={40}
                  max={200}
                  value={height}
                  onChange={(e) => setHeight(Math.max(40, Math.round(Number(e.target.value) / 20) * 20))}
                  className="w-full bg-[#0d1117] border border-[#30363d] rounded px-2.5 py-1.5 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Kolor obudowy</label>
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="w-full h-8 bg-[#0d1117] border border-[#30363d] rounded cursor-pointer"
                />
              </div>
            </div>

            {/* Electrical Defaults */}
            <div className="bg-[#0d1117] border border-[#30363d] rounded-lg p-3 space-y-2">
              <div className="text-[11px] font-semibold text-slate-300">
                Domyślne parametry elektryczne
              </div>
              {modelType === 'resistor' && (
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Rezystancja (Ω)</label>
                  <input
                    type="number"
                    min={1}
                    value={defaultProps.resistance ?? 1000}
                    onChange={(e) =>
                      setDefaultProps({ ...defaultProps, resistance: Number(e.target.value) })
                    }
                    className="w-40 bg-[#161b22] border border-[#30363d] rounded px-2 py-1 text-xs text-slate-100"
                  />
                </div>
              )}
              {modelType === 'voltage_source' && (
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Napięcie DC (V)</label>
                  <input
                    type="number"
                    step={0.1}
                    value={defaultProps.voltage ?? 12}
                    onChange={(e) =>
                      setDefaultProps({ ...defaultProps, voltage: Number(e.target.value) })
                    }
                    className="w-40 bg-[#161b22] border border-[#30363d] rounded px-2 py-1 text-xs text-slate-100"
                  />
                </div>
              )}
              {modelType === 'led' && (
                <div className="flex gap-3">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Vf (V)</label>
                    <input
                      type="number"
                      step={0.1}
                      value={defaultProps.forwardVoltage ?? 2.0}
                      onChange={(e) =>
                        setDefaultProps({ ...defaultProps, forwardVoltage: Number(e.target.value) })
                      }
                      className="w-28 bg-[#161b22] border border-[#30363d] rounded px-2 py-1 text-xs text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Max prąd (mA)</label>
                    <input
                      type="number"
                      value={defaultProps.maxCurrentMa ?? 30}
                      onChange={(e) =>
                        setDefaultProps({ ...defaultProps, maxCurrentMa: Number(e.target.value) })
                      }
                      className="w-28 bg-[#161b22] border border-[#30363d] rounded px-2 py-1 text-xs text-slate-100"
                    />
                  </div>
                </div>
              )}
              {modelType === 'dc_motor' && (
                <div className="flex gap-3">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Napięcie nom. (V)</label>
                    <input
                      type="number"
                      value={defaultProps.nominalVoltage ?? 5}
                      onChange={(e) =>
                        setDefaultProps({ ...defaultProps, nominalVoltage: Number(e.target.value) })
                      }
                      className="w-28 bg-[#161b22] border border-[#30363d] rounded px-2 py-1 text-xs text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Rezystancja (Ω)</label>
                    <input
                      type="number"
                      value={defaultProps.motorResistance ?? 25}
                      onChange={(e) =>
                        setDefaultProps({ ...defaultProps, motorResistance: Number(e.target.value) })
                      }
                      className="w-28 bg-[#161b22] border border-[#30363d] rounded px-2 py-1 text-xs text-slate-100"
                    />
                  </div>
                </div>
              )}
              {!['resistor', 'voltage_source', 'led', 'dc_motor'].includes(modelType) && (
                <div className="text-[11px] text-slate-500">
                  Ten model używa standardowych parametrów (regulowanych w inspektorze po dodaniu na schemat).
                </div>
              )}
            </div>

            {/* Pins editor */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">
                  Wyprowadzenia (Piny: {pins.length})
                </span>
                <button
                  type="button"
                  onClick={handleAddPin}
                  className="flex items-center gap-1 px-2 py-1 rounded bg-blue-600/20 hover:bg-blue-600/35 border border-blue-500/40 text-blue-300 text-[11px]"
                >
                  <Plus className="w-3 h-3" />
                  <span>Dodaj pin</span>
                </button>
              </div>
              <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                {pins.map((pin, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-1.5 items-center bg-[#0d1117] p-1.5 rounded border border-[#30363d]"
                  >
                    <input
                      type="text"
                      value={pin.name}
                      onChange={(e) =>
                        updatePin(idx, {
                          name: e.target.value,
                          id: e.target.value.replace(/\s+/g, '_') || `P${idx + 1}`,
                        })
                      }
                      placeholder="Nazwa"
                      className="col-span-3 bg-[#161b22] border border-[#30363d] rounded px-1.5 py-1 text-[11px] text-slate-100"
                    />
                    <select
                      value={pin.type}
                      onChange={(e) => updatePin(idx, { type: e.target.value as PinType })}
                      className="col-span-3 bg-[#161b22] border border-[#30363d] rounded px-1 py-1 text-[11px] text-slate-200"
                    >
                      {PIN_TYPES.map((pt) => (
                        <option key={pt.id} value={pt.id}>
                          {pt.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step={20}
                      min={0}
                      max={width}
                      value={pin.x}
                      onChange={(e) => updatePin(idx, { x: Number(e.target.value) })}
                      title="Pozycja X (co 20px)"
                      className="col-span-2 bg-[#161b22] border border-[#30363d] rounded px-1.5 py-1 text-[11px] text-slate-200"
                    />
                    <input
                      type="number"
                      step={20}
                      min={0}
                      max={height}
                      value={pin.y}
                      onChange={(e) => updatePin(idx, { y: Number(e.target.value) })}
                      title="Pozycja Y (co 20px)"
                      className="col-span-2 bg-[#161b22] border border-[#30363d] rounded px-1.5 py-1 text-[11px] text-slate-200"
                    />
                    <button
                      type="button"
                      onClick={() => setPins((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-2 flex justify-center p-1 rounded hover:bg-rose-500/20 text-rose-400"
                      title="Usuń pin"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right column: Live SVG Preview */}
          <div className="lg:col-span-5 flex flex-col bg-[#0d1117] border border-[#30363d] rounded-xl p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-3">
              Podgląd na żywo (siatka 20px)
            </div>
            <div className="flex-1 flex items-center justify-center min-h-[240px]">
              <svg
                width={Math.max(240, width + 80)}
                height={Math.max(180, height + 80)}
                viewBox={`-40 -40 ${width + 80} ${height + 80}`}
                className="overflow-visible"
              >
                <rect
                  x={2}
                  y={2}
                  width={width - 4}
                  height={height - 4}
                  rx={6}
                  fill={color}
                  fillOpacity={0.9}
                  stroke="#94a3b8"
                  strokeWidth={1.5}
                />
                <text
                  x={width / 2}
                  y={height / 2 + 4}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize={12}
                  fontWeight="bold"
                >
                  {shortName || name.slice(0, 6)}
                </text>
                {pins.map((p, i) => (
                  <g key={i} transform={`translate(${p.x}, ${p.y})`}>
                    <circle r={5} fill="#38bdf8" stroke="#0d1117" strokeWidth={1.5} />
                    <text
                      x={p.x === 0 ? -10 : p.x === width ? 10 : 0}
                      y={p.y === 0 ? -10 : p.y === height ? 16 : 3}
                      textAnchor={p.x === 0 ? 'end' : p.x === width ? 'start' : 'middle'}
                      fill="#cbd5e1"
                      fontSize={9}
                      fontFamily="monospace"
                    >
                      {p.name}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
            <div className="text-[11px] text-slate-500 text-center mt-2">
              {width} × {height} px · {pins.length} pinów · {MODEL_TYPE_LABELS[modelType]}
            </div>
          </div>

          {/* Footer actions */}
          <div className="lg:col-span-12 flex items-center justify-end gap-2 pt-3 border-t border-[#30363d]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-[#1f2630] hover:bg-[#2b3441] text-slate-300 text-xs font-medium"
            >
              Anuluj
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm"
            >
              {initial ? 'Zapisz zmiany' : 'Dodaj do biblioteki'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

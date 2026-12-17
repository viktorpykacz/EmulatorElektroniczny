import React, { useMemo } from 'react';
import { Download, FileSpreadsheet, X } from 'lucide-react';
import { useCircuitStore } from '../../store/circuitStore';
import { useLibraryStore } from '../../store/libraryStore';
import { CATEGORY_LABELS } from '../../types/electronics';

interface BomModalProps {
  onClose: () => void;
}

export const BomModal: React.FC<BomModalProps> = ({ onClose }) => {
  const { projectName, components, wires } = useCircuitStore();
  const definitionsMap = useLibraryStore((s) => s.getDefinitionsMap)();

  const rows = useMemo(() => {
    const groups = new Map<
      string,
      { name: string; category: string; spec: string; qty: number; labels: string[] }
    >();

    for (const c of components) {
      const def = definitionsMap[c.definitionId];
      if (!def) continue;
      const props = { ...def.defaultProps, ...c.props };
      let spec = '';
      if (props.resistance !== undefined) spec = `${props.resistance} Ω`;
      else if (props.capacitanceUf !== undefined) spec = `${props.capacitanceUf} µF`;
      else if (props.inductanceMh !== undefined) spec = `${props.inductanceMh} mH`;
      else if (props.primaryVoltage !== undefined) spec = `${props.primaryVoltage}V→${props.secondaryVoltage}V`;
      else if (props.outputVoltage !== undefined) spec = `${props.outputVoltage} V`;
      else if (props.voltage !== undefined) spec = `${props.voltage} V`;
      else if (props.ledColor !== undefined) spec = `Vf=${props.forwardVoltage ?? 2.0}V`;
      else if (props.thresholdVoltage !== undefined) spec = `Vth=${props.thresholdVoltage}V`;
      else if (props.gain !== undefined) spec = `hFE=${props.gain}`;

      const key = `${def.id}::${spec}`;
      const existing = groups.get(key);
      if (existing) {
        existing.qty++;
        existing.labels.push(c.label);
      } else {
        groups.set(key, {
          name: def.name,
          category: CATEGORY_LABELS[def.category],
          spec: spec || '—',
          qty: 1,
          labels: [c.label],
        });
      }
    }

    return Array.from(groups.values()).sort((a, b) => a.category.localeCompare(b.category));
  }, [components, definitionsMap]);

  const handleExportCsv = () => {
    const header = 'Lp;Nazwa;Kategoria;Parametr;Ilość;Oznaczenia\n';
    const body = rows
      .map(
        (r, i) =>
          `${i + 1};"${r.name}";"${r.category}";"${r.spec}";${r.qty};"${r.labels.join(', ')}"`
      )
      .join('\n');
    const blob = new Blob(['\uFEFF' + header + body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BOM_${projectName.replace(/[^a-zA-Z0-9_-]/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#161b22] border border-[#30363d] rounded-xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#30363d] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
            <div>
              <h2 className="text-sm font-bold text-slate-100">Lista części (BOM)</h2>
              <p className="text-[11px] text-slate-400">
                {projectName} · {components.length} elementów · {wires.length} przewodów
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded hover:bg-[#1f2630] text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {rows.length === 0 ? (
            <div className="text-center text-xs text-slate-500 py-10">
              Brak komponentów na schemacie.
            </div>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#30363d] text-[10px] uppercase tracking-wider text-slate-400">
                  <th className="py-2 px-2">Komponent</th>
                  <th className="py-2 px-2">Kategoria</th>
                  <th className="py-2 px-2">Parametr</th>
                  <th className="py-2 px-2 text-center">Ilość</th>
                  <th className="py-2 px-2">Oznaczenia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#30363d]/60">
                {rows.map((r, i) => (
                  <tr key={i} className="hover:bg-[#1f2630]/50">
                    <td className="py-2 px-2 font-medium text-slate-100">{r.name}</td>
                    <td className="py-2 px-2 text-slate-400">{r.category}</td>
                    <td className="py-2 px-2 font-mono text-cyan-300">{r.spec}</td>
                    <td className="py-2 px-2 text-center font-mono font-bold text-emerald-400">
                      {r.qty}
                    </td>
                    <td className="py-2 px-2 text-slate-400 truncate max-w-[160px]">
                      {r.labels.join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="px-5 py-3 border-t border-[#30363d] flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg bg-[#1f2630] hover:bg-[#2b3441] text-slate-300 text-xs"
          >
            Zamknij
          </button>
          <button
            onClick={handleExportCsv}
            disabled={rows.length === 0}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Eksportuj CSV</span>
          </button>
        </div>
      </div>
    </div>
  );
};

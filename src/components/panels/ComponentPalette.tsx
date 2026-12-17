import React, { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { useCircuitStore } from '../../store/circuitStore';
import { useLibraryStore } from '../../store/libraryStore';
import { CATEGORY_LABELS, ComponentCategory, ComponentDefinition } from '../../types/electronics';

const CATEGORY_ORDER: ComponentCategory[] = [
  'microcontrollers',
  'power',
  'passive',
  'transistors',
  'logic',
  'indicators',
  'actuators',
  'inputs',
  'instruments',
  'custom',
];

export const ComponentPalette: React.FC = () => {
  const [query, setQuery] = useState('');
  const builtIn = useLibraryStore((s) => s.builtInComponents);
  const custom = useLibraryStore((s) => s.customComponents);
  const { addPlacedComponent, setActiveView } = useCircuitStore();

  const allComponents = useMemo(() => [...builtIn, ...custom], [builtIn, custom]);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? allComponents.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.description.toLowerCase().includes(q) ||
            (c.shortName && c.shortName.toLowerCase().includes(q))
        )
      : allComponents;

    const map = new Map<ComponentCategory, ComponentDefinition[]>();
    for (const cat of CATEGORY_ORDER) map.set(cat, []);
    for (const c of filtered) {
      const list = map.get(c.category) ?? map.get('custom')!;
      list.push(c);
    }
    return map;
  }, [allComponents, query]);

  const handleQuickAdd = (def: ComponentDefinition) => {
    const jitter = Math.floor(Math.random() * 5) * 20;
    addPlacedComponent(def, 260 + jitter, 180 + jitter);
  };

  return (
    <aside className="w-64 bg-[#161b22] border-r border-[#30363d] flex flex-col shrink-0">
      <div className="p-3 border-b border-[#30363d] space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Komponenty
          </h2>
          <button
            onClick={() => setActiveView('library')}
            className="flex items-center gap-1 px-2 py-1 rounded bg-blue-600/20 hover:bg-blue-600/35 border border-blue-500/40 text-blue-300 text-[11px] font-medium transition"
            title="Dodaj własny komponent do biblioteki"
          >
            <Plus className="w-3 h-3" />
            <span>Dodaj</span>
          </button>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Szukaj komponentu..."
            className="w-full bg-[#0d1117] border border-[#30363d] focus:border-blue-500 rounded-md pl-8 pr-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 outline-none"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
        {CATEGORY_ORDER.map((cat) => {
          const items = grouped.get(cat) ?? [];
          if (items.length === 0) return null;
          return (
            <div key={cat}>
              <div className="px-1.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center justify-between">
                <span>{CATEGORY_LABELS[cat]}</span>
                <span className="text-slate-600">{items.length}</span>
              </div>
              <div className="space-y-1">
                {items.map((def) => (
                  <div
                    key={def.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-component-def', def.id);
                    }}
                    onClick={() => handleQuickAdd(def)}
                    className="group flex items-center gap-2.5 p-2 rounded-lg bg-[#0d1117]/70 hover:bg-[#1f2630] border border-[#30363d]/70 hover:border-blue-500/50 cursor-grab active:cursor-grabbing transition"
                    title="Kliknij lub przeciągnij na schemat"
                  >
                    <div
                      className="w-7 h-7 rounded-md flex items-center justify-center text-[10px] font-bold text-white shrink-0 shadow-sm"
                      style={{ backgroundColor: def.color }}
                    >
                      {def.shortName || def.name.slice(0, 3).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-slate-200 group-hover:text-white truncate">
                        {def.name}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">
                        {def.pins.length} pinów
                        {!def.builtIn && ' · Własny'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
};

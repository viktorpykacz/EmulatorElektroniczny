import React, { useMemo, useState } from 'react';
import { Copy, Download, Edit3, Plus, PlusCircle, Search, Trash2, Upload } from 'lucide-react';
import { useCircuitStore } from '../../store/circuitStore';
import { useLibraryStore } from '../../store/libraryStore';
import {
  CATEGORY_LABELS,
  ComponentCategory,
  ComponentDefinition,
  MODEL_TYPE_LABELS,
} from '../../types/electronics';
import { ComponentCreatorModal } from './ComponentCreatorModal';

export const LibraryManagerView: React.FC = () => {
  const {
    builtInComponents,
    customComponents,
    addComponent,
    updateComponent,
    deleteComponent,
    duplicateComponent,
    importCustomComponents,
    exportCustomComponentsJson,
  } = useLibraryStore();

  const { addPlacedComponent, setActiveView } = useCircuitStore();

  const [query, setQuery] = useState('');
  const [selectedCat, setSelectedCat] = useState<ComponentCategory | 'all'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingComp, setEditingComp] = useState<ComponentDefinition | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const allComponents = useMemo(
    () => [...builtInComponents, ...customComponents],
    [builtInComponents, customComponents]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allComponents.filter((c) => {
      if (selectedCat !== 'all' && c.category !== selectedCat) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        MODEL_TYPE_LABELS[c.modelType].toLowerCase().includes(q)
      );
    });
  }, [allComponents, query, selectedCat]);

  const handleExport = async () => {
    const json = exportCustomComponentsJson();
    if (window.electronAPI) {
      const res = await window.electronAPI.exportLibrary(json);
      if (res.error) showToast(res.error);
      else if (!res.canceled) showToast('Wyeksportowano własną bibliotekę komponentów.');
    } else {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'biblioteka-komponentow.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Pobrano plik JSON z biblioteką.');
    }
  };

  const handleImport = async () => {
    if (window.electronAPI) {
      const res = await window.electronAPI.importLibrary();
      if (res.error) showToast(res.error);
      if (!res.canceled && res.content) {
        const result = importCustomComponents(res.content);
        showToast(
          result.error
            ? result.error
            : `Zaimportowano ${result.added} komponentów do biblioteki.`
        );
      }
    } else {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return;
        const text = await file.text();
        const result = importCustomComponents(text);
        showToast(
          result.error
            ? result.error
            : `Zaimportowano ${result.added} komponentów do biblioteki.`
        );
      };
      input.click();
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-[#0d1117] overflow-hidden">
      {/* Header bar */}
      <div className="px-6 py-4 bg-[#161b22] border-b border-[#30363d] flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-base font-bold text-slate-100">Biblioteka Komponentów</h1>
          <p className="text-xs text-slate-400">
            Przeglądaj wbudowane elementy elektroniczne, twórz własne komponenty i eksportuj swoją bibliotekę.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleImport}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1f2630] hover:bg-[#2b3441] border border-[#30363d] text-xs text-slate-200 transition"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Importuj JSON</span>
          </button>
          <button
            onClick={handleExport}
            disabled={customComponents.length === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1f2630] hover:bg-[#2b3441] border border-[#30363d] text-xs text-slate-200 disabled:opacity-40 transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Eksportuj własne ({customComponents.length})</span>
          </button>
          <button
            onClick={() => {
              setEditingComp(null);
              setModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            <span>Dodaj nowy komponent</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="px-6 py-3 border-b border-[#30363d] flex flex-wrap items-center justify-between gap-3 bg-[#0d1117]">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setSelectedCat('all')}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition ${
              selectedCat === 'all'
                ? 'bg-blue-600 text-white'
                : 'bg-[#161b22] text-slate-400 hover:text-slate-200 border border-[#30363d]'
            }`}
          >
            Wszystkie ({allComponents.length})
          </button>
          {(Object.keys(CATEGORY_LABELS) as ComponentCategory[]).map((cat) => {
            const count = allComponents.filter((c) => c.category === cat).length;
            return (
              <button
                key={cat}
                onClick={() => setSelectedCat(cat)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition ${
                  selectedCat === cat
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#161b22] text-slate-400 hover:text-slate-200 border border-[#30363d]'
                }`}
              >
                {CATEGORY_LABELS[cat]} ({count})
              </button>
            );
          })}
        </div>

        <div className="relative w-64">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtruj po nazwie lub modelu..."
            className="w-full bg-[#161b22] border border-[#30363d] focus:border-blue-500 rounded-md pl-8 pr-3 py-1.5 text-xs text-slate-200 outline-none"
          />
        </div>
      </div>

      {toast && (
        <div className="mx-6 mt-3 px-3.5 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs">
          {toast}
        </div>
      )}

      {/* Grid */}
      <div className="flex-1 overflow-y-auto p-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((def) => (
            <div
              key={def.id}
              className="bg-[#161b22] border border-[#30363d] hover:border-blue-500/50 rounded-xl p-4 flex flex-col justify-between gap-3 transition"
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-xs font-bold text-white shrink-0 shadow"
                      style={{ backgroundColor: def.color }}
                    >
                      {def.shortName || def.name.slice(0, 3).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-100 truncate">
                        {def.name}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {CATEGORY_LABELS[def.category]} · {def.pins.length} pinów
                      </div>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0 ${
                      def.builtIn
                        ? 'bg-slate-800 text-slate-400 border border-slate-700'
                        : 'bg-blue-500/20 text-blue-300 border border-blue-500/40'
                    }`}
                  >
                    {def.builtIn ? 'Wbudowany' : 'Własny'}
                  </span>
                </div>

                <p className="text-xs text-slate-400 line-clamp-2 min-h-[32px]">
                  {def.description}
                </p>
                <div className="mt-2 text-[10px] text-cyan-400/90 font-mono">
                  Model: {MODEL_TYPE_LABELS[def.modelType]}
                </div>
              </div>

              <div className="pt-3 border-t border-[#30363d] flex items-center justify-between gap-1.5">
                <button
                  onClick={() => {
                    addPlacedComponent(def, 280, 200);
                    setActiveView('designer');
                  }}
                  className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md bg-blue-600/20 hover:bg-blue-600/35 border border-blue-500/40 text-blue-300 text-xs font-medium transition"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>Na schemat</span>
                </button>

                <button
                  onClick={() => {
                    duplicateComponent(def.id);
                    showToast(`Utworzono własną kopię: ${def.name}`);
                  }}
                  className="p-1.5 rounded-md bg-[#1f2630] hover:bg-[#2b3441] text-slate-300"
                  title="Duplikuj jako własny komponent"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>

                {!def.builtIn && (
                  <>
                    <button
                      onClick={() => {
                        setEditingComp(def);
                        setModalOpen(true);
                      }}
                      className="p-1.5 rounded-md bg-[#1f2630] hover:bg-[#2b3441] text-amber-300"
                      title="Edytuj komponent"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => {
                        deleteComponent(def.id);
                        showToast(`Usunięto komponent: ${def.name}`);
                      }}
                      className="p-1.5 rounded-md bg-rose-500/15 hover:bg-rose-500/30 text-rose-400"
                      title="Usuń z biblioteki"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {modalOpen && (
        <ComponentCreatorModal
          initial={editingComp}
          onClose={() => {
            setModalOpen(false);
            setEditingComp(null);
          }}
          onSave={(def) => {
            if (editingComp) {
              updateComponent(editingComp.id, def);
              showToast(`Zaktualizowano komponent: ${def.name}`);
            } else {
              addComponent(def);
              showToast(`Dodano nowy komponent do biblioteki: ${def.name}`);
            }
            setModalOpen(false);
            setEditingComp(null);
          }}
        />
      )}
    </div>
  );
};

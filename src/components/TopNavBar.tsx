import React, { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  ChevronDown,
  CircuitBoard,
  Code2,
  Cpu,
  FilePlus2,
  FileSpreadsheet,
  FolderOpen,
  ImageDown,
  Library,
  Pause,
  Play,
  Save,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { EXAMPLE_PROJECTS } from '../data/exampleProjects';
import { useCircuitStore } from '../store/circuitStore';
import { useSimulationStore } from '../store/simulationStore';
import { AppView, CircuitProject } from '../types/electronics';
import { BomModal } from './panels/BomModal';

export const TopNavBar: React.FC = () => {
  const {
    activeView,
    setActiveView,
    projectName,
    setProjectName,
    newProject,
    loadProject,
    serializeProject,
  } = useCircuitStore();

  const { running, paused, speed, muted, snapshot, start, pause, resume, stop, setSpeed, toggleMute } =
    useSimulationStore();

  const [examplesOpen, setExamplesOpen] = useState(false);
  const [bomOpen, setBomOpen] = useState(false);

  const handleExportSvg = () => {
    const svgEl = document.getElementById('circuit-svg');
    if (!svgEl) {
      alert('Przejdź do zakładki Projektant, aby wyeksportować schemat do SVG.');
      return;
    }
    const serializer = new XMLSerializer();
    let source = serializer.serializeToString(svgEl);
    if (!source.includes('xmlns="http://www.w3.org/2000/svg"')) {
      source = source.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectName.replace(/[^a-zA-Z0-9_-]/g, '_')}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const navItems: { id: AppView; label: string; icon: React.ReactNode }[] = [
    { id: 'designer', label: 'Projektant', icon: <CircuitBoard className="w-4 h-4" /> },
    { id: 'code', label: 'Kod MCU', icon: <Code2 className="w-4 h-4" /> },
    { id: 'library', label: 'Biblioteka', icon: <Library className="w-4 h-4" /> },
  ];

  const handleSave = async () => {
    const content = serializeProject();
    const safeName = `${projectName.replace(/[^a-zA-Z0-9ąćęłńóśźżĄĆĘŁŃÓŚŹŻ _-]/g, '_')}.elec.json`;
    if (window.electronAPI) {
      const res = await window.electronAPI.saveProject(content, safeName);
      if (res.error) alert(res.error);
    } else {
      const blob = new Blob([content], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = safeName;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const handleOpen = async () => {
    if (running) stop();
    if (window.electronAPI) {
      const res = await window.electronAPI.openProject();
      if (res.error) {
        alert(res.error);
        return;
      }
      if (!res.canceled && res.content) {
        try {
          const parsed = JSON.parse(res.content) as CircuitProject;
          if (Array.isArray(parsed.components) && Array.isArray(parsed.wires)) {
            loadProject(parsed);
            setActiveView('designer');
          } else {
            alert('Plik nie zawiera projektu obwodu (brak list komponentów i przewodów).');
          }
        } catch {
          alert('Nie udało się wczytać pliku projektu. Sprawdź poprawność formatu JSON.');
        }
      }
    } else {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return;
        const text = await file.text();
        try {
          const parsed = JSON.parse(text) as CircuitProject;
          if (Array.isArray(parsed.components) && Array.isArray(parsed.wires)) {
            loadProject(parsed);
            setActiveView('designer');
          }
        } catch {
          alert('Nieprawidłowy plik projektu.');
        }
      };
      input.click();
    }
  };

  const handleLoadExample = (proj: CircuitProject) => {
    if (running) stop();
    loadProject(proj);
    setActiveView('designer');
    setExamplesOpen(false);
  };

  const formatTime = (ms: number) => {
    const totalSec = ms / 1000;
    const min = Math.floor(totalSec / 60);
    const sec = (totalSec % 60).toFixed(1).padStart(4, '0');
    return `${String(min).padStart(2, '0')}:${sec}s`;
  };

  const diagCount = snapshot.diagnostics.length;

  return (
    <header className="h-14 bg-[#161b22] border-b border-[#30363d] px-4 flex items-center justify-between gap-4 shrink-0 z-30">
      {/* Left: Brand & Main Horizontal Navigation */}
      <div className="flex items-center gap-4 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-cyan-500 flex items-center justify-center shadow-md shadow-blue-500/20">
            <Cpu className="w-5 h-5 text-white" />
          </div>
          <div className="leading-tight hidden xl:block">
            <div className="text-sm font-bold tracking-tight text-slate-100">
              Emulator Elektroniczny
            </div>
            <div className="text-[10px] text-slate-400">Symulator Obwodów & MCU</div>
          </div>
        </div>

        <nav className="flex items-center bg-[#0d1117] p-1 rounded-lg border border-[#30363d]">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveView(item.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                  active
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-[#1f2630]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <input
          type="text"
          value={projectName}
          onChange={(e) => setProjectName(e.target.value)}
          title="Nazwa projektu"
          className="hidden lg:block bg-transparent border border-transparent hover:border-[#30363d] focus:border-blue-500 focus:bg-[#0d1117] rounded px-2 py-1 text-xs text-slate-200 w-48 truncate outline-none transition"
        />
      </div>

      {/* Center: Simulation Controls */}
      <div className="flex items-center gap-2 bg-[#0d1117] px-2.5 py-1 rounded-lg border border-[#30363d]">
        {!running ? (
          <button
            onClick={start}
            className="flex items-center gap-1.5 px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition shadow-sm"
            title="Uruchom symulację"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Start</span>
          </button>
        ) : paused ? (
          <button
            onClick={resume}
            className="flex items-center gap-1.5 px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Wznów</span>
          </button>
        ) : (
          <button
            onClick={pause}
            className="flex items-center gap-1.5 px-3 py-1 rounded-md bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition"
          >
            <Pause className="w-3.5 h-3.5" />
            <span>Pauza</span>
          </button>
        )}

        <button
          onClick={stop}
          disabled={!running}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition ${
            running
              ? 'bg-rose-600/90 hover:bg-rose-500 text-white'
              : 'bg-[#1f2630] text-slate-500 cursor-not-allowed'
          }`}
          title="Zatrzymaj symulację"
        >
          <Square className="w-3 h-3 fill-current" />
          <span>Stop</span>
        </button>

        <div className="h-4 w-px bg-[#30363d] mx-0.5" />

        <select
          value={speed}
          onChange={(e) => setSpeed(Number(e.target.value))}
          className="bg-[#161b22] text-slate-200 text-xs rounded px-1.5 py-1 border border-[#30363d] outline-none"
          title="Prędkość symulacji"
        >
          <option value={0.05}>0.05x</option>
          <option value={0.1}>0.1x</option>
          <option value={0.5}>0.5x</option>
          <option value={1}>1x</option>
          <option value={2}>2x</option>
          <option value={5}>5x</option>
        </select>

        <button
          onClick={toggleMute}
          className={`p-1 rounded transition ${
            muted ? 'text-rose-400 bg-rose-500/15' : 'text-slate-300 hover:bg-[#1f2630]'
          }`}
          title={muted ? 'Włącz dźwięk buzzera' : 'Wycisz dźwięk buzzera'}
        >
          {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
        </button>

        <div className="flex items-center gap-1.5 pl-1 text-xs font-mono text-slate-300 min-w-[68px]">
          <span
            className={`w-2 h-2 rounded-full ${
              running && !paused
                ? 'bg-emerald-400 animate-pulse'
                : paused
                ? 'bg-amber-400'
                : 'bg-slate-600'
            }`}
          />
          <span>{formatTime(snapshot.timeMs)}</span>
        </div>

        {diagCount > 0 && (
          <div
            className="flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-medium"
            title={snapshot.diagnostics.map((d) => d.message).join('\n')}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>{diagCount}</span>
          </div>
        )}
      </div>

      {/* Right: Project & Examples Actions */}
      <div className="flex items-center gap-1.5 relative">
        <div className="relative">
          <button
            onClick={() => setExamplesOpen((v) => !v)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#1f2630] hover:bg-[#2b3441] border border-[#30363d] text-xs text-slate-200 transition"
          >
            <BookOpen className="w-3.5 h-3.5 text-cyan-400" />
            <span>Przykłady</span>
            <ChevronDown className="w-3 h-3 text-slate-400" />
          </button>
          {examplesOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setExamplesOpen(false)} />
              <div className="absolute right-0 mt-1.5 w-80 bg-[#161b22] border border-[#30363d] rounded-lg shadow-xl py-1.5 z-50">
                <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Gotowe projekty demonstracyjne
                </div>
                {EXAMPLE_PROJECTS.map((proj) => (
                  <button
                    key={proj.id}
                    onClick={() => handleLoadExample(proj)}
                    className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-blue-600/20 hover:text-white transition flex flex-col"
                  >
                    <span className="font-medium">{proj.name}</span>
                    <span className="text-[10px] text-slate-400">
                      {proj.components.length} komponentów · {proj.wires.length} połączeń
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        <button
          onClick={() => {
            if (running) stop();
            newProject();
            setActiveView('designer');
          }}
          className="p-1.5 rounded-md hover:bg-[#1f2630] text-slate-300 hover:text-white transition"
          title="Nowy projekt"
        >
          <FilePlus2 className="w-4 h-4" />
        </button>
        <button
          onClick={handleOpen}
          className="p-1.5 rounded-md hover:bg-[#1f2630] text-slate-300 hover:text-white transition"
          title="Otwórz projekt (.elec.json)"
        >
          <FolderOpen className="w-4 h-4" />
        </button>
        <button
          onClick={() => setBomOpen(true)}
          className="p-1.5 rounded-md hover:bg-[#1f2630] text-slate-300 hover:text-emerald-300 transition"
          title="Lista części (BOM) i eksport CSV"
        >
          <FileSpreadsheet className="w-4 h-4" />
        </button>
        <button
          onClick={handleExportSvg}
          className="p-1.5 rounded-md hover:bg-[#1f2630] text-slate-300 hover:text-cyan-300 transition"
          title="Eksportuj schemat jako SVG"
        >
          <ImageDown className="w-4 h-4" />
        </button>
        <button
          onClick={handleSave}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-blue-600/20 hover:bg-blue-600/35 border border-blue-500/40 text-blue-300 text-xs font-medium transition"
          title="Zapisz projekt"
        >
          <Save className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Zapisz</span>
        </button>
      </div>
      {bomOpen && <BomModal onClose={() => setBomOpen(false)} />}
    </header>
  );
};

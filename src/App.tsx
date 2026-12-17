import React, { useEffect } from 'react';
import { CircuitCanvas } from './components/canvas/CircuitCanvas';
import { LibraryManagerView } from './components/library/LibraryManagerView';
import { CodeEditorView } from './components/mcu/CodeEditorView';
import { ComponentPalette } from './components/panels/ComponentPalette';
import { InspectorPanel } from './components/panels/InspectorPanel';
import { SerialMonitorPanel } from './components/panels/SerialMonitorPanel';
import { TopNavBar } from './components/TopNavBar';
import { useCircuitStore } from './store/circuitStore';
import { useLibraryStore } from './store/libraryStore';

export const App: React.FC = () => {
  const activeView = useCircuitStore((s) => s.activeView);
  const loadCustomLibrary = useLibraryStore((s) => s.loadCustomLibrary);

  useEffect(() => {
    void loadCustomLibrary();
  }, [loadCustomLibrary]);

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0d1117] text-slate-100 overflow-hidden">
      <TopNavBar />

      {activeView === 'designer' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 flex min-h-0">
            <ComponentPalette />
            <CircuitCanvas />
            <InspectorPanel />
          </div>
          <SerialMonitorPanel />
        </div>
      )}

      {activeView === 'code' && (
        <div className="flex-1 flex flex-col min-h-0">
          <CodeEditorView />
          <SerialMonitorPanel />
        </div>
      )}

      {activeView === 'library' && <LibraryManagerView />}
    </div>
  );
};

export default App;

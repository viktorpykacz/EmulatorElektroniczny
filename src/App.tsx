import React, { Suspense, lazy, useEffect } from 'react';
import { CircuitCanvas } from './components/canvas/CircuitCanvas';
import { LibraryManagerView } from './components/library/LibraryManagerView';
import { ComponentPalette } from './components/panels/ComponentPalette';
import { InspectorPanel } from './components/panels/InspectorPanel';
import { SerialMonitorPanel } from './components/panels/SerialMonitorPanel';
import { TopNavBar } from './components/TopNavBar';
import { useCircuitStore } from './store/circuitStore';
import { useLibraryStore } from './store/libraryStore';

// CodeMirror is most of the bundle; load the code editor only when the "Kod MCU" view is opened
const CodeEditorView = lazy(() =>
  import('./components/mcu/CodeEditorView').then((m) => ({ default: m.CodeEditorView }))
);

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
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
                Wczytywanie edytora kodu…
              </div>
            }
          >
            <CodeEditorView />
          </Suspense>
          <SerialMonitorPanel />
        </div>
      )}

      {activeView === 'library' && <LibraryManagerView />}
    </div>
  );
};

export default App;

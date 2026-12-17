import { beforeEach, describe, expect, it } from 'vitest';
import { useLibraryStore } from '../src/store/libraryStore';

describe('Component Library Store (CRUD & Import/Export)', () => {
  beforeEach(() => {
    useLibraryStore.setState({ customComponents: [], loaded: true });
  });

  it('adds, updates, duplicates and deletes custom components', () => {
    const store = useLibraryStore.getState();

    const created = store.addComponent({
      name: 'Moduł Przekaźnika 5V',
      shortName: 'RLY',
      category: 'custom',
      description: 'Własny przekaźnik',
      width: 80,
      height: 60,
      color: '#0284c7',
      modelType: 'resistor',
      defaultProps: { resistance: 100 },
      pins: [
        { id: 'IN', name: 'IN', type: 'digital', x: 0, y: 20, side: 'left' },
        { id: 'GND', name: 'GND', type: 'ground', x: 80, y: 20, side: 'right' },
      ],
    });

    expect(useLibraryStore.getState().customComponents).toHaveLength(1);
    expect(useLibraryStore.getState().getDefinitionById(created.id)?.name).toBe('Moduł Przekaźnika 5V');

    useLibraryStore.getState().updateComponent(created.id, { name: 'Przekaźnik 12V' });
    expect(useLibraryStore.getState().getDefinitionById(created.id)?.name).toBe('Przekaźnik 12V');

    const dup = useLibraryStore.getState().duplicateComponent('resistor');
    expect(dup).not.toBeNull();
    expect(dup?.builtIn).toBe(false);
    expect(useLibraryStore.getState().customComponents).toHaveLength(2);

    useLibraryStore.getState().deleteComponent(created.id);
    expect(useLibraryStore.getState().customComponents).toHaveLength(1);
  });

  it('exports and imports custom components via JSON', () => {
    const store = useLibraryStore.getState();
    store.addComponent({
      name: 'Czujnik Halla',
      shortName: 'HALL',
      category: 'inputs',
      description: 'Testowy czujnik',
      width: 80,
      height: 60,
      color: '#9333ea',
      modelType: 'analog_sensor',
      defaultProps: { sensorValue: 0.5 },
      pins: [
        { id: 'VCC', name: 'VCC', type: 'power', x: 0, y: 20 },
        { id: 'OUT', name: 'OUT', type: 'analog', x: 40, y: 60 },
        { id: 'GND', name: 'GND', type: 'ground', x: 80, y: 20 },
      ],
    });

    const exported = useLibraryStore.getState().exportCustomComponentsJson();
    useLibraryStore.setState({ customComponents: [] });

    const res = useLibraryStore.getState().importCustomComponents(exported);
    expect(res.error).toBeUndefined();
    expect(res.added).toBe(1);
    expect(useLibraryStore.getState().customComponents[0].name).toBe('Czujnik Halla');
  });
});

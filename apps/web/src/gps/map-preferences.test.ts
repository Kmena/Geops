import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  clearMapPreferences,
  DEFAULT_MAP_LAYERS,
  mapPreferenceKey,
  readMapPreferences,
  saveMapPreferences,
} from './map-preferences.js';

test('layer defaults, per-user persistence, restoration and corrupt storage fallback', () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  try {
    assert.deepEqual(readMapPreferences('one'), DEFAULT_MAP_LAYERS);
    saveMapPreferences('one', { ...DEFAULT_MAP_LAYERS, points: true });
    assert.equal(readMapPreferences('one').points, true);
    assert.equal(readMapPreferences('two').points, false);
    assert.match(values.get(mapPreferenceKey('one')) ?? '', /"points":true/);
    values.set(mapPreferenceKey('two'), '{broken');
    assert.deepEqual(readMapPreferences('two'), DEFAULT_MAP_LAYERS);
    clearMapPreferences('one');
    assert.deepEqual(readMapPreferences('one'), DEFAULT_MAP_LAYERS);
  } finally {
    Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

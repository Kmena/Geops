import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createServer, type ViteDevServer } from 'vite';
import {
  devices,
  historicalExperiment,
  policies,
  sessions,
  type PolicyFixture,
} from './fixtures.js';
import {
  assignedDevices,
  assignmentConflicts,
  can,
  validIanaZone,
  validateDraft,
} from './model.js';

let vite: ViteDevServer;
let Workspace: typeof import('./GpsWorkspace.js').GpsWorkspace;
let Provider: typeof import('../auth.js').AuthProvider;

before(async () => {
  vite = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  });
  ({ GpsWorkspace: Workspace } = await vite.ssrLoadModule('/src/gps/GpsWorkspace.tsx'));
  ({ AuthProvider: Provider } = await vite.ssrLoadModule('/src/auth.tsx'));
});

after(async () => {
  await vite?.close();
});

function screen(section: 'policies' | 'devices' | 'sessions' | 'executive') {
  return renderToStaticMarkup(
    createElement(
      Provider,
      null,
      createElement(
        MemoryRouter,
        { initialEntries: [`/gps/${section}`] },
        createElement(Workspace, { section }),
      ),
    ),
  );
}

function policy(index: number): PolicyFixture {
  const value = policies[index];
  assert.ok(value);
  return value;
}

test('fixtures are synthetic and preserve the historical aggregate', () => {
  assert.equal(historicalExperiment.positions, 543);
  assert.equal(historicalExperiment.inferredSessions, 4);
  assert.equal(historicalExperiment.cadenceWithinTolerance, '81.82%');
  assert.equal(historicalExperiment.lateSyncs, 84);
  assert.ok(devices.every((device) => device.id.startsWith('SYN-')));
  assert.ok(sessions.every((session) => session.id.startsWith('SES-SYN-')));
});

test('assignment conflict expands groups and ignores different validity periods', () => {
  const draft = { ...policy(1), id: 'NEW', deviceIds: ['SYN-01'], groupIds: [] };
  assert.deepEqual(assignedDevices(policy(0)), ['SYN-01', 'SYN-02']);
  assert.deepEqual(assignmentConflicts(draft, policies), ['SYN-01']);
  assert.deepEqual(
    assignmentConflicts(
      { ...draft, validFrom: '2027-01-01T00:00', validUntil: '2027-02-01T00:00' },
      policies,
    ),
    [],
  );
});

test('draft validates contract bounds, schedule, validity and IANA zone', () => {
  assert.deepEqual(validateDraft(policy(0)), []);
  assert.equal(validIanaZone('America/Guatemala'), true);
  assert.equal(validIanaZone('Etc/GMT+1'), true);
  assert.equal(validIanaZone('Bogus/Invalid'), false);
  const bad = {
    ...policy(0),
    daysIso: [],
    startLocal: '08:00',
    endLocal: '08:00',
    timeZone: 'Bogus/Invalid',
    captureIntervalS: 29,
    syncIntervalS: 901,
    healthIntervalS: 59,
    heartbeatMissingAfterS: 7201,
    validFrom: '2027-02-01T00:00',
    validUntil: '2027-01-01T00:00',
  };
  assert.equal(validateDraft(bad).length, 8);
});

test('capabilities deny by default', () => {
  assert.equal(can([], 'gps.policy.write'), false);
  assert.equal(can(['gps.policy.read'], 'gps.policy.write'), false);
  assert.equal(can(['gps.policy.read'], 'gps.policy.read'), true);
});

test('GPS pages render server workspaces without example controls or duplicate navigation', () => {
  const titles = {
    policies: 'Políticas GPS',
    devices: 'Dispositivos GPS',
    sessions: 'Sesiones GPS',
    executive: 'Resumen ejecutivo',
  } as const;
  for (const section of Object.keys(titles) as Array<keyof typeof titles>) {
    const html = screen(section);
    assert.match(html, new RegExp(`<h1>${titles[section]}</h1>`));
    assert.doesNotMatch(html, /Origen de la vista|Vista de ejemplo|Secciones GPS|SYN-01/);
  }
});

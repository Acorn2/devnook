import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/SessionModel.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { captureSession, readSessions, sessionRows } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
);
const service = (id, state = 'READY', changes = {}) => ({
  definition: {
    id,
    revision: 'rev',
    project_id: 'one',
    executable: 'not-saved',
    environment: { local: 'not-saved' },
  },
  current_run: {
    id: 'run-' + id,
    revision: 'rev',
    service_id: id,
    project_id: 'one',
    state,
    ready_at: 100,
    launch_source: 'DEVNOOK',
    ...changes,
  },
});
test('session keeps only references for ready managed services with a matching configuration', () => {
  const history = captureSession(
    [],
    [
      service('db'),
      service('starting', 'STARTING'),
      service('unknown', 'UNKNOWN'),
      service('other', 'READY', { launch_source: 'EXTERNAL' }),
      service('missing', 'READY', { ready_at: null }),
      service('foreign', 'READY', { project_id: 'two' }),
      service('different', 'READY', { service_id: 'other' }),
      service('stopping', 'READY', { stop_requested: true }),
      service('old', 'READY', { revision: 'old' }),
    ],
    110,
  );
  assert.deepEqual(history, [
    { at: 110, entries: [{ id: 'db', runId: 'run-db', revision: 'rev' }] },
  ]);
  assert.deepEqual(readSessions(JSON.parse(JSON.stringify(history))), history);
});
test('refresh, outages and gradual shutdown preserve the complete session, distinct sets are bounded', () => {
  const api = service('api'),
    db = service('db');
  const first = captureSession([], [api, db], 100);
  for (const values of [null, [], [db], [api, db], [service('api', 'STOPPED'), db]])
    assert.equal(captureSession(first, values, 200), first);
  const later = captureSession(first, [db, service('api', 'READY', { id: 'new' })], 300);
  assert.equal(later.length, 1);
  assert.equal(later[0].entries[1].runId, 'new');
  const last = ['a', 'b', 'c'].reduce(
    (history, id) => captureSession(history, [service(id)], 400),
    later,
  );
  assert.deepEqual(
    last.map((s) => s.entries[0].id),
    ['c', 'b', 'a'],
  );
  assert.equal(
    captureSession(
      last,
      Array.from({ length: 129 }, (_, i) => service(String(i))),
      500,
    ),
    last,
  );
});
test('corrupt data never produces partial restore sets or stored command data', () => {
  const entry = { id: 'a', runId: 'r', revision: 'v' };
  assert.deepEqual(
    readSessions([null, { at: 1, entries: [entry, entry] }, { at: 1, entries: [entry, {}] }]),
    [],
  );
  assert.deepEqual(
    readSessions([{ at: 1, entries: [{ ...entry, command: 'ignored' }], token: 'ignored' }]),
    [{ at: 1, entries: [entry] }],
  );
  assert.deepEqual(readSessions({}), []);
});
test('restore treats unknown, archived, changed and unreadable services separately from stopped', () => {
  const [session] = captureSession(
    [],
    ['db', 'api', 'web', 'other', 'old'].map((id) => service(id)),
    100,
  );
  const changed = service('old', 'STOPPED');
  changed.definition.revision = 'changed';
  assert.deepEqual(
    sessionRows(session, [
      service('db'),
      service('api', 'STOPPED'),
      service('web', 'UNKNOWN'),
      changed,
    ]).map((r) => r.status),
    ['ready', 'available', 'busy', 'missing', 'changed'],
  );
  assert.ok(sessionRows(session, null).every((r) => r.status === 'offline'));
});

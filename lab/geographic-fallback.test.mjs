import assert from 'node:assert/strict';
import test from 'node:test';
import { geographicFallback } from './geographic-fallback.mjs';
import { offer } from '../src/prospecting.js';
import { fixture } from './fixtures.mjs';
import { review } from './review.mjs';

const now = Date.parse('2026-12-26T12:00:00Z');
const account = 'Fixture Co';
const source = 'https://example.test/official';
const market = { account, offer, source, date: '2026-12-01', region: 'india', confirmed: true };
const route = (region, change = {}) => ({
  account, offer, region, source, relevant: true, ...change,
});
const done = (...candidates) => ({ status: 'complete', candidates });
const blocked = { status: 'blocked' };
const cases = [
  ['local owner', market, done(route('india')), done(route('apj')), done(), 'india'],
  ['local operator', market, done(route('india')), done(route('apac')), done(), 'india'],
  ['South Asia before wider APAC', market, done(), done(route('apac'), route('south_asia')), done(), 'south_asia'],
  ['APJ before global', market, done(), done(route('apj')), done(route('global')), 'apj'],
  ['APAC fallback', market, done(), done(route('apac')), done(), 'apac'],
  ['Asia programme', market, done(), done(route('asia')), done(), 'asia'],
  ['global fallback', market, done(), done(), done(route('global')), 'global'],
  ['regional evidence inaccessible', market, done(), blocked, done(route('global')), null],
  ['India evidence inaccessible', market, blocked, done(route('apac')), done(), null],
  ['no attributed market signal', null, done(), done(route('apj')), done(), null],
  ['stale market signal', { ...market, date: '2025-12-01' }, done(), done(route('asia')), done(), null],
  ['namesake', market, done(), done(route('apj', { account: 'Different Co' })), done(), null],
  ['different offer', market, done(), done(route('asia', { offer: 'Unrelated' })), done(), null],
  ['regional role ended', market, done(), done(route('apac', { employerConflict: true })), done(), null],
];

function runCase(entry, mode) {
  const [label, signal, ...rest] = entry;
  const [india, regional, global, expected] = rest;
  const lookup = { india, regional, global };
  const calls = [];
  // The eager cost control prefetches all stages, then applies the same gates.
  const eager = mode === 'eager';
  if (eager) calls.push('india', 'regional', 'global');
  const result = geographicFallback({
    account, offer, now, market: signal, mode: eager ? 'conditional' : mode,
    lookup: scope => { if (!eager) calls.push(scope); return lookup[scope]; },
  });
  return { label, expected, region: result.candidate?.region ?? null, calls };
}

test('expected route is found and search never exceeds three stages', () => {
  for (const entry of cases) {
    const result = runCase(entry, 'conditional');
    assert.equal(result.region, result.expected, result.label);
    assert.ok(result.calls.length <= 3);
  }
});

test('blocked local or regional passes prevent broader searches', () => {
  assert.deepEqual(runCase(cases[7], 'conditional').calls, ['india', 'regional']);
  assert.deepEqual(runCase(cases[8], 'conditional').calls, ['india']);
  for (const i of [0, 1, 9, 10]) assert.deepEqual(runCase(cases[i], 'conditional').calls, ['india']);
});

test('an unresolved India candidate stays in review before regional expansion', () => {
  const pending = [null, market, done({ ...route('india'), relevant: false, needsReview: true }), done(route('apj')), done(), null];
  assert.deepEqual(runCase(pending, 'conditional').calls, ['india']);
});

test('existing SCOUT qualification still requires India responsibility evidence for a regional route', async () => {
  const { input } = fixture(0);
  const { route } = input.candidates[0].person;
  route.region = 'apj';
  assert.equal((await review(input)).selected.length, 1);
  delete route.indiaRemit;
  assert.equal((await review(input)).selected.length, 0);
});

test('matched offline scores for two policies and an eager search cost control', t => {
  for (const mode of ['india_only', 'conditional', 'eager']) {
    const rows = cases.map(entry => runCase(entry, mode));
    const correct = rows.filter(r => r.region !== null && r.region === r.expected).length;
    const falseRoutes = rows.filter(r => r.region !== null && r.region !== r.expected).length;
    const stages = rows.reduce((sum, r) => sum + r.calls.length, 0);
    t.diagnostic(JSON.stringify({ mode, correct, falseRoutes, stages, cases: rows.length,
      eligible: rows.filter(r => r.expected !== null).length }));
    assert.equal(falseRoutes, 0);
  }
});

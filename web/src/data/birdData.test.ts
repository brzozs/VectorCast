import test from 'node:test';
import assert from 'node:assert/strict';
import { birdReportForState, parseBirdObservations, birdCastDashboard, loadBirdObservations } from './birdData.ts';

const fixture = {
  generated_at: '2026-12-21T12:00:00Z', stale_after: '2026-12-22T12:00:00Z',
  window_start: '2026-12-14', window_end: '2026-12-20',
  source: { name: 'iNaturalist', url: 'https://www.inaturalist.org/', status: 'partial' },
  states: { 'US-NY': { count: 0, status: 'available' }, 'US-CA': { count: 100, status: 'available' }, 'US-NJ': { count: null, status: 'unavailable' } },
};
test('zero is a real report count, unknown is not zero', () => {
  const data = parseBirdObservations(fixture);
  assert.equal(birdReportForState(data, 'NY').count, 0);
  assert.equal(birdReportForState(data, 'CA').count, 100);
  assert.equal(birdReportForState(data, 'NJ').count, null);
  assert.equal(birdReportForState(data, 'AK').status, 'unavailable');
});
test('rejects negative or missing counts and invalid observation windows', () => {
  for (const count of [-1, 1.5, null, '100']) {
    assert.throws(() => parseBirdObservations({ ...fixture, states: { 'US-NY': { count, status: 'available' } } }));
  }
  assert.throws(() => parseBirdObservations({ ...fixture, window_end: '2026-02-30' }));
  assert.throws(() => parseBirdObservations({ ...fixture, stale_after: fixture.generated_at }));
});
test('reports are loaded from the supplied Pages subpath and no unsupported dashboard is linked', async () => {
  const url = 'https://example.test/VectorCast/data/bird-observations.json';
  const data = await loadBirdObservations(url, undefined, (async (input) => {
    assert.equal(input, url);
    return new Response(JSON.stringify(fixture));
  }) as typeof fetch);
  assert.equal(data.states['US-CA'].count, 100);
  assert.equal(birdCastDashboard('NY'), 'https://dashboard.birdcast.org/region/US-NY');
  assert.equal(birdCastDashboard('AK'), null);
  assert.equal(birdCastDashboard('HI'), null);
});

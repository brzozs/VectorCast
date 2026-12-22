import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { getStateBounds, stateContainsCoordinate } from './regionFocus.ts';
import type { StateFeature } from './regionFocus.ts';
import type { StateBoundaries } from './mapTypes';

const states: StateBoundaries = JSON.parse(readFileSync(new URL('../../public/data/states.geojson', import.meta.url), 'utf8'));

test('state bounds wrap Alaska at the antimeridian rather than fitting most of the world', () => {
  for (const state of states.features) {
    const [[west, south], [east, north]] = getStateBounds(state);
    assert.ok(east > west && east - west < 80);
    assert.ok(north > south && north - south < 40);
  }
});

test('regional containment preserves polygon holes and antimeridian crossings', () => {
  const state: StateFeature = { type: 'Feature', properties: { code: 'EX', name: 'Example', fips: '00', center: [180, 1] },
    geometry: { type: 'Polygon', coordinates: [[[179, 0], [-179, 0], [-179, 2], [179, 2], [179, 0]],
      [[179.5, 0.5], [-179.5, 0.5], [-179.5, 1.5], [179.5, 1.5], [179.5, 0.5]]] } };
  assert.equal(stateContainsCoordinate(state, [179.2, 1]), true);
  assert.equal(stateContainsCoordinate(state, [-179.2, 1]), true);
  assert.equal(stateContainsCoordinate(state, [180, 1]), false);
  assert.equal(stateContainsCoordinate(state, [0, 1]), false);
});

test('statewide geography has all 50 states and DC with unique codes', () => {
  assert.equal(states.features.length, 51);
  assert.equal(new Set(states.features.map(feature => feature.properties.code)).size, 51);
  for (const code of ['AK', 'HI', 'DC', 'NY']) assert.ok(states.features.some(state => state.properties.code === code));
});

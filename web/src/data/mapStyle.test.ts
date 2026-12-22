import assert from 'node:assert/strict';
import test from 'node:test';
import { createMapStyle } from '../map/mapStyle.ts';

test('the statewide map has no county, town, heatmap or illustrative flight sources', () => {
  const style = createMapStyle({ type: 'FeatureCollection', features: [] }, '/VectorCast/');
  assert.deepEqual(Object.keys(style.sources), ['countries', 'states', 'state-label-points']);
  assert.equal(style.layers.some((layer) => /county|town|heatmap|migration|risk/.test(layer.id)), false);
  for (const layer of style.layers.filter((layer) => layer.id === 'selected-state-outline' || layer.id.startsWith('surrounding-state-'))) {
    assert.equal(layer.layout?.visibility, 'none', layer.id);
  }
  assert.equal(style.layers.some((layer) => layer.id === 'states-raised'), true);
  const suitability = style.layers.find(layer => layer.id === 'state-suitability-labels');
  assert.ok(suitability?.type === 'symbol');
  assert.deepEqual(suitability.layout?.['text-field'], ['concat', ['to-string', ['get', 'suitability_percent']], '/100']);
  const birdReports = style.layers.find(layer => layer.id === 'state-report-labels');
  assert.ok(birdReports?.type === 'symbol');
  assert.deepEqual(birdReports.layout?.['text-field'], ['concat', ['to-string', ['get', 'bird_reports']], ' reports']);
  assert.equal(style.sources.countries.type === 'geojson' && style.sources.countries.data, '/VectorCast/data/countries.geojson');
});

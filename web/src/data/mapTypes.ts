import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson';

export interface StateProperties { code: string; name: string; fips: string; center: [number, number] }
export type StateBoundaries = FeatureCollection<Polygon | MultiPolygon, StateProperties>;
export type VisibleLayers = Record<'bird_activity' | 'tick_activity', boolean>;

export const layerDefinitions: { id: keyof VisibleLayers; label: string; description: string; color: string }[] = [
  { id: 'bird_activity', label: 'Bird observations', description: 'Recent iNaturalist reports', color: '#ccdbaf' },
  { id: 'tick_activity', label: 'Weather suitability', description: 'Experimental index, 0–100', color: '#e8b66e' },
];

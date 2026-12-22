import { useEffect, useMemo, useRef, useState } from 'react';
import { Map as MapLibreMap, GeoJSONSource, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { Focus, Minus, Plus } from 'lucide-react';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { StateBoundaries, VisibleLayers } from '../data/mapTypes';
import { birdReportForState, type BirdObservations } from '../data/birdData';
import { buildEcologyMapData, interpolateStateActivity, type EcologyStateFrame, type WeatherFrame } from '../data/ecologyData';
import { createMapStyle, createStateColorExpression, createStateHeightExpression, createStateLabelHeightExpression } from './mapStyle';
import { getStateBounds } from '../data/regionFocus';
import { getElapsedAnimationSeconds } from '../data/animationTiming';

setWorkerUrl(workerUrl);

interface MapCanvasProps {
  stateBoundaries: StateBoundaries;
  selectedStateCode: string | null;
  weatherFrame: WeatherFrame | null;
  birdObservations: BirdObservations | null;
  visibleLayers: VisibleLayers;
  onSelectState: (stateCode: string | null) => void;
}

export default function MapCanvas({ stateBoundaries, selectedStateCode, weatherFrame, birdObservations, visibleLayers, onSelectState }: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const selectStateRef = useRef(onSelectState);
  const displayedStatesRef = useRef<EcologyStateFrame | null>(null);
  const previousForecastDateRef = useRef<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const selectedState = useMemo(() => stateBoundaries.features.find((state) => state.properties.code === selectedStateCode), [stateBoundaries, selectedStateCode]);

  useEffect(() => { selectStateRef.current = onSelectState; }, [onSelectState]);

  useEffect(() => {
    if (!containerRef.current) return;
    setMapReady(false);
    let map: MapLibreMap;
    let disposed = false;
    try {
      map = new MapLibreMap({ container: containerRef.current, style: createMapStyle(stateBoundaries),
        center: [-97, 37.7], zoom: 3.7, pitch: 52, bearing: -12, minZoom: 1.2, maxZoom: 10, maxPitch: 65,
        dragRotate: { around: 'center', movement: 'linear' }, dragPan: true, scrollZoom: true,
        pitchWithRotate: true, pitchSpeed: -0.35, rotateSpeed: 0.4, attributionControl: { compact: true },
        crossSourceCollisions: false, fadeDuration: 350, canvasContextAttributes: { antialias: true } });
      mapRef.current = map;
    } catch {
      setMapError('The interactive map needs WebGL. Choose a state to read its data.'); return;
    }
    map.on('load', () => { if (!disposed) setMapReady(true); });
    const visibleStateLayer = () => map.getLayoutProperty('states-raised', 'visibility') === 'none' ? 'states' : 'states-raised';
    map.on('click', (event) => {
      if (!map.getLayer(visibleStateLayer())) return;
      const stateCode = map.queryRenderedFeatures(event.point, { layers: [visibleStateLayer()] })[0]?.properties.code;
      if (typeof stateCode === 'string') selectStateRef.current(stateCode);
    });
    map.on('mousemove', (event) => { if (map.isStyleLoaded()) map.getCanvas().style.cursor = map.queryRenderedFeatures(event.point, { layers: [visibleStateLayer()] }).length ? 'pointer' : ''; });
    map.on('mouseout', () => { map.getCanvas().style.cursor = ''; });
    map.on('webglcontextlost', () => { if (!disposed) setMapError('The map lost its graphics connection. Reload or choose a state to read its data.'); });
    map.on('error', (event) => { if (!disposed && event.error.message.includes('countries.geojson')) setMapError('The base map could not load. Refresh to retry.'); });
    return () => { disposed = true; mapRef.current = null; displayedStatesRef.current = null; map.remove(); };
  }, [stateBoundaries]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const previousStates = displayedStatesRef.current;
    const dayHasChanged = previousForecastDateRef.current !== weatherFrame?.date;
    previousForecastDateRef.current = weatherFrame?.date ?? null;
    const targetStates = buildEcologyMapData(stateBoundaries, weatherFrame).states;
    let animationFrameId = 0;
    const startedAt = performance.now();
    let lastUpdate = 0;
    const applyStates = (states: EcologyStateFrame) => {
      displayedStatesRef.current = states;
      for (const state of states.features) map.setFeatureState({ source: 'states', id: state.properties.code }, {
        questing_suitability: state.properties.questing_suitability, display_height: state.properties.display_height });
      (map.getSource('state-label-points') as GeoJSONSource).setData({ type: 'FeatureCollection', features: states.features.map((state) => ({
        type: 'Feature', geometry: { type: 'Point', coordinates: state.properties.center },
        properties: { ...state.properties,
          suitability_percent: state.properties.questing_suitability === null ? null : Math.round(state.properties.questing_suitability * 100),
          bird_reports: birdReportForState(birdObservations, state.properties.code).count,
        } })) });
    };
    const animate = (timestamp: number) => {
      const progress = Math.min(1, getElapsedAnimationSeconds(timestamp, startedAt) / 1.1);
      if (timestamp - lastUpdate > 30 || progress === 1) {
        applyStates(previousStates ? interpolateStateActivity(previousStates, targetStates, progress) : targetStates);
        lastUpdate = timestamp;
      }
      if (progress < 1) animationFrameId = requestAnimationFrame(animate);
    };
    const finishTransition = () => { cancelAnimationFrame(animationFrameId); applyStates(targetStates); };
    if (!previousStates || !weatherFrame || !dayHasChanged || document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) finishTransition();
    else animationFrameId = requestAnimationFrame(animate);
    document.addEventListener('visibilitychange', finishTransition);
    return () => { cancelAnimationFrame(animationFrameId); document.removeEventListener('visibilitychange', finishTransition); };
  }, [mapReady, weatherFrame, stateBoundaries, birdObservations]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    for (const layerId of ['selected-state-outline', 'surrounding-state-outlines', 'surrounding-state-names']) {
      map.setLayoutProperty(layerId, 'visibility', selectedState ? 'visible' : 'none');
    }
    for (const layerId of ['surrounding-state-outlines', 'surrounding-state-names']) map.setFilter(layerId, ['!=', ['get', 'code'], selectedStateCode ?? '']);
    const colors = createStateColorExpression(visibleLayers.tick_activity);
    map.setPaintProperty('states-raised', 'fill-extrusion-color', colors);
    map.setPaintProperty('states', 'fill-color', selectedState ? ['case', ['==', ['get', 'code'], selectedStateCode], colors, '#1d3026'] : colors);
    map.setLayoutProperty('states-raised', 'visibility', selectedState ? 'none' : 'visible');
    map.setPaintProperty('states-raised', 'fill-extrusion-height', createStateHeightExpression(visibleLayers.tick_activity));
    map.setPaintProperty('land', 'fill-color', selectedState ? '#172820' : '#293e31');
    map.setLayoutProperty('state-labels', 'visibility', selectedState ? 'none' : 'visible');
    map.setLayoutProperty('state-suitability-labels', 'visibility', !selectedState && visibleLayers.tick_activity ? 'visible' : 'none');
    map.setLayoutProperty('state-report-labels', 'visibility', !selectedState && visibleLayers.bird_activity ? 'visible' : 'none');
    for (const layerId of ['state-labels', 'state-suitability-labels', 'state-report-labels']) {
      map.setLayoutProperty(layerId, 'symbol-height-offset', createStateLabelHeightExpression(visibleLayers.tick_activity));
    }
    map.setLayoutProperty('state-report-labels', 'text-offset', visibleLayers.tick_activity ? [0, 2.8] : [0, 1.5]);
    map.setFilter('selected-state-outline', ['==', ['get', 'code'], selectedStateCode ?? '']);
  }, [mapReady, visibleLayers, selectedStateCode, selectedState]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (selectedState) {
      const camera = map.cameraForBounds(getStateBounds(selectedState), { absolutePadding: true, maxZoom: 8, pitch: 42, bearing: -12,
        padding: map.getContainer().clientWidth > 760 ? { top: 175, bottom: 235, left: 300, right: 75 } : { top: 190, bottom: 280, left: 36, right: 36 } });
      if (camera) {
        map.stop();
        map.easeTo({ ...camera, pitch: 42, bearing: -12, duration: 1000,
          easing: (progress) => progress * progress * (3 - 2 * progress) });
      }
    } else fitNationalView(map);
  }, [mapReady, selectedState]);

  function resetView() { onSelectState(null); if (!selectedStateCode && mapRef.current) fitNationalView(mapRef.current); }
  return <>
    <div className="map-canvas" ref={containerRef} aria-label="Interactive ecological map of the United States" />
    {!mapReady && !mapError && <div className="map-loading" role="status">Preparing your map…</div>}
    {mapError && <div className="map-fallback"><img src={`${import.meta.env.BASE_URL}data/us-states-preview.svg`} alt="Contiguous United States state boundaries; choose any state for data." /><p role="status">{mapError}</p></div>}
    <div className="map-navigation" aria-label="Map navigation">
      <button aria-label="Zoom in" disabled={!mapReady || !!mapError} onClick={() => mapRef.current?.zoomIn()}><Plus size={17} /></button>
      <button aria-label="Zoom out" disabled={!mapReady || !!mapError} onClick={() => mapRef.current?.zoomOut()}><Minus size={17} /></button>
      <button aria-label="Reset national view" disabled={!mapReady || !!mapError} onClick={resetView}><Focus size={17} /></button>
    </div>
  </>;
}

function fitNationalView(map: MapLibreMap) {
  map.fitBounds([[-126, 24], [-66, 50]], { absolutePadding: true,
    padding: window.innerWidth > 760 ? { top: 120, bottom: 140, left: 280, right: 65 } : { top: 140, bottom: 155, left: 24, right: 24 },
    pitch: 52, bearing: -12, duration: 650 });
}

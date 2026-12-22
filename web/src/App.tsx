import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Bird, Check, ChevronDown, Globe2, Layers2, MapPin, PanelLeftClose } from 'lucide-react';
import { layerDefinitions } from './data/mapTypes';
import type { StateBoundaries, VisibleLayers } from './data/mapTypes';
import { createForecastDays, loadEcologyAtlas, loadStateSnapshot, retainForecastDate, snapshotIsStale, type LoadedAtlas } from './data/ecologyData';
import type { EcologySnapshot } from '../../pipeline/contracts';
import { formatSourceTime, loadBirdObservations, type BirdObservations } from './data/birdData';
import { tickSuitabilityColorStops } from './map/mapStyle';
import MapCanvas from './map/MapCanvas';
import StateFocus from './components/StateFocus';
import TimeBar from './components/TimeBar';
import StatePicker from './components/StatePicker';

export default function App() {
  const [stateBoundaries, setStateBoundaries] = useState<StateBoundaries | null>(null);
  const [geographyError, setGeographyError] = useState(false);
  const [visibleLayers, setVisibleLayers] = useState<VisibleLayers>({ bird_activity: true, tick_activity: true });
  const [selectedStateCode, setSelectedStateCode] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [atlas, setAtlas] = useState<LoadedAtlas | null>(null);
  const atlasRef = useRef<LoadedAtlas | null>(null);
  const [birdObservations, setBirdObservations] = useState<BirdObservations | null>(null);
  const [birdError, setBirdError] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [stateResult, setStateResult] = useState<{ stateCode: string; generation: string; snapshot?: EcologySnapshot; error?: string } | null>(null);
  const [currentTime, setCurrentTime] = useState(() => new Date());
  const [layerPanelOpen, setLayerPanelOpen] = useState(() => window.innerWidth > 760);
  const stateSelectorRef = useRef<HTMLButtonElement>(null);
  const layerPanelTriggerRef = useRef<HTMLButtonElement>(null);
  const days = useMemo(() => createForecastDays(atlas?.manifest.dates ?? [], currentTime), [atlas, currentTime]);
  const activeDate = selectedDate;
  const selectedDateUnavailable = activeDate !== null && atlas !== null && !atlas.manifest.dates.includes(activeDate);
  const currentStateResult = stateResult?.stateCode === selectedStateCode && stateResult?.generation === atlas?.manifest.generated_at ? stateResult : null;
  const stateSnapshot = currentStateResult?.snapshot ?? null;
  const weatherFrame = atlas?.overview.frames.find((frame) => frame.date === activeDate) ?? null;
  const weatherStale = atlas !== null && snapshotIsStale(atlas.manifest, currentTime);
  const birdsStale = birdObservations !== null && snapshotIsStale(birdObservations, currentTime);
  const states = useMemo(() => [...(stateBoundaries?.features ?? [])].sort((first, second) => first.properties.name.localeCompare(second.properties.name)), [stateBoundaries]);
  const selectedState = states.find((state) => state.properties.code === selectedStateCode)?.properties;

  useEffect(() => {
    const abortController = new AbortController();
    fetch(`${import.meta.env.BASE_URL}data/states.geojson`, { signal: abortController.signal })
      .then((response) => { if (!response.ok) throw new Error('Geography request failed'); return response.json() as Promise<StateBoundaries>; })
      .then(setStateBoundaries)
      .catch(() => { if (!abortController.signal.aborted) setGeographyError(true); });
    return () => abortController.abort();
  }, []);

  useEffect(() => {
    const abortController = new AbortController();
    let requestInProgress = false;
    async function refreshAtlas() {
      if (requestInProgress || document.hidden) return;
      requestInProgress = true;
      try {
        const manifestUrl = new URL(`${import.meta.env.BASE_URL}data/ecology/latest.json`, window.location.href).href;
        const latestAtlas = await loadEcologyAtlas(manifestUrl, abortController.signal, fetch, atlasRef.current ?? undefined);
        if (!abortController.signal.aborted) {
          atlasRef.current = latestAtlas; setAtlas(latestAtlas); setDataError(null);
          setSelectedDate((currentDate) => retainForecastDate(currentDate, latestAtlas.manifest.dates));
        }
      } catch (error) {
        if (!abortController.signal.aborted) setDataError(error instanceof Error ? error.message : 'Ecology data could not load.');
      } finally { requestInProgress = false; }
    }
    void refreshAtlas();
    const refreshInterval = window.setInterval(refreshAtlas, 5 * 60 * 1000);
    const clockInterval = window.setInterval(() => setCurrentTime(new Date()), 60000);
    window.addEventListener('focus', refreshAtlas);
    document.addEventListener('visibilitychange', refreshAtlas);
    return () => { abortController.abort(); window.clearInterval(refreshInterval); window.clearInterval(clockInterval);
      window.removeEventListener('focus', refreshAtlas); document.removeEventListener('visibilitychange', refreshAtlas); };
  }, []);

  useEffect(() => {
    const abortController = new AbortController();
    let requestInProgress = false;
    async function refreshBirds() {
      if (requestInProgress || document.hidden) return;
      requestInProgress = true;
      try {
        const url = new URL(`${import.meta.env.BASE_URL}data/bird-observations.json`, window.location.href).href;
        const data = await loadBirdObservations(url, abortController.signal);
        if (!abortController.signal.aborted) { setBirdObservations(data); setBirdError(false); }
      } catch {
        if (!abortController.signal.aborted) setBirdError(true);
      } finally { requestInProgress = false; }
    }
    void refreshBirds();
    const interval = window.setInterval(refreshBirds, 5 * 60 * 1000);
    window.addEventListener('focus', refreshBirds);
    document.addEventListener('visibilitychange', refreshBirds);
    return () => {
      abortController.abort(); window.clearInterval(interval); window.removeEventListener('focus', refreshBirds);
      document.removeEventListener('visibilitychange', refreshBirds);
    };
  }, []);

  useEffect(() => {
    if (!atlas || !selectedStateCode) return;
    const abortController = new AbortController();
    const stateCode = selectedStateCode;
    const generation = atlas.manifest.generated_at;
    loadStateSnapshot(atlas, stateCode, abortController.signal)
      .then((snapshot) => { if (!abortController.signal.aborted) setStateResult({ stateCode, generation, snapshot }); })
      .catch(async (error) => {
        if (abortController.signal.aborted) return;
        if (error instanceof Error && error.message.includes('(404)')) {
          try {
            const latestAtlas = await loadEcologyAtlas(atlas.manifestUrl, abortController.signal, fetch, atlas);
            if (abortController.signal.aborted) return;
            if (latestAtlas.manifest.generated_at !== generation) { atlasRef.current = latestAtlas; setAtlas(latestAtlas); return; }
          } catch { if (abortController.signal.aborted) return; }
        }
        setStateResult({ stateCode, generation, error: error instanceof Error ? error.message : 'State data could not load.' });
      });
    return () => abortController.abort();
  }, [atlas, selectedStateCode]);

  function toggleLayer(layerId: keyof VisibleLayers) {
    setVisibleLayers((currentLayers) => ({ ...currentLayers, [layerId]: !currentLayers[layerId] }));
  }

  function leaveStateFocus() {
    setSelectedStateCode(null);
    if (!layerPanelOpen) layerPanelTriggerRef.current?.focus();
    else stateSelectorRef.current?.focus();
  }

  return <main className={`app-shell ${selectedState ? 'state-is-focused' : ''}`}>
    <h1 className="sr-only">VectorCast ecological map</h1>
    <a className="skip-link" href="#state-selector">Choose a region</a>
    {stateBoundaries && <MapCanvas stateBoundaries={stateBoundaries} selectedStateCode={selectedStateCode} weatherFrame={weatherFrame} birdObservations={birdObservations} visibleLayers={visibleLayers} onSelectState={setSelectedStateCode} />}
    {geographyError && <div className="map-loading" role="alert">The map boundaries could not load. Refresh the page to try again.</div>}
    <div className="map-vignette" />

    <header className="app-header">
      <a className="wordmark" href={import.meta.env.BASE_URL} aria-label="VectorCast home"><Bird size={30} strokeWidth={1.4} /><span>VectorCast<small>Weather &amp; wildlife evidence</small></span></a>
      {!selectedState && <div className="header-location"><Globe2 size={15} /><span>United States</span><span className="header-divider" />National overview</div>}
      <div className="source-freshness" aria-label="Data freshness">
        <span className={!atlas || weatherStale || dataError ? 'source-warning' : ''}>Weather snapshot {atlas ? `${weatherStale ? 'stale · ' : dataError ? 'refresh failed · ' : ''}${formatSourceTime(atlas.manifest.generated_at)}` : 'unavailable'}</span>
        <span className={!birdObservations || birdsStale || birdError || birdObservations.source.status !== 'available' ? 'source-warning' : ''}>Bird reports {birdObservations ? `${birdsStale ? 'stale · ' : birdError ? 'refresh failed · ' : birdObservations.source.status === 'partial' ? 'partial · ' : ''}${formatSourceTime(birdObservations.generated_at)}` : 'unavailable'}</span>
      </div>
    </header>

    {(!atlas || dataError || weatherStale || selectedDateUnavailable) && <p className="ecology-data-status" role={dataError ? 'alert' : 'status'}>
      {dataError ? `${dataError} ${atlas ? 'Showing the last loaded weather dataset.' : 'Weather snapshot unavailable.'}` : !atlas ? 'Loading published ecology data…' : ''}
      {weatherStale && ' Weather forecast snapshot is stale; values are last published, not current.'}
      {selectedDateUnavailable && ` The selected date, ${activeDate}, is no longer in the published forecast. Choose a date below.`}
    </p>}


    <button ref={layerPanelTriggerRef} className="layer-panel-trigger" aria-hidden={layerPanelOpen} inert={layerPanelOpen} aria-expanded={layerPanelOpen} aria-controls="map-layers" onClick={() => { setLayerPanelOpen(true); requestAnimationFrame(() => stateSelectorRef.current?.focus()); }}><Layers2 size={16} />Map layers<ChevronDown size={14} /></button>
    <aside className="layer-panel" aria-hidden={!layerPanelOpen} inert={!layerPanelOpen} id="map-layers" aria-label="Map layers and region selection">
      <div className="layer-panel-heading"><h2>Explore the map</h2><button className="layer-panel-close icon-button" aria-label="Minimize Explore the map" title="Minimize Explore the map" onClick={() => { setLayerPanelOpen(false); requestAnimationFrame(() => layerPanelTriggerRef.current?.focus()); }}><PanelLeftClose size={17} /></button></div>
      <StatePicker states={states.map((state) => state.properties)} selectedStateCode={selectedStateCode} selectorButtonRef={stateSelectorRef} onSelectState={(stateCode) => { setSelectedStateCode(stateCode); if (window.innerWidth <= 760) setLayerPanelOpen(false); }} />
      <div className="layer-section-label"><span>Layers</span><span>Source data</span></div>
      <div className="layer-options">
        {layerDefinitions.map((layer) => <label className={`layer-option ${visibleLayers[layer.id] ? 'layer-is-active' : ''}`} key={layer.id}>
          <input type="checkbox" checked={visibleLayers[layer.id]} onChange={() => toggleLayer(layer.id)} aria-label={layer.label} />
          <span className="layer-checkbox" style={{ '--layer-color': layer.color } as CSSProperties}><Check size={12} strokeWidth={2.5} /></span>
          <span className="layer-copy"><strong>{layer.label}</strong><small>{layer.description}</small></span>
        </label>)}
      </div>
      <div className="panel-note"><MapPin size={14} /><p>Select any of the 50 states or DC. These are statewide summaries, not local or disease-risk predictions.</p></div>
    </aside>

    <div className="map-legend" aria-label="Map legend">
      {visibleLayers.tick_activity && <><span className="legend-title">Weather suitability index</span><div className="legend-ramp" style={{ background: `linear-gradient(90deg, ${tickSuitabilityColorStops.map(({ value, color }) => `${color} ${value * 100}%`).join(', ')})` }} /><div className="legend-labels"><span>0 · Lower</span><span>100 · Higher</span></div><span className="legend-state-height">State mean · experimental, not disease risk{weatherStale ? ' · stale' : ''}</span></>}
      {visibleLayers.bird_activity && <div className="legend-flyway"><Bird size={15} /><span>Bird report counts{birdsStale || birdError ? ' · stale/unavailable' : ''}. Zoom in or choose a state.</span></div>}
    </div>

    {days.length > 0 && <TimeBar days={days} selectedDate={selectedDate} onSelectDate={setSelectedDate} />}
    {selectedState && <StateFocus selectedState={selectedState} selectedDate={activeDate} snapshot={stateSnapshot} weatherFrame={weatherFrame} weatherStale={weatherStale || !!dataError} birdObservations={birdObservations} birdsStale={birdsStale || birdError} error={currentStateResult?.error ?? null} onBack={leaveStateFocus} />}

  </main>;
}

import { useEffect, useRef } from 'react';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import type { EcologySnapshot } from '../../../pipeline/contracts';
import type { StateProperties } from '../data/mapTypes';
import type { WeatherFrame } from '../data/ecologyData';
import { birdCastDashboard, birdReportForState, type BirdObservations } from '../data/birdData';

interface StateFocusProps {
  selectedState: StateProperties;
  selectedDate: string | null;
  snapshot: EcologySnapshot | null;
  weatherFrame: WeatherFrame | null;
  weatherStale: boolean;
  birdObservations: BirdObservations | null;
  birdsStale: boolean;
  error: string | null;
  onBack: () => void;
}

export default function StateFocus({ selectedState, selectedDate, snapshot, weatherFrame, weatherStale, birdObservations, birdsStale, error, onBack }: StateFocusProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { headingRef.current?.focus(); }, [selectedState.code]);
  const statewidePoints = weatherFrame?.weather_suitability.features.filter((point) => point.properties.state_code === selectedState.code) ?? [];
  const validPoints = statewidePoints.filter((point) => point.properties.questing_suitability !== null);
  const averageSuitability = validPoints.length ? validPoints.reduce((total, point) => total + point.properties.questing_suitability!, 0) / validPoints.length : null;
  const predictedCount = validPoints.filter((point) => point.properties.is_predicted).length;
  const frame = snapshot?.frames.find((candidate) => candidate.date === selectedDate);
  const conditions = (frame?.weather_suitability.features ?? []).flatMap(point =>
    point.properties.questing_suitability !== null && !point.properties.is_predicted && point.properties.conditions_at_peak
      ? [point.properties.conditions_at_peak] : []);
  const average = (values: (number | null | undefined)[]) => {
    const valid = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    return valid.length ? valid.reduce((total, value) => total + value, 0) / valid.length : null;
  };
  const soilTemperature = average(conditions.map(value => value.soil_temperature_c));
  const humidity = average(conditions.map(value => value.relative_humidity_percent));
  const report = birdReportForState(birdObservations, selectedState.code);
  const birdCast = birdCastDashboard(selectedState.code);
  return <>
    <section className="state-focus-heading" aria-labelledby="state-focus-title">
      <button onClick={onBack}><ArrowLeft size={13} />All states</button>
      <h2 id="state-focus-title" tabIndex={-1} ref={headingRef}>{selectedState.name}</h2>
      <p>Statewide overview{selectedDate && ` · ${new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${selectedDate}T12:00:00Z`))}`} · {weatherFrame?.outlook === 'lower_confidence' ? 'Lower confidence outlook' : 'Weather forecast'}</p>
    </section>
    <section className="state-source-status" aria-label="Statewide ecological evidence">
      <div>
        <h3>Weather suitability</h3>
        <strong className="evidence-value">{averageSuitability === null ? 'Unavailable' : `${Math.round(averageSuitability * 100)}/100`}</strong>
        <p>Experimental tick questing conditions from <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a> · not a survival or disease probability.{weatherStale && ' Last published weather may be stale.'}</p>
        {!!validPoints.length && <p>{validPoints.length}/{statewidePoints.length} reference samples{predictedCount > 0 ? ` · ${predictedCount} estimated` : ''}.</p>}
        {error ? <p role="status">Weather details unavailable.</p> : !snapshot ? <p>Weather details unavailable or loading.</p> : <p>Mean peak conditions: soil {soilTemperature == null ? 'unavailable' : `${soilTemperature.toFixed(1)}°C`} · RH {humidity == null ? 'unavailable' : `${Math.round(humidity)}%`}</p>}
      </div>
      <div>
        <h3>Bird observations</h3>
        <strong className="evidence-value">{report.count === null ? 'Unavailable' : `${report.count.toLocaleString('en-US')} reports`}</strong>
        {birdObservations && <p>{birdObservations.window_start} – {birdObservations.window_end} · <a href="https://www.inaturalist.org/" target="_blank" rel="noopener noreferrer">iNaturalist</a> · Research Grade, CC0{birdsStale ? ' · stale or refresh failed' : ''}</p>}
        <p>Reported observations only, not bird abundance, landings or migration counts. Independent of the weather index.</p>
        {birdCast ? <p><a href={birdCast} target="_blank" rel="noopener noreferrer">BirdCast nocturnal overflight <ExternalLink size={11} aria-hidden="true" /></a> · Seasonal, Mar 1–Jun 15 and Aug 1–Nov 15.</p> : <p>BirdCast radar dashboard does not cover this state.</p>}
      </div>
    </section>
  </>;
}

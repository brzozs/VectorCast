/** Aggregated public observation reports, independent of weather forecasts. */
export interface BirdReport {
  count: number | null;
  status: 'available' | 'unavailable';
}

export interface BirdObservations {
  generated_at: string;
  stale_after: string;
  window_start: string;
  window_end: string;
  source: { name: string; url: string; status: 'available' | 'partial' | 'unavailable' };
  states: Record<string, BirdReport>;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function validDay(value: unknown): value is string {
  return validDate(value) && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(value).toISOString().slice(0, 10) === value;
}

export function parseBirdObservations(value: unknown): BirdObservations {
  if (!isObject(value) || !validDate(value.generated_at) || !validDate(value.stale_after)
    || Date.parse(value.stale_after) <= Date.parse(value.generated_at)
    || !validDay(value.window_start) || !validDay(value.window_end)
    || value.window_end < value.window_start || !isObject(value.source) || value.source.name !== 'iNaturalist'
    || value.source.url !== 'https://www.inaturalist.org/'
    || !['available', 'partial', 'unavailable'].includes(String(value.source.status))
    || !isObject(value.states)) {
    throw new Error('Invalid bird observations dataset.');
  }
  for (const [code, report] of Object.entries(value.states)) {
    if (!/^US-[A-Z]{2}$/.test(code) || !isObject(report)
      || !(report.status === 'available' && typeof report.count === 'number' && Number.isSafeInteger(report.count) && report.count >= 0
        || report.status === 'unavailable' && report.count === null)) {
      throw new Error('Invalid statewide bird report.');
    }
  }
  return value as unknown as BirdObservations;
}

export async function loadBirdObservations(url: string, signal?: AbortSignal, request: typeof fetch = fetch): Promise<BirdObservations> {
  const response = await request(url, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error(`Bird observations request failed (${response.status}).`);
  return parseBirdObservations(await response.json());
}

export function birdReportForState(dataset: BirdObservations | null, code: string): BirdReport {
  return dataset?.states[`US-${code}`] ?? { count: null, status: 'unavailable' };
}

export function formatSourceTime(value: string): string {
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC', timeZoneName: 'short' }).format(new Date(value));
}

export function birdCastDashboard(code: string): string | null {
  // Published dashboards cover the contiguous US + DC, not Alaska or Hawaii.
  return /^[A-Z]{2}$/.test(code) && !['AK', 'HI'].includes(code) ? `https://dashboard.birdcast.org/region/US-${code}` : null;
}

import { measureAsyncLoadPerf } from './load-perf';

export const SPORET_API_BASE_URL =
  'https://ags.sporet.no/arcgis/rest/services/Sporet_simple/MapServer';

export const SPORET_PUBLIC_API_BASE_URL = 'https://api.sporet.no/loypeapi/publicfree';

export const SPORET_LAYER_IDS = {
  destinations: 4,
  trails: 6,
};

export const TRAIL_TYPE_STYLES = {
  20: {
    color: '#2d7ff9',
    label: 'Floodlit',
  },
  30: {
    color: '#17915f',
    label: 'Machine groomed',
  },
  40: {
    color: '#c67a10',
    label: 'Scooter trail',
  },
  50: {
    color: '#7e57c2',
    label: 'Historic trail',
  },
  60: {
    color: '#c2417c',
    label: 'Ungroomed trail',
  },
  default: {
    color: '#4f5b67',
    label: 'Other trail',
  },
};

export const DESTINATION_PREP_STYLES = {
  20: {
    color: '#20bf55',
    label: 'Prepared within 6 hours',
  },
  30: {
    color: '#157f3b',
    label: 'Prepared more than 6 hours ago',
  },
  40: {
    color: '#f08c24',
    label: 'Prepared more than 18 hours ago',
  },
  50: {
    color: '#7e57c2',
    label: 'Prepared more than 48 hours ago',
  },
  60: {
    color: '#d64545',
    label: 'Prepared more than 14 days ago',
  },
  70: {
    color: '#7d8894',
    label: 'Not prepared this season',
  },
  default: {
    color: '#52606d',
    label: 'Preparation status unknown',
  },
};

export function getSporetApiBaseUrl() {
  return process.env.SPORET_API_BASE_URL || SPORET_API_BASE_URL;
}

export function parseIntegerParam(value) {
  if (Array.isArray(value)) {
    return null;
  }

  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (!/^\d+$/.test(String(value))) {
    return null;
  }

  return Number(value);
}

export async function fetchSporetGeoJson(layerId, queryParams) {
  const searchParams = new URLSearchParams({
    returnGeometry: 'true',
    f: 'geojson',
    ...queryParams,
  });
  const requestUrl = `${getSporetApiBaseUrl()}/${layerId}/query?${searchParams.toString()}`;
  const response = await measureAsyncLoadPerf(`sporet layer ${layerId} fetch`, () =>
    fetch(requestUrl)
  );

  if (!response.ok) {
    throw new Error(`Sporet API request failed: ${response.status}`);
  }

  const data = await measureAsyncLoadPerf(`sporet layer ${layerId} parse`, () => response.json());

  // ArcGIS reports query failures as HTTP 200 with an error body.
  if (data.error) {
    throw new Error(`Sporet API query failed: ${data.error.code} ${data.error.message}`);
  }

  return data;
}

export async function fetchSporetPublicApi(path) {
  const response = await fetch(`${SPORET_PUBLIC_API_BASE_URL}/${path}`, {
    signal: AbortSignal.timeout(4000),
  });

  if (!response.ok) {
    throw new Error(`Sporet public API request failed: ${response.status}`);
  }

  return response.json();
}

// Keys are Sporet layer 6 codes. Values are the trailtypesymbol codes of the app contract
// (TRAIL_TYPE_STYLES), which the web and iOS clients share.
const TRAIL_TYPE_BY_SPORET_CODE = {
  10: 30,
  11: 20,
  12: 30,
  13: 20,
  20: 40,
  21: 40,
  22: 40,
  23: 40,
  30: 60,
  31: 60,
  40: 50,
};

export function normalizeTrailProperties(properties) {
  const { trailtypesymbol: sporetType, prepsymbol } = properties;
  const trailtypesymbol = TRAIL_TYPE_BY_SPORET_CODE[sporetType] ?? null;
  const prepVariant = prepsymbol % 10;

  return {
    ...properties,
    trailtypesymbol,
    // The last digit (0 to 3) is a trail variant. The tens hold the freshness.
    prepsymbol: prepVariant <= 3 && prepsymbol ? prepsymbol - prepVariant : prepsymbol,
    has_floodlight: trailtypesymbol !== null && sporetType % 2 === 1,
    is_scootertrail: trailtypesymbol === 40,
  };
}
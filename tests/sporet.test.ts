import { describe, expect, it, vi } from 'vitest';
import {
  fetchSporetGeoJson,
  fetchSporetPublicApi,
  normalizeTrailProperties,
  parseIntegerParam,
  SPORET_API_BASE_URL,
  TRAIL_TYPE_STYLES,
} from '../lib/sporet';

describe('sporet helpers', () => {
  it('parses integer params defensively', () => {
    expect(parseIntegerParam(undefined)).toBeUndefined();
    expect(parseIntegerParam('12')).toBe(12);
    expect(parseIntegerParam('001')).toBe(1);
    expect(parseIntegerParam('abc')).toBeNull();
    expect(parseIntegerParam(['12'])).toBeNull();
  });

  it('shapes sporet geojson requests', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ type: 'FeatureCollection', features: [] }),
    });

    vi.stubGlobal('fetch', fetchMock);

    const response = await fetchSporetGeoJson(6, { where: '1=1', outFields: 'id' });

    expect(response.features).toEqual([]);
    expect(fetchMock).toHaveBeenCalledWith(
      `${SPORET_API_BASE_URL}/6/query?returnGeometry=true&f=geojson&where=1%3D1&outFields=id`
    );
  });

  it('throws when sporet responds with an error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
      })
    );

    await expect(fetchSporetGeoJson(4, { where: '1=1' })).rejects.toThrow(
      'Sporet API request failed: 503'
    );
    await expect(fetchSporetPublicApi('skisegments/1/info')).rejects.toThrow(
      'Sporet public API request failed: 503'
    );
  });

  it('throws when ArcGIS reports an error with HTTP 200', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ error: { code: 400, message: 'Failed to execute query.' } }),
      })
    );

    await expect(fetchSporetGeoJson(6, { where: '1=1' })).rejects.toThrow(
      'Sporet API query failed: 400 Failed to execute query.'
    );
  });

  it('labels trail type 60 as ungroomed', () => {
    expect(TRAIL_TYPE_STYLES[60].label).toBe('Ungroomed trail');
  });

  it.each([
    [10, 30, 30, 30, false, false],
    [11, 71, 20, 70, true, false],
    [12, 50, 30, 50, false, false],
    [13, 20, 20, 20, true, false],
    [20, 32, 40, 30, false, true],
    [21, 73, 40, 70, true, true],
    [22, 40, 40, 40, false, true],
    [23, 60, 40, 60, true, true],
    [30, 70, 60, 70, false, false],
    [31, 70, 60, 70, true, false],
    [40, 72, 50, 70, false, false],
    [-1, 99, null, 99, false, false],
    [null, null, null, null, false, false],
  ])(
    'normalizes trail type %s and preparation %s',
    (type, prep, trailtypesymbol, prepsymbol, has_floodlight, is_scootertrail) => {
      expect(
        normalizeTrailProperties({ id: 1, trailtypesymbol: type, prepsymbol: prep })
      ).toEqual({ id: 1, trailtypesymbol, prepsymbol, has_floodlight, is_scootertrail });
    }
  );
});
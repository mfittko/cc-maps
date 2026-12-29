import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/sporet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/sporet')>()),
  fetchSporetGeoJson: vi.fn(),
}));

import handler from '../pages/api/trails';
import { fetchSporetGeoJson } from '../lib/sporet';

function createRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe('/api/trails', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unsupported methods', async () => {
    const res = createRes();
    await handler({ method: 'POST', query: {} }, res);

    expect(res.statusCode).toBe(405);
    expect(res.headers.Allow).toBe('GET');
  });

  it('rejects malformed destination ids', async () => {
    const res = createRes();
    await handler({ method: 'GET', query: { destinationid: 'abc' } }, res);

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toMatch(/positive integer/);
  });

  it('uses a bounded fallback query when no destination is provided', async () => {
    fetchSporetGeoJson.mockResolvedValue({ type: 'FeatureCollection', features: [] });
    const res = createRes();

    await handler({ method: 'GET', query: {} }, res);

    expect(fetchSporetGeoJson).toHaveBeenCalledWith(6, {
      where: '1=1',
      outFields:
        'id,destinationid,trailtypesymbol,prepsymbol',
      resultRecordCount: '250',
    });
    expect(res.headers['Cache-Control']).toBe('s-maxage=900, stale-while-revalidate=1800');
  });

  it('uses a bounded proximity query when current location coordinates are provided', async () => {
    fetchSporetGeoJson.mockResolvedValue({ type: 'FeatureCollection', features: [] });
    const res = createRes();

    await handler({ method: 'GET', query: { lng: '10.75', lat: '59.91' } }, res);

    expect(fetchSporetGeoJson).toHaveBeenCalledWith(6, {
      where: '1=1',
      outFields:
        'id,destinationid,trailtypesymbol,prepsymbol',
      geometry: '10.75,59.91',
      geometryType: 'esriGeometryPoint',
      inSR: '4326',
      spatialRel: 'esriSpatialRelIntersects',
      distance: '0.05',
      units: 'esriSRUnit_Kilometer',
      resultRecordCount: '25',
    });
  });

  it('uses a destination-scoped query when destinationid is valid', async () => {
    fetchSporetGeoJson.mockResolvedValue({ type: 'FeatureCollection', features: [] });
    const res = createRes();

    await handler({ method: 'GET', query: { destinationid: '12' } }, res);

    expect(fetchSporetGeoJson).toHaveBeenCalledWith(6, {
      where: 'destinationid=12',
      outFields:
        'id,destinationid,trailtypesymbol,prepsymbol',
    });
  });

  it('translates Sporet codes to the app contract', async () => {
    const feature = (trailtypesymbol, prepsymbol) => ({
      type: 'Feature',
      geometry: null,
      properties: { id: 1, trailtypesymbol, prepsymbol },
    });
    fetchSporetGeoJson.mockResolvedValue({
      type: 'FeatureCollection',
      features: [feature(11, 71), feature(30, 70)],
    });
    const res = createRes();

    await handler({ method: 'GET', query: { destinationid: '12' } }, res);

    expect(res.body.type).toBe('FeatureCollection');
    expect(res.body.features.map(({ properties }) => properties)).toEqual([
      { id: 1, trailtypesymbol: 20, prepsymbol: 70, has_floodlight: true, is_scootertrail: false },
      { id: 1, trailtypesymbol: 60, prepsymbol: 70, has_floodlight: false, is_scootertrail: false },
    ]);
  });

  it('rejects partial or invalid proximity coordinates', async () => {
    const partialRes = createRes();
    await handler({ method: 'GET', query: { lng: '10.75' } }, partialRes);

    expect(partialRes.statusCode).toBe(400);
    expect(partialRes.body.error).toMatch(/provided together/);

    const invalidRes = createRes();
    await handler({ method: 'GET', query: { lng: '999', lat: '59.91' } }, invalidRes);

    expect(invalidRes.statusCode).toBe(400);
    expect(invalidRes.body.error).toMatch(/valid coordinates/);

    const arrayRes = createRes();
    await handler({ method: 'GET', query: { lng: ['10.75'], lat: '59.91' } }, arrayRes);

    expect(arrayRes.statusCode).toBe(400);
    expect(arrayRes.body.error).toMatch(/valid coordinates/);
  });

  it('returns a 500 without a Cache-Control header when the upstream call fails', async () => {
    fetchSporetGeoJson.mockRejectedValue(new Error('boom'));
    const res = createRes();

    await handler({ method: 'GET', query: { destinationid: '12' } }, res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: 'boom' });
    expect(res.headers).not.toHaveProperty('Cache-Control');
  });

  it('returns a 500 without a Cache-Control header when the upstream body has no features', async () => {
    fetchSporetGeoJson.mockResolvedValue({});
    const res = createRes();

    await handler({ method: 'GET', query: { destinationid: '12' } }, res);

    expect(res.statusCode).toBe(500);
    expect(res.headers).not.toHaveProperty('Cache-Control');
  });
});
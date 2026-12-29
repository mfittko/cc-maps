import { afterEach, describe, expect, it, vi } from 'vitest';
import handler from '../pages/api/trail-details';

function stubApi(responses) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) => {
      const body = responses[url.split('/publicfree/')[1]];
      return { ok: body !== undefined, status: body === undefined ? 503 : 200, json: async () => body };
    })
  );
}

async function request(query, method = 'GET') {
  const res = {
    statusCode: 200,
    headers: {} as Record<string, string>,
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
  await handler({ method, query }, res);
  return res;
}

const info = { id: 7, warningText: 'Thin ice' };

describe('/api/trail-details', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('rejects unsupported methods and invalid ids', async () => {
    expect((await request({ id: '7' }, 'POST')).statusCode).toBe(405);
    expect((await request({})).statusCode).toBe(400);
    expect((await request({ id: '7/../8' })).statusCode).toBe(400);
    expect((await request({ id: '0' })).statusCode).toBe(400);
  });

  it('returns the warning and the disciplines of the matching segment', async () => {
    stubApi({
      'skisegments/7/info': info,
      'skisegments/7/details': [{ id: 90 }, { id: 91 }],
      'skiroutes/90/details': {
        skiTrailSegments: [
          { id: 6, hasClassic: false, hasSkating: true },
          { id: 7, hasClassic: true, hasSkating: false },
        ],
      },
    });
    const res = await request({ id: '7' });

    expect(res.body).toEqual({ id: 7, warningtext: 'Thin ice', has_classic: true, has_skating: false });
    expect(res.headers['Cache-Control']).toBe('s-maxage=900, stale-while-revalidate=1800');
  });

  it('omits disciplines and stays cacheable when no route contains the trail', async () => {
    stubApi({ 'skisegments/7/info': info, 'skisegments/7/details': [] });
    const res = await request({ id: '7' });

    expect(res.body).toEqual({ id: 7, warningtext: 'Thin ice' });
    expect(res.headers['Cache-Control']).toBe('s-maxage=900, stale-while-revalidate=1800');
  });

  it('omits disciplines when the route has no segment for the trail', async () => {
    stubApi({
      'skisegments/7/info': info,
      'skisegments/7/details': [{ id: 90 }],
      'skiroutes/90/details': { skiTrailSegments: [{ id: 6, hasClassic: true, hasSkating: true }] },
    });
    expect((await request({ id: '7' })).body).toEqual({ id: 7, warningtext: 'Thin ice' });
  });

  it.each([
    ['segment', {}],
    ['route', { 'skisegments/7/details': [{ id: 90 }] }],
  ])('keeps the warning without a Cache-Control header when the %s lookup fails', async (_, responses) => {
    stubApi({ 'skisegments/7/info': info, ...responses });
    const res = await request({ id: '7' });

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ id: 7, warningtext: 'Thin ice' });
    expect(res.headers).not.toHaveProperty('Cache-Control');
  });

  it('keeps the warning without a Cache-Control header when the route lookup stalls until its timeout', async () => {
    const timeout = new AbortController();
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal);
    stubApi({ 'skisegments/7/info': info, 'skisegments/7/details': [{ id: 90 }] });
    const answer = fetch;
    vi.stubGlobal('fetch', (url, options) => {
      if (!url.endsWith('skiroutes/90/details')) {
        return answer(url, options);
      }

      return new Promise((_, reject) => {
        options?.signal.addEventListener('abort', () => reject(options.signal.reason));
        timeout.abort();
      });
    });
    const res = await request({ id: '7' });
    timeoutSpy.mockRestore();

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ id: 7, warningtext: 'Thin ice' });
    expect(res.headers).not.toHaveProperty('Cache-Control');
  });

  it('returns a 500 without a Cache-Control header when the warning lookup fails', async () => {
    stubApi({ 'skisegments/7/details': [] });
    const res = await request({ id: '7' });

    expect(res.statusCode).toBe(500);
    expect(res.headers).not.toHaveProperty('Cache-Control');
  });
});

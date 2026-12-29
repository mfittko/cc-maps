import { fetchSporetPublicApi, parseIntegerParam } from '../../lib/sporet';

async function fetchTrailDisciplines(trailId) {
  const [route] = await fetchSporetPublicApi(`skisegments/${trailId}/details`);

  if (!route) {
    return {};
  }

  const { skiTrailSegments } = await fetchSporetPublicApi(`skiroutes/${route.id}/details`);
  const segment = skiTrailSegments.find(({ id }) => id === trailId);

  return { has_classic: segment?.hasClassic, has_skating: segment?.hasSkating };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const trailId = parseIntegerParam(req.query.id);

  if (!trailId) {
    return res.status(400).json({ error: 'id must be a positive integer' });
  }

  try {
    const [info, disciplines] = await Promise.all([
      fetchSporetPublicApi(`skisegments/${trailId}/info`),
      // A failed discipline lookup must not hide a trail warning.
      fetchTrailDisciplines(trailId).catch(() => null),
    ]);
    const details = { id: trailId, warningtext: info.warningText, ...disciplines };

    // A partial response stays uncached, so the flags return when Sporet recovers.
    if (disciplines) {
      res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=1800');
    }

    return res.status(200).json(details);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

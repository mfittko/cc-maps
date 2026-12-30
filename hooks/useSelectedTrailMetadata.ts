import { useEffect, useState } from 'react';
import type { TrailFeature, TrailProperties } from '../types/geo';

export function useSelectedTrailMetadata(selectedTrailFeature: TrailFeature | null): TrailProperties | null {
  const [metadata, setMetadata] = useState<TrailProperties | null>(null);
  const properties = selectedTrailFeature?.properties || null;
  const trailId = properties?.id;

  useEffect(() => {
    if (trailId == null) {
      return undefined;
    }

    let isCancelled = false;

    fetch(`/api/trail-details?id=${trailId}`)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Trail details request failed: ${response.status}`);
        }

        return response.json() as Promise<TrailProperties>;
      })
      .then((data) => {
        if (!isCancelled) {
          setMetadata(data);
        }
      })
      .catch((error) => {
        if (!isCancelled) {
          console.warn('Skipped trail warning and discipline lookup', error);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [trailId]);

  return properties && String(metadata?.id) === String(trailId)
    ? { ...properties, ...metadata }
    : properties;
}

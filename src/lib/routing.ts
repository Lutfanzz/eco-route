import type { RoadDisruption, RouteMetrics, WasteNode } from '@/types/ecoroute';

const EARTH_RADIUS_KM = 6371;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

export const haversineDistanceKm = (
  a: Pick<WasteNode, 'lat' | 'lng'>,
  b: Pick<WasteNode, 'lat' | 'lng'>
): number => {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const latitudeA = toRadians(a.lat);
  const latitudeB = toRadians(b.lat);
  const value =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(latitudeA) * Math.cos(latitudeB) * Math.sin(dLng / 2) ** 2;

  // Floating-point rounding can produce values just above 1 for coincident or
  // antipodal points. Clamping keeps the distance function finite and stable.
  const clampedValue = Math.min(1, Math.max(0, value));
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(clampedValue), Math.sqrt(1 - clampedValue));
};

export const fetchOsrmRoute = async (coordinates: [number, number][]): Promise<RouteMetrics> => {
  if (coordinates.length < 2) {
    throw new Error('OSRM route requires at least two coordinates');
  }

  if (coordinates.some(([lat, lng]) => !Number.isFinite(lat) || !Number.isFinite(lng))) {
    throw new Error('OSRM route contains invalid coordinates');
  }

  const path = coordinates.map(([lat, lng]) => `${lng},${lat}`).join(';');
  const response = await fetch(`https://router.project-osrm.org/route/v1/driving/${path}?overview=full&geometries=geojson&steps=false`);
  if (!response.ok) throw new Error('OSRM route request failed');
  const data = await response.json() as {
    code?: string;
    routes: Array<{ distance: number; duration: number; geometry: { coordinates: [number, number][] } }>;
  };
  if (data.code && data.code !== 'Ok') throw new Error(`OSRM returned ${data.code}`);
  const route = data.routes[0];
  if (!route || !route.geometry?.coordinates?.length) throw new Error('OSRM returned no route');

  return { mode: 'ECO_OPTIMIZED', coordinates: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]), visitedNodeIds: [], totalDistanceKm: route.distance / 1000, estimatedDurationMin: route.duration / 60, totalPayloadKg: 0, fuelConsumedLiter: route.distance / 1000 * 0.35, carbonEmissionKg: route.distance / 1000 * 0.35 * 2.68 };
};

/** Local fallback used when OSRM is unavailable or rate-limits the request. */
export const buildFallbackRoute = (coordinates: [number, number][]): RouteMetrics => {
  const totalDistanceKm = coordinates.reduce((total, coordinate, index) => {
    if (index === 0) return total;
    return total + haversineDistanceKm(
      { lat: coordinates[index - 1][0], lng: coordinates[index - 1][1] },
      { lat: coordinate[0], lng: coordinate[1] },
    );
  }, 0);

  return {
    mode: 'ECO_OPTIMIZED',
    coordinates,
    visitedNodeIds: [],
    totalDistanceKm,
    // Conservative urban fallback: 25 km/h.
    estimatedDurationMin: totalDistanceKm * 2.4,
    totalPayloadKg: 0,
    fuelConsumedLiter: totalDistanceKm * 0.35,
    carbonEmissionKg: totalDistanceKm * 0.35 * 2.68,
  };
};

const routeDistance = (route: WasteNode[], destination?: WasteNode): number => {
  const points = destination ? [...route, destination] : route;
  return points.reduce(
    (total, node, index) => index === 0 ? total : total + haversineDistanceKm(points[index - 1], node),
    0
  );
};

const twoOpt = (route: WasteNode[], destination?: WasteNode): WasteNode[] => {
  let best = [...route];
  let improved = true;

  while (improved) {
    improved = false;
    const currentDistance = routeDistance(best, destination);

    // Keep the first stop fixed. The caller evaluates possible first stops,
    // while 2-opt improves the remainder without changing the route anchor.
    for (let start = 1; start < best.length - 1; start += 1) {
      for (let end = start + 1; end < best.length; end += 1) {
        const candidate = [...best.slice(0, start), ...best.slice(start, end + 1).reverse(), ...best.slice(end + 1)];
        const candidateDistance = routeDistance(candidate, destination);

        if (candidateDistance + 0.001 < currentDistance) {
          best = candidate;
          improved = true;
        }
      }
    }
  }

  return best;
};

export const optimizeTruckRoute = (nodes: WasteNode[], destination?: WasteNode): WasteNode[] => {
  const stops = nodes.filter(
    (node) => (node.type === 'CENTRAL_BIN' || node.type === 'TPS') && node.fillPercentage >= 75
  );

  if (stops.length < 2) return [...stops];

  return optimizeOpenRoute(stops, destination);
};

/**
 * Optimizes collection stops for an open route. When a destination is given,
 * it is treated as a fixed final point (TPA), so the stop ordering does not
 * accidentally optimize a closed loop back to the first bin.
 */
export const optimizeOpenRoute = (stops: WasteNode[], destination?: WasteNode): WasteNode[] => {
  const uniqueStops = [...new Map(stops.filter((node) => node.id !== destination?.id).map((node) => [node.id, node])).values()];
  if (uniqueStops.length < 2) return uniqueStops;

  let best: WasteNode[] | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  // Trying every first stop removes the old array-order bias. The nearest-
  // neighbour construction is O(n²), and 2-opt is run only for the winner.
  for (const firstStop of uniqueStops) {
    const remaining = uniqueStops.filter((node) => node.id !== firstStop.id);
    const ordered: WasteNode[] = [firstStop];
    while (remaining.length > 0) {
      const current = ordered[ordered.length - 1];
      const nearestIndex = remaining.reduce(
        (bestIndex, node, index) =>
          haversineDistanceKm(current, node) < haversineDistanceKm(current, remaining[bestIndex]) ? index : bestIndex,
        0
      );
      ordered.push(remaining.splice(nearestIndex, 1)[0]);
    }

    const distance = routeDistance(ordered, destination);
    if (distance < bestDistance) {
      best = ordered;
      bestDistance = distance;
    }
  }

  return twoOpt(best ?? uniqueStops, destination);
};

export const calculateTruckEmission = (distanceKm: number, payloadKg: number): number =>
  distanceKm * 0.35 * (1 + 0.15 * (payloadKg / 5000)) * 2.68;

export const buildDetourWaypoints = (
  stops: WasteNode[],
  destination: WasteNode | undefined,
  disruptions: RoadDisruption[]
): [number, number][] => {
  const waypoints: [number, number][] = stops.map((node) => [node.lat, node.lng]);
  if (destination) waypoints.push([destination.lat, destination.lng]);
  if (waypoints.length < 2 || disruptions.length === 0) return waypoints;

  const result: [number, number][] = [waypoints[0]];
  for (let index = 0; index < waypoints.length - 1; index += 1) {
    const start = waypoints[index];
    const end = waypoints[index + 1];
    const activeDisruptions = disruptions
      .filter((item) => item.isActive && item.radiusMeter > 0)
      .map((disruption) => {
        // Equirectangular projection is sufficiently accurate for these short
        // city routes and lets us test the actual segment, not its midpoint.
        const cosLat = Math.cos(toRadians(disruption.lat));
        const point = (coordinate: [number, number]) => ({
          x: (coordinate[1] - disruption.lng) * 111000 * cosLat,
          y: (coordinate[0] - disruption.lat) * 111000,
        });
        const a = point(start);
        const b = point(end);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const lengthSquared = dx * dx + dy * dy;
        const projection = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, -(a.x * dx + a.y * dy) / lengthSquared));
        const closestX = a.x + projection * dx;
        const closestY = a.y + projection * dy;
        const distanceMeter = Math.hypot(closestX, closestY);
        return { disruption, projection, distanceMeter, dx, dy };
      })
      .filter(({ disruption, distanceMeter }) => distanceMeter <= disruption.radiusMeter)
      .sort((a, b) => a.projection - b.projection);

    for (const { disruption, dx, dy } of activeDisruptions) {
      const length = Math.hypot(dx, dy) || 1;
      const normalX = -dy / length;
      const normalY = dx / length;
      const safetyRadius = disruption.radiusMeter + 180;
      const cosLat = Math.cos(toRadians(disruption.lat));
      const unitX = dx / length;
      const unitY = dy / length;
      const toCoordinate = (along: number, side: number): [number, number] => [
        disruption.lat + (unitY * along + normalY * safetyRadius * side) / 111000,
        disruption.lng + (unitX * along + normalX * safetyRadius * side) / (111000 * cosLat),
      ];
      const sideDistance = (side: number) => {
        const before = toCoordinate(-disruption.radiusMeter, side);
        const after = toCoordinate(disruption.radiusMeter, side);
        return haversineDistanceKm({ lat: start[0], lng: start[1] }, { lat: before[0], lng: before[1] })
          + haversineDistanceKm({ lat: before[0], lng: before[1] }, { lat: after[0], lng: after[1] })
          + haversineDistanceKm({ lat: after[0], lng: after[1] }, { lat: end[0], lng: end[1] });
      };
      const side = sideDistance(1) <= sideDistance(-1) ? 1 : -1;
      result.push(toCoordinate(-disruption.radiusMeter, side), toCoordinate(disruption.radiusMeter, side));
    }
    result.push(end);
  }

  return result;
};


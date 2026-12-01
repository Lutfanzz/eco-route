/**
 * geospatial.ts — Fungsi jarak Haversine & skor rekomendasi marketplace.
 * Digunakan oleh MarketplacePanel untuk mengurutkan limbah berdasarkan
 * kedekatan lokasi pembeli industri/UMKM (PRD Section 2.2).
 */

import type { MarketplaceItem, WasteNode } from '@/types/ecoroute';

const EARTH_RADIUS_KM = 6371;

// ─── Haversine distance (km) ──────────────────────────────────────────────────

/**
 * Menghitung jarak (km) antar dua titik koordinat menggunakan formula Haversine.
 * Akurasi cukup untuk jarak kota ≤ beberapa ratus km.
 */
export function haversineDistanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

// ─── Preference weight per buyer category ────────────────────────────────────

type WasteCategory = MarketplaceItem['wasteCategory'];

/** Bobot kecocokan kategori limbah terhadap profil UMKM/industri (skala 0–1). */
const CATEGORY_PREFERENCE: Record<string, Record<WasteCategory, number>> = {
  'buyer-sier': {
    PLASTIC_PET: 1.0,
    CARDBOARD: 0.3,
    ORGANIC: 0.0,
    MIXED_RESIDUAL: 0.0,
  },
  'buyer-rungkut': {
    CARDBOARD: 1.0,
    PLASTIC_PET: 0.2,
    ORGANIC: 0.0,
    MIXED_RESIDUAL: 0.0,
  },
  'buyer-wonorejo': {
    ORGANIC: 1.0,
    PLASTIC_PET: 0.1,
    CARDBOARD: 0.1,
    MIXED_RESIDUAL: 0.0,
  },
};

// Generic preference for unknown buyers (distance-only sorting)
const GENERIC_PREFERENCE: Record<WasteCategory, number> = {
  PLASTIC_PET: 0.6,
  CARDBOARD: 0.6,
  ORGANIC: 0.5,
  MIXED_RESIDUAL: 0.0,
};

// ─── Recommendation score (0–100) ────────────────────────────────────────────

/**
 * Menghitung `matchScore` (0–100) untuk suatu item limbah terhadap pembeli.
 *
 * Formula campuran:
 *   - 50 % kedekatan jarak (semakin dekat → skor tinggi, batas 25 km)
 *   - 30 % kecocokan kategori
 *   - 20 % volume (berat makin besar → lebih menarik)
 */
export function calculateMatchScore(
  item: MarketplaceItem,
  buyer: { lat: number; lng: number; id: string },
  maxWeightKg = 500
): number {
  if (item.status === 'TAKEN') return 0;

  // 1. Distance score (0–1, fully inversed: 0 km = 1, ≥25 km = 0)
  const distKm = haversineDistanceKm(item, buyer);
  const distScore = Math.max(0, 1 - distKm / 25);

  // 2. Category preference score (0–1)
  const prefMap = CATEGORY_PREFERENCE[buyer.id] ?? GENERIC_PREFERENCE;
  const categoryScore = prefMap[item.wasteCategory] ?? 0;

  // 3. Volume score (0–1)
  const volumeScore = Math.min(1, item.weightKg / maxWeightKg);

  const raw = distScore * 0.5 + categoryScore * 0.3 + volumeScore * 0.2;
  return Math.round(Math.min(100, raw * 100));
}

// ─── Enrich marketplace items with distance & score ──────────────────────────

/**
 * Melengkapi array MarketplaceItem dengan `distanceKm` dan `matchScore`
 * terhadap pembeli aktif, lalu mengurutkan: AVAILABLE dulu, lalu skor tertinggi.
 */
export function enrichAndSortItems(
  items: MarketplaceItem[],
  buyer: WasteNode | null
): MarketplaceItem[] {
  if (!buyer) {
    // No buyer selected — return items sorted by weight desc
    return [...items].sort((a, b) => {
      if (a.status !== b.status) return a.status === 'AVAILABLE' ? -1 : 1;
      return b.weightKg - a.weightKg;
    });
  }

  const enriched = items.map((item) => ({
    ...item,
    distanceKm:
      item.status !== 'TAKEN'
        ? parseFloat(haversineDistanceKm(item, buyer).toFixed(2))
        : (item.distanceKm ?? undefined),
    matchScore: calculateMatchScore(item, buyer),
  }));

  return enriched.sort((a, b) => {
    // AVAILABLE before TAKEN
    if (a.status !== b.status) return a.status === 'AVAILABLE' ? -1 : 1;
    // Then sort by matchScore desc
    return (b.matchScore ?? 0) - (a.matchScore ?? 0);
  });
}

// ─── Consolidation summary ───────────────────────────────────────────────────

export interface ConsolidationSummary {
  count: number;
  totalWeightKg: number;
  estimatedValueRp: number;
  totalDistanceKm: number;
}

/**
 * Merangkum beberapa item terpilih menjadi satu ringkasan konsolidasi jemput.
 */
export function buildConsolidationSummary(
  selectedItems: MarketplaceItem[],
  buyer: { lat: number; lng: number } | null
): ConsolidationSummary {
  const available = selectedItems.filter((i) => i.status === 'AVAILABLE');
  const totalWeightKg = available.reduce((s, i) => s + i.weightKg, 0);
  const estimatedValueRp = available.reduce(
    (s, i) => s + i.weightKg * i.pricePerKg,
    0
  );

  let totalDistanceKm = 0;
  if (buyer && available.length > 0) {
    // Simple: sum of distances buyer → each pickup point
    totalDistanceKm = available.reduce(
      (s, i) => s + haversineDistanceKm(buyer, i),
      0
    );
  }

  return {
    count: available.length,
    totalWeightKg: parseFloat(totalWeightKg.toFixed(1)),
    estimatedValueRp,
    totalDistanceKm: parseFloat(totalDistanceKm.toFixed(2)),
  };
}

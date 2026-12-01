import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  BinStatus,
  CarbonSummary,
  DetectionResult,
  MarketplaceItem,
  NodeType,
  RoadDisruption,
  RouteMetrics,
  WasteCategory,
  WasteNode,
} from '@/types/ecoroute';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? '';
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';
const CARBON_ROW_ID = 'pilot';
const WASTE_SCAN_BUCKET = 'waste-scans';

let cachedClient: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!cachedClient) {
    cachedClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false },
    });
  }
  return cachedClient;
}

// ─── Row types ────────────────────────────────────────────────────────────────

interface WasteNodeRow {
  id: string;
  name: string;
  type: NodeType;
  district: string;
  lat: number;
  lng: number;
  capacity_kg: number;
  current_load_kg: number;
  fill_percentage: number;
  status: BinStatus;
  dominant_waste: WasteCategory;
  alley_radius_meter: number | null;
}

interface RoadDisruptionRow {
  id: string;
  title: string;
  lat: number;
  lng: number;
  radius_meter: number;
  delay_minutes: number;
  is_active: boolean;
}

interface MarketplaceItemRow {
  id: string;
  source_node_id: string;
  source_name: string;
  lat: number;
  lng: number;
  waste_category: WasteCategory;
  title: string;
  weight_kg: number;
  price_per_kg: number;
  status: 'AVAILABLE' | 'TAKEN';
  buyer_id: string | null;
}

interface CarbonStateRow {
  id: string;
  regular_route: RouteMetrics | null;
  eco_route: RouteMetrics | null;
  regular_truck_emission_kg: number;
  optimized_truck_emission_kg: number;
  truck_emission_saved_kg: number;
  waste_diverted_kg: number;
  waste_emission_avoided_kg: number;
  total_carbon_saved_kg: number;
}

// ─── Mappers ──────────────────────────────────────────────────────────────────

const toWasteNode = (row: WasteNodeRow): WasteNode => ({
  id: row.id,
  name: row.name,
  type: row.type,
  district: row.district,
  lat: row.lat,
  lng: row.lng,
  capacityKg: row.capacity_kg,
  currentLoadKg: row.current_load_kg,
  fillPercentage: row.fill_percentage,
  status: row.status,
  dominantWaste: row.dominant_waste,
  ...(row.alley_radius_meter != null ? { alleyRadiusMeter: row.alley_radius_meter } : {}),
});

const toWasteNodeRow = (node: WasteNode): WasteNodeRow => ({
  id: node.id,
  name: node.name,
  type: node.type,
  district: node.district,
  lat: node.lat,
  lng: node.lng,
  capacity_kg: node.capacityKg,
  current_load_kg: node.currentLoadKg,
  fill_percentage: node.fillPercentage,
  status: node.status,
  dominant_waste: node.dominantWaste,
  alley_radius_meter: node.alleyRadiusMeter ?? null,
});

const toDisruption = (row: RoadDisruptionRow): RoadDisruption => ({
  id: row.id,
  title: row.title,
  lat: row.lat,
  lng: row.lng,
  radiusMeter: row.radius_meter,
  delayMinutes: row.delay_minutes,
  isActive: row.is_active,
});

const toMarketplaceItem = (row: MarketplaceItemRow): MarketplaceItem => ({
  id: row.id,
  sourceNodeId: row.source_node_id,
  sourceName: row.source_name,
  lat: row.lat,
  lng: row.lng,
  wasteCategory: row.waste_category,
  title: row.title,
  weightKg: row.weight_kg,
  pricePerKg: row.price_per_kg,
  status: row.status,
  ...(row.buyer_id ? { buyerId: row.buyer_id } : {}),
});

// ─── Snapshot Loader ──────────────────────────────────────────────────────────

export interface EcoSupabaseSnapshot {
  nodes: WasteNode[];
  disruptions: RoadDisruption[];
  marketplaceItems: MarketplaceItem[];
  regularRoute: RouteMetrics | null;
  ecoRoute: RouteMetrics | null;
  carbonSummary: CarbonSummary;
}

export async function loadEcoSnapshotFromSupabase(): Promise<EcoSupabaseSnapshot | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const [nodesRes, disruptionsRes, marketRes, carbonRes] = await Promise.all([
    client.from('waste_nodes').select('*').order('created_at', { ascending: true }),
    client.from('road_disruptions').select('*').order('created_at', { ascending: true }),
    client.from('marketplace_items').select('*').order('created_at', { ascending: false }),
    client.from('carbon_state').select('*').eq('id', CARBON_ROW_ID).maybeSingle(),
  ]);

  if (nodesRes.error) throw new Error(nodesRes.error.message);
  if (disruptionsRes.error) throw new Error(disruptionsRes.error.message);
  if (marketRes.error) throw new Error(marketRes.error.message);
  if (carbonRes.error) throw new Error(carbonRes.error.message);

  const carbonRow = carbonRes.data as CarbonStateRow | null;

  return {
    nodes: ((nodesRes.data ?? []) as WasteNodeRow[]).map(toWasteNode),
    disruptions: ((disruptionsRes.data ?? []) as RoadDisruptionRow[]).map(toDisruption),
    marketplaceItems: ((marketRes.data ?? []) as MarketplaceItemRow[]).map(toMarketplaceItem),
    regularRoute: carbonRow?.regular_route ?? null,
    ecoRoute: carbonRow?.eco_route ?? null,
    carbonSummary: {
      regularTruckEmissionKg: carbonRow?.regular_truck_emission_kg ?? 0,
      optimizedTruckEmissionKg: carbonRow?.optimized_truck_emission_kg ?? 0,
      truckEmissionSavedKg: carbonRow?.truck_emission_saved_kg ?? 0,
      wasteDivertedKg: carbonRow?.waste_diverted_kg ?? 0,
      wasteEmissionAvoidedKg: carbonRow?.waste_emission_avoided_kg ?? 0,
      totalCarbonSavedKg: carbonRow?.total_carbon_saved_kg ?? 0,
    },
  };
}

// ─── Write Sync Helpers (fire-and-forget safe) ────────────────────────────────

export async function syncUpsertWasteNode(node: WasteNode): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client
    .from('waste_nodes')
    .upsert({ ...toWasteNodeRow(node), updated_at: new Date().toISOString() });
  if (error) console.warn('[Supabase] Gagal menyimpan waste_nodes:', error.message);
}

export async function syncDeleteDisruptionByTitle(title: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from('road_disruptions').delete().eq('title', title);
  if (error) console.warn('[Supabase] Gagal menghapus road_disruptions:', error.message);
}

export async function syncInsertDisruption(disruption: RoadDisruption): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from('road_disruptions').upsert({
    id: disruption.id,
    title: disruption.title,
    lat: disruption.lat,
    lng: disruption.lng,
    radius_meter: disruption.radiusMeter,
    delay_minutes: disruption.delayMinutes,
    is_active: disruption.isActive,
  });
  if (error) console.warn('[Supabase] Gagal menyimpan road_disruptions:', error.message);
}

export async function syncInsertMarketplaceItem(item: MarketplaceItem): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from('marketplace_items').upsert({
    id: item.id,
    source_node_id: item.sourceNodeId,
    source_name: item.sourceName,
    lat: item.lat,
    lng: item.lng,
    waste_category: item.wasteCategory,
    title: item.title,
    weight_kg: item.weightKg,
    price_per_kg: item.pricePerKg,
    status: item.status,
    buyer_id: item.buyerId ?? null,
  });
  if (error) console.warn('[Supabase] Gagal menyimpan marketplace_items:', error.message);
}

export async function syncTakeMarketplaceItem(
  itemId: string,
  buyerId: string,
  carbonSummary: CarbonSummary
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  const [itemRes, carbonRes] = await Promise.all([
    client
      .from('marketplace_items')
      .update({ status: 'TAKEN', buyer_id: buyerId })
      .eq('id', itemId),
    client.from('carbon_state').upsert({
      id: CARBON_ROW_ID,
      waste_diverted_kg: carbonSummary.wasteDivertedKg,
      waste_emission_avoided_kg: carbonSummary.wasteEmissionAvoidedKg,
      total_carbon_saved_kg: carbonSummary.totalCarbonSavedKg,
      updated_at: new Date().toISOString(),
    }),
  ]);

  if (itemRes.error) console.warn('[Supabase] Gagal update marketplace_items:', itemRes.error.message);
  if (carbonRes.error) console.warn('[Supabase] Gagal update carbon_state:', carbonRes.error.message);
}

export async function syncRoutesAndCarbon(
  regularRoute: RouteMetrics,
  ecoRoute: RouteMetrics,
  carbonSummary: CarbonSummary
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  const { error } = await client.from('carbon_state').upsert({
    id: CARBON_ROW_ID,
    regular_route: regularRoute,
    eco_route: ecoRoute,
    regular_truck_emission_kg: carbonSummary.regularTruckEmissionKg,
    optimized_truck_emission_kg: carbonSummary.optimizedTruckEmissionKg,
    truck_emission_saved_kg: carbonSummary.truckEmissionSavedKg,
    waste_diverted_kg: carbonSummary.wasteDivertedKg,
    waste_emission_avoided_kg: carbonSummary.wasteEmissionAvoidedKg,
    total_carbon_saved_kg: carbonSummary.totalCarbonSavedKg,
    updated_at: new Date().toISOString(),
  });

  if (error) console.warn('[Supabase] Gagal menyimpan carbon_state:', error.message);
}

export async function uploadWasteScanImage(file: File, jobId: string): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const extension = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const filePath = `${jobId}.${extension}`;

  const { error } = await client.storage.from(WASTE_SCAN_BUCKET).upload(filePath, file, {
    contentType: file.type || 'image/jpeg',
    upsert: true,
  });

  if (error) {
    console.warn('[Supabase] Gagal upload foto ke Storage:', error.message);
    return null;
  }

  const { data } = client.storage.from(WASTE_SCAN_BUCKET).getPublicUrl(filePath);
  return data.publicUrl ?? null;
}

export async function syncInsertWasteDetection(params: {
  id: string;
  nodeId: string;
  nodeName: string;
  result: DetectionResult;
  imageUrl?: string | null;
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  const { error } = await client.from('waste_detections').upsert({
    id: params.id,
    node_id: params.nodeId,
    node_name: params.nodeName,
    waste_category: params.result.wasteCategory,
    fill_percentage: params.result.fillPercentage,
    estimated_weight_kg: params.result.estimatedWeightKg,
    decision: params.result.decision,
    confidence_score: params.result.confidenceScore,
    ai_note: params.result.aiNote,
    image_url: params.imageUrl ?? null,
  });

  if (error) console.warn('[Supabase] Gagal menyimpan waste_detections:', error.message);
}

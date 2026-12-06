export type NodeType = 'CENTRAL_BIN' | 'NARROW_ALLEY' | 'TPS' | 'INDUSTRY_BUYER' | 'TPA_BENOWO';
export type WasteCategory = 'ORGANIC' | 'PLASTIC_PET' | 'CARDBOARD' | 'MIXED_RESIDUAL';
export type BinStatus = 'GREEN' | 'YELLOW' | 'RED';
export type UserRoleId = 'command' | 'petugas' | 'driver' | 'industri' | 'auditor';
export type DriverProfileId = 'gerobak-gang' | 'truk-timur' | 'truk-selatan';

export interface DemoAccount {
  id: string;
  email: string;
  password: string;
  name: string;
  role: UserRoleId;
  roleLabel: string;
  orgLabel: string;
  unitLabel: string;
  assignedDistricts?: string[];
  driverProfile?: DriverProfileId;
  buyerId?: string;
}

export interface WasteNode {
  id: string;
  name: string;
  type: NodeType;
  district: string;
  lat: number;
  lng: number;
  capacityKg: number;
  currentLoadKg: number;
  fillPercentage: number;
  status: BinStatus;
  dominantWaste: WasteCategory;
  alleyRadiusMeter?: number;
}

export interface RoadDisruption {
  id: string;
  title: string;
  lat: number;
  lng: number;
  radiusMeter: number;
  delayMinutes: number;
  isActive: boolean;
}

export interface RouteMetrics {
  mode: 'REGULAR' | 'ECO_OPTIMIZED';
  coordinates: [number, number][];
  visitedNodeIds: string[];
  totalDistanceKm: number;
  estimatedDurationMin: number;
  totalPayloadKg: number;
  fuelConsumedLiter: number;
  carbonEmissionKg: number;
}

export interface MarketplaceItem {
  id: string;
  sourceNodeId: string;
  sourceName: string;
  lat: number;
  lng: number;
  wasteCategory: WasteCategory;
  title: string;
  weightKg: number;
  pricePerKg: number;
  status: 'AVAILABLE' | 'TAKEN';
  buyerId?: string;
  distanceKm?: number;
  matchScore?: number;
}

export interface DetectionResult {
  wasteCategory: WasteCategory;
  fillPercentage: number;
  contaminationPercentage: number;
  estimatedWeightKg: number;
  decision: 'ANGKUT_TPA' | 'LAYAK_MARKETPLACE';
  confidenceScore: number;
  aiNote: string;
  placementStatus: 'SESUAI_TEMPAT' | 'SALAH_TEMPAT' | 'TIDAK_YAKIN';
  placementMessage: string;
}

export type DetectionJobStatus = 'PROCESSING' | 'DONE' | 'ERROR';

export interface DetectionJob {
  id: string;
  nodeId: string;
  nodeName: string;
  imageLabel: string;
  previewSrc: string;
  status: DetectionJobStatus;
  result?: DetectionResult;
  error?: string;
  applied: boolean;
  autoApply: boolean;
  createdAt: number;
}

export interface CarbonSummary {
  regularTruckEmissionKg: number;
  optimizedTruckEmissionKg: number;
  truckEmissionSavedKg: number;
  wasteDivertedKg: number;
  wasteEmissionAvoidedKg: number;
  totalCarbonSavedKg: number;
}


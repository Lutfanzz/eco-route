import { create } from 'zustand';
import { surabayaNodes } from '@/data/surabayaNodes';
import {
  isSupabaseConfigured,
  loadEcoSnapshotFromSupabase,
  syncDeleteDisruptionByTitle,
  syncInsertDisruption,
  syncInsertMarketplaceItem,
  syncInsertWasteDetection,
  syncRoutesAndCarbon,
  syncTakeMarketplaceItem,
  syncUpsertWasteNode,
  uploadWasteScanImage,
} from '@/lib/supabase';
import type {
  BinStatus,
  CarbonSummary,
  DetectionJob,
  DetectionResult,
  MarketplaceItem,
  RoadDisruption,
  RouteMetrics,
  WasteNode,
  WasteCategory,
} from '@/types/ecoroute';

const initialCarbonSummary: CarbonSummary = {
  regularTruckEmissionKg: 0,
  optimizedTruckEmissionKg: 0,
  truckEmissionSavedKg: 0,
  wasteDivertedKg: 0,
  wasteEmissionAvoidedKg: 0,
  totalCarbonSavedKg: 0,
};

const getBinStatus = (fillPercentage: number): BinStatus =>
  fillPercentage >= 75 ? 'RED' : fillPercentage >= 50 ? 'YELLOW' : 'GREEN';

export type SupabaseConnectionStatus = 'disabled' | 'loading' | 'connected' | 'error';

export interface StartDetectionJobInput {
  nodeId: string;
  nodeName: string;
  capacityKg: number;
  imageLabel: string;
  previewSrc: string;
  file?: File | null;
  sampleName?: string | null;
  autoApply?: boolean;
  expectedWasteCategory?: WasteCategory;
}

interface EcoState {
  nodes: WasteNode[];
  disruptions: RoadDisruption[];
  regularRoute: RouteMetrics | null;
  ecoRoute: RouteMetrics | null;
  marketplaceItems: MarketplaceItem[];
  carbonSummary: CarbonSummary;
  isCityScaleMode: boolean;
  detectionJobs: DetectionJob[];
  supabaseStatus: SupabaseConnectionStatus;
  hydrateFromSupabase: () => Promise<void>;
  addCentralBin: (lat: number, lng: number, name: string) => void;
  toggleDisruption: (lat: number, lng: number, title: string) => void;
  applyCameraDetection: (nodeId: string, result: DetectionResult) => void;
  startDetectionJob: (input: StartDetectionJobInput) => string;
  retryDetectionJob: (jobId: string) => void;
  applyDetectionJob: (jobId: string) => void;
  removeDetectionJob: (jobId: string) => void;
  clearCompletedDetectionJobs: () => void;
  setRoutes: (regular: RouteMetrics, eco: RouteMetrics) => void;
  addMarketplaceListing: (item: Omit<MarketplaceItem, 'id' | 'status'>) => void;
  takeMarketplaceItem: (itemId: string, buyerId: string) => void;
  setCityScaleMode: (enabled: boolean) => void;
  toggleCityScaleMode: () => void;
}

let jobSequence = 0;
let hasHydrated = false;
const jobInputsMap = new Map<string, StartDetectionJobInput>();

async function executeDetectionRequest(
  jobId: string,
  input: StartDetectionJobInput,
  set: (partial: (state: EcoState) => Partial<EcoState>) => void,
  get: () => EcoState
) {
  const autoApply = Boolean(input.autoApply);
  try {
    const formData = new FormData();
    formData.set('nodeName', input.nodeName);
    formData.set('capacityKg', String(input.capacityKg || 500));
    if (input.expectedWasteCategory) {
      formData.set('expectedWasteCategory', input.expectedWasteCategory);
    }

    if (input.file) {
      formData.set('image', input.file);
    } else if (input.sampleName) {
      formData.set('sampleName', input.sampleName);
    } else {
      throw new Error('Tidak ada file atau foto sampel pada antrean.');
    }

    const response = await fetch('/api/detect-waste', {
      method: 'POST',
      body: formData,
    });

    const data = (await response.json()) as DetectionResult & { error?: string };
    if (!response.ok || data.error) {
      throw new Error(data.error ?? `HTTP ${response.status}`);
    }

    const canAutoApply =
      autoApply && data.placementStatus === 'SESUAI_TEMPAT';
    if (canAutoApply) {
      get().applyCameraDetection(input.nodeId, data);
    }

    if (isSupabaseConfigured()) {
      void (async () => {
        const imageUrl = input.file
          ? await uploadWasteScanImage(input.file, jobId)
          : input.sampleName
            ? `/samples/${input.sampleName}`
            : null;
        await syncInsertWasteDetection({
          id: jobId,
          nodeId: input.nodeId,
          nodeName: input.nodeName,
          result: data,
          imageUrl,
        });
      })();
    }

    jobInputsMap.delete(jobId);
    set((state) => ({
      detectionJobs: state.detectionJobs.map((job) =>
        job.id === jobId
          ? { ...job, status: 'DONE', result: data, error: undefined, applied: canAutoApply }
          : job
      ),
    }));
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Gagal terhubung ke Gemini Vision API. Coba lagi.';
    set((state) => ({
      detectionJobs: state.detectionJobs.map((job) =>
        job.id === jobId ? { ...job, status: 'ERROR', error: message } : job
      ),
    }));
  }
}

export const useEcoStore = create<EcoState>((set, get) => ({
  nodes: surabayaNodes,
  disruptions: [],
  regularRoute: null,
  ecoRoute: null,
  marketplaceItems: [],
  carbonSummary: initialCarbonSummary,
  isCityScaleMode: false,
  detectionJobs: [],
  supabaseStatus: isSupabaseConfigured() ? 'loading' : 'disabled',
  hydrateFromSupabase: async () => {
    if (hasHydrated) return;
    if (!isSupabaseConfigured()) {
      set({ supabaseStatus: 'disabled' });
      return;
    }

    hasHydrated = true;
    set({ supabaseStatus: 'loading' });

    try {
      const snapshot = await loadEcoSnapshotFromSupabase();
      if (!snapshot) {
        set({ supabaseStatus: 'disabled' });
        return;
      }

      if (snapshot.nodes.length === 0) {
        await Promise.all(surabayaNodes.map((n) => syncUpsertWasteNode(n)));
      }

      set({
        nodes: snapshot.nodes.length > 0 ? snapshot.nodes : surabayaNodes,
        disruptions: snapshot.disruptions,
        marketplaceItems: snapshot.marketplaceItems,
        regularRoute: snapshot.regularRoute,
        ecoRoute: snapshot.ecoRoute,
        carbonSummary: snapshot.carbonSummary,
        supabaseStatus: 'connected',
      });
    } catch (err) {
      hasHydrated = false;
      console.warn(
        '[Supabase] Gagal memuat data awal (pastikan schema.sql sudah dijalankan):',
        err instanceof Error ? err.message : err
      );
      set({ supabaseStatus: 'error' });
    }
  },
  addCentralBin: (lat, lng, name) => {
    const newNode: WasteNode = {
      id: `bin-${Date.now()}`,
      name,
      type: 'CENTRAL_BIN',
      district: 'Pilot Area',
      lat,
      lng,
      capacityKg: 500,
      currentLoadKg: 0,
      fillPercentage: 0,
      status: 'GREEN',
      dominantWaste: 'MIXED_RESIDUAL',
    };
    set((state) => ({ nodes: [...state.nodes, newNode] }));
    void syncUpsertWasteNode(newNode);
  },
  toggleDisruption: (lat, lng, title) => {
    const existing = get().disruptions.find((item) => item.title === title);
    if (existing) {
      set((state) => ({
        disruptions: state.disruptions.filter((item) => item.id !== existing.id),
      }));
      void syncDeleteDisruptionByTitle(title);
      return;
    }

    const newDisruption: RoadDisruption = {
      id: `disruption-${Date.now()}`,
      title,
      lat,
      lng,
      radiusMeter: 180,
      delayMinutes: 12,
      isActive: true,
    };
    set((state) => ({
      disruptions: [...state.disruptions, newDisruption],
    }));
    void syncInsertDisruption(newDisruption);
  },
  applyCameraDetection: (nodeId, result) => {
    const source = get().nodes.find((item) => item.id === nodeId);
    if (!source) return;

    const isMarketplaceReady =
      result.decision === 'LAYAK_MARKETPLACE' && result.placementStatus === 'SESUAI_TEMPAT';
    const updatedNode: WasteNode = {
      ...source,
      currentLoadKg: isMarketplaceReady ? 0 : result.estimatedWeightKg,
      fillPercentage: isMarketplaceReady ? 0 : result.fillPercentage,
      status: isMarketplaceReady ? 'GREEN' : getBinStatus(result.fillPercentage),
      dominantWaste: result.wasteCategory,
    };

    const newItem: MarketplaceItem | null = isMarketplaceReady
      ? {
          id: `listing-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          sourceNodeId: nodeId,
          sourceName: source.name,
          lat: source.lat,
          lng: source.lng,
          wasteCategory: result.wasteCategory,
          title: `${result.wasteCategory} dari ${source.name}`,
          weightKg: result.estimatedWeightKg,
          pricePerKg: 2500,
          status: 'AVAILABLE',
        }
      : null;

    set((state) => ({
      nodes: state.nodes.map((item) => (item.id === nodeId ? updatedNode : item)),
      ...(newItem ? { marketplaceItems: [newItem, ...state.marketplaceItems] } : {}),
    }));

    void syncUpsertWasteNode(updatedNode);
    if (newItem) {
      void syncInsertMarketplaceItem(newItem);
    }
  },
  startDetectionJob: (input) => {
    jobSequence += 1;
    const jobId = `job-${Date.now()}-${jobSequence}`;
    const autoApply = Boolean(input.autoApply);
    jobInputsMap.set(jobId, input);

    const newJob: DetectionJob = {
      id: jobId,
      nodeId: input.nodeId,
      nodeName: input.nodeName,
      imageLabel: input.imageLabel,
      previewSrc: input.previewSrc,
      status: 'PROCESSING',
      applied: false,
      autoApply,
      createdAt: Date.now(),
    };

    set((state) => ({
      detectionJobs: [newJob, ...state.detectionJobs],
    }));

    void executeDetectionRequest(jobId, input, set, get);
    return jobId;
  },
  retryDetectionJob: (jobId) => {
    const input = jobInputsMap.get(jobId);
    if (!input) return;
    set((state) => ({
      detectionJobs: state.detectionJobs.map((job) =>
        job.id === jobId ? { ...job, status: 'PROCESSING', error: undefined } : job
      ),
    }));
    void executeDetectionRequest(jobId, input, set, get);
  },
  applyDetectionJob: (jobId) => {
    const job = get().detectionJobs.find((item) => item.id === jobId);
    if (!job || job.status !== 'DONE' || !job.result || job.applied) return;
    get().applyCameraDetection(job.nodeId, job.result);
    set((state) => ({
      detectionJobs: state.detectionJobs.map((item) =>
        item.id === jobId ? { ...item, applied: true } : item
      ),
    }));
  },
  removeDetectionJob: (jobId) => {
    jobInputsMap.delete(jobId);
    set((state) => ({
      detectionJobs: state.detectionJobs.filter((item) => item.id !== jobId),
    }));
  },
  clearCompletedDetectionJobs: () =>
    set((state) => {
      for (const job of state.detectionJobs) {
        if (job.status !== 'PROCESSING') {
          jobInputsMap.delete(job.id);
        }
      }
      return {
        detectionJobs: state.detectionJobs.filter((item) => item.status === 'PROCESSING'),
      };
    }),
  setRoutes: (regular, eco) => {
    const truckEmissionSavedKg = Math.max(0, regular.carbonEmissionKg - eco.carbonEmissionKg);
    const nextCarbonSummary: CarbonSummary = {
      ...get().carbonSummary,
      regularTruckEmissionKg: regular.carbonEmissionKg,
      optimizedTruckEmissionKg: eco.carbonEmissionKg,
      truckEmissionSavedKg,
      totalCarbonSavedKg: truckEmissionSavedKg + get().carbonSummary.wasteEmissionAvoidedKg,
    };
    set({
      regularRoute: regular,
      ecoRoute: eco,
      carbonSummary: nextCarbonSummary,
    });
    void syncRoutesAndCarbon(regular, eco, nextCarbonSummary);
  },
  addMarketplaceListing: (item) => {
    const newItem: MarketplaceItem = {
      ...item,
      id: `listing-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      status: 'AVAILABLE',
    };
    set((state) => ({
      marketplaceItems: [newItem, ...state.marketplaceItems],
    }));
    void syncInsertMarketplaceItem(newItem);
  },
  takeMarketplaceItem: (itemId, buyerId) => {
    const item = get().marketplaceItems.find((entry) => entry.id === itemId);
    if (!item || item.status === 'TAKEN') return;
    const avoided = item.weightKg * 1.2;
    const current = get().carbonSummary;
    const nextCarbonSummary: CarbonSummary = {
      ...current,
      wasteDivertedKg: current.wasteDivertedKg + item.weightKg,
      wasteEmissionAvoidedKg: current.wasteEmissionAvoidedKg + avoided,
      totalCarbonSavedKg: current.totalCarbonSavedKg + avoided,
    };

    set((state) => ({
      marketplaceItems: state.marketplaceItems.map((entry) =>
        entry.id === itemId ? { ...entry, status: 'TAKEN', buyerId } : entry
      ),
      carbonSummary: nextCarbonSummary,
    }));
    void syncTakeMarketplaceItem(itemId, buyerId, nextCarbonSummary);
  },
  setCityScaleMode: (enabled) => set({ isCityScaleMode: enabled }),
  toggleCityScaleMode: () => set((state) => ({ isCityScaleMode: !state.isCityScaleMode })),
}));

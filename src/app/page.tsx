'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Leaf,
  Truck,
  Recycle,
  Route,
  ShoppingBag,
  BarChart3,
  Camera,
  Building2,
  HardHat,
  Shield,
  ToggleLeft,
  ToggleRight,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  X,
  Plus,
  Sparkles,
  MapPin,
  FileCheck2,
  Scale,
  PackageCheck,
  Navigation,
  Clock,
  Fuel,
  ArrowRight,
  LogOut,
  User,
} from 'lucide-react';
import LoginPage from '@/components/auth/LoginPage';
import RouteControlPanel from '@/components/map/RouteControlPanel';
import CarbonDashboard from '@/components/carbon/CarbonDashboard';
import WhatIfSimulator from '@/components/carbon/WhatIfSimulator';
import CameraScanModal from '@/components/camera/CameraScanModal';
import MarketplacePanel from '@/components/marketplace/MarketplacePanel';
import { findDummyAccountById } from '@/data/dummyAccounts';
import { useEcoStore } from '@/store/useEcoStore';
import {
  applyCityScale,
  BASE_FUEL_CONSUMPTION_L_PER_KM,
  CITY_SCALE_MULTIPLIER,
  DIESEL_EMISSION_FACTOR_KG_CO2_PER_L,
  calculateTruckFuelLiter,
  WASTE_AVOIDANCE_FACTOR_KG_CO2E_PER_KG,
} from '@/lib/carbonEngine';
import {
  buildDetourWaypoints,
  calculateTruckEmission,
  fetchOsrmRoute,
  haversineDistanceKm,
  optimizeTruckRoute,
} from '@/lib/routing';
import type {
  DemoAccount,
  DriverProfileId,
  RoadDisruption,
  RouteMetrics,
  UserRoleId,
  WasteNode,
} from '@/types/ecoroute';

const DISRUPTION_PRESETS = [
  {
    title: 'Genangan Air MERR',
    subtitle: 'Jl. Dr. Ir. H. Soekarno · +12 menit',
    lat: -7.299,
    lng: 112.787,
  },
  {
    title: 'Galian Box Culvert Rungkut',
    subtitle: 'Koridor Industri Rungkut · +12 menit',
    lat: -7.316,
    lng: 112.776,
  },
] as const;

const EcoMap = dynamic(() => import('@/components/map/EcoMap'), {
  ssr: false,
  loading: () => (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[280px] lg:min-h-[520px] xl:min-h-[580px] items-center justify-center rounded-xl border border-[#d6ddd8] bg-white text-sm font-medium text-slate-600"
    >
      Memuat peta koridor Surabaya...
    </div>
  ),
});

const toRadians = (deg: number) => (deg * Math.PI) / 180;

const distanceMeters = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
  const earthRadiusM = 6371000;
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * earthRadiusM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const LEGEND_ITEMS = [
  { label: 'Central Tong Aman (<50%)', swatchClass: 'rounded-full bg-[#15803d]' },
  { label: 'Central Tong Siaga (50-74%)', swatchClass: 'rounded-full bg-[#b45309]' },
  { label: 'Central Tong Penuh (>=75%)', swatchClass: 'rounded-full bg-[#b91c1c]' },
  { label: 'Gang Sempit Terlayani (150 m)', swatchClass: 'rounded-full border-2 border-[#0f766e] bg-[#14b8a6]/30' },
  { label: 'Gang Sempit Butuh Tong (150 m)', swatchClass: 'rounded-full border-2 border-[#c2410c] bg-[#fb923c]/30' },
  { label: 'TPS Penampungan', swatchClass: 'rounded bg-[#1d4ed8]' },
  { label: 'Pembeli Industri', swatchClass: 'rounded-full bg-[#6d28d9]' },
  { label: 'TPA Benowo', swatchClass: 'rounded bg-[#1e293b]' },
] as const;

const AUTH_STORAGE_KEY = 'ecoroute_auth_user_id';

type CommandTabId = 'routing' | 'marketplace' | 'carbon';

interface RoleConfig {
  id: UserRoleId;
  label: string;
  orgLabel: string;
  headerTitle: string;
  headerSubtitle: string;
  headerBgStyle: string;
  icon: typeof Building2;
  accentBgClass: string;
}

const ROLES: RoleConfig[] = [
  {
    id: 'command',
    label: 'Command Center',
    orgLabel: 'Operator Pusat DLH Surabaya',
    headerTitle: 'EcoRoute SBY — Command Center DLH',
    headerSubtitle: 'Pusat Kendali Infrastruktur Tong, Eco-Routing Truk, & Bursa Sirkular',
    headerBgStyle: 'bg-[#065f46]',
    icon: Building2,
    accentBgClass: 'bg-[#065f46] text-white',
  },
  {
    id: 'petugas',
    label: 'Petugas Lapangan',
    orgLabel: 'Petugas Central Tong / TPS 3R / Bank Sampah',
    headerTitle: 'EcoRoute Field — Petugas Lapangan & TPS 3R',
    headerSubtitle: 'Scan Isi Tong via AI & Pantau Kapasitas Lapangan',
    headerBgStyle: 'bg-[#0f766e]',
    icon: HardHat,
    accentBgClass: 'bg-[#0f766e] text-white',
  },
  {
    id: 'driver',
    label: 'Armada & Pengemudi',
    orgLabel: 'Kolektor Gang Sempit & Sopir Truk Compactor DLH',
    headerTitle: 'EcoRoute Driver — Navigasi Armada & Pengemudi',
    headerSubtitle: 'Panduan Jemput Gang Sempit, Slot Setor TPS, & Rute Truk Compactor ke TPA Benowo',
    headerBgStyle: 'bg-[#1e3a8a]',
    icon: Truck,
    accentBgClass: 'bg-[#1e3a8a] text-white',
  },
  {
    id: 'industri',
    label: 'Industri / UMKM',
    orgLabel: 'Pembeli B2B (SIER, UMKM Kardus, Maggot BSF)',
    headerTitle: 'EcoRoute Market — Portal Pembeli Industri & UMKM',
    headerSubtitle: 'Bursa Bahan Baku Daur Ulang Sirkular · Kawasan SIER, Rungkut & Wonorejo',
    headerBgStyle: 'bg-[#92400e]',
    icon: ShoppingBag,
    accentBgClass: 'bg-[#92400e] text-white',
  },
  {
    id: 'auditor',
    label: 'Auditor Lingkungan',
    orgLabel: 'Verifikator Emisi GRK & MRV Kota',
    headerTitle: 'EcoRoute MRV — Audit Emisi GRK & Dampak Kota',
    headerSubtitle: 'Verifikasi Pengurangan Emisi Transportasi, Pengalihan Limbah & Skala 189 TPS',
    headerBgStyle: 'bg-[#3730a3]',
    icon: Shield,
    accentBgClass: 'bg-[#3730a3] text-white',
  },
];

const COMMAND_TABS: { id: CommandTabId; label: string; icon: typeof Route }[] = [
  { id: 'routing', label: 'Eco-Routing & Jalan', icon: Route },
  { id: 'marketplace', label: 'Marketplace Sirkular', icon: ShoppingBag },
  { id: 'carbon', label: 'Analisis Karbon', icon: BarChart3 },
];

export default function HomePage() {
  const [currentUser, setCurrentUser] = useState<DemoAccount | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [commandTab, setCommandTab] = useState<CommandTabId>('routing');
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isDockCollapsed, setIsDockCollapsed] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  const activeRole: UserRoleId = currentUser?.role ?? 'command';
  const driverProfile: DriverProfileId = currentUser?.driverProfile ?? 'gerobak-gang';

  const nodes = useEcoStore((state) => state.nodes);
  const disruptions = useEcoStore((state) => state.disruptions);
  const marketplaceItems = useEcoStore((state) => state.marketplaceItems);
  const regularRoute = useEcoStore((state) => state.regularRoute);
  const ecoRoute = useEcoStore((state) => state.ecoRoute);
  const setRoutes = useEcoStore((state) => state.setRoutes);
  const toggleDisruption = useEcoStore((state) => state.toggleDisruption);
  const [isDriverRouting, setIsDriverRouting] = useState(false);
  const prevUserIdRef = useRef<string | null>(null);
  const carbonSummary = useEcoStore((state) => state.carbonSummary);
  const isCityScaleMode = useEcoStore((state) => state.isCityScaleMode);
  const setCityScaleMode = useEcoStore((state) => state.setCityScaleMode);
  const toggleCityScaleMode = useEcoStore((state) => state.toggleCityScaleMode);
  const supabaseStatus = useEcoStore((state) => state.supabaseStatus);
  const hydrateFromSupabase = useEcoStore((state) => state.hydrateFromSupabase);
  const detectionJobs = useEcoStore((state) => state.detectionJobs);
  const retryDetectionJob = useEcoStore((state) => state.retryDetectionJob);
  const applyDetectionJob = useEcoStore((state) => state.applyDetectionJob);
  const clearCompletedDetectionJobs = useEcoStore((state) => state.clearCompletedDetectionJobs);

  useEffect(() => {
    try {
      const savedId = window.localStorage.getItem(AUTH_STORAGE_KEY);
      if (savedId) {
        const found = findDummyAccountById(savedId);
        if (found) setCurrentUser(found);
      }
    } catch {
      // ignore localStorage access failures
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    void hydrateFromSupabase();
  }, [currentUser, hydrateFromSupabase]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target as Node)) {
        setIsAccountMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const currentRole = ROLES.find((r) => r.id === activeRole) ?? ROLES[0];
  const RoleIcon = currentRole.icon;

  const processingJobsCount = detectionJobs.filter((j) => j.status === 'PROCESSING').length;
  const readyToApplyCount = detectionJobs.filter((j) => j.status === 'DONE' && !j.applied).length;

  const stats = useMemo(() => {
    const centralBins = nodes.filter((n) => n.type === 'CENTRAL_BIN');
    const alleys = nodes.filter((n) => n.type === 'NARROW_ALLEY');
    const servedAlleys = alleys.filter((alley) =>
      centralBins.some(
        (bin) =>
          distanceMeters(alley.lat, alley.lng, bin.lat, bin.lng) <=
          (alley.alleyRadiusMeter ?? 150)
      )
    ).length;

    const collectionNodes = nodes.filter((n) => n.type === 'CENTRAL_BIN' || n.type === 'TPS');
    const assignedDistricts = currentUser?.assignedDistricts;
    const petugasCollectionNodes =
      activeRole === 'petugas' && assignedDistricts && assignedDistricts.length > 0
        ? collectionNodes.filter((n) => assignedDistricts.includes(n.district))
        : collectionNodes;

    const redNodes = collectionNodes.filter((n) => n.fillPercentage >= 75);
    const redPayloadKg = redNodes.reduce((sum, n) => sum + n.currentLoadKg, 0);

    const petugasRedNodes = petugasCollectionNodes.filter((n) => n.fillPercentage >= 75);
    const petugasRedPayloadKg = petugasRedNodes.reduce((sum, n) => sum + n.currentLoadKg, 0);
    const petugasNodeIds = new Set(petugasCollectionNodes.map((n) => n.id));
    const petugasAvailableKg = marketplaceItems
      .filter((item) => item.status === 'AVAILABLE' && petugasNodeIds.has(item.sourceNodeId))
      .reduce((sum, item) => sum + item.weightKg, 0);

    // Driver upstream (NARROW_ALLEY -> nearest CENTRAL_BIN/TPS)
    const alleyDropoffPairs = alleys.map((alley) => {
      let nearestTarget = collectionNodes[0] ?? null;
      let minDist = nearestTarget
        ? distanceMeters(alley.lat, alley.lng, nearestTarget.lat, nearestTarget.lng)
        : 0;
      for (const target of collectionNodes) {
        const d = distanceMeters(alley.lat, alley.lng, target.lat, target.lng);
        if (d < minDist) {
          minDist = d;
          nearestTarget = target;
        }
      }
      return {
        alley,
        nearestTarget,
        distanceMeter: Math.round(minDist),
      };
    });

    const eastCorridorStops = collectionNodes.filter((n) =>
      ['Keputih', 'Gebang', 'Sukolilo'].includes(n.district)
    );
    const southCorridorStops = collectionNodes.filter((n) =>
      ['Rungkut SIER', 'Sukolilo'].includes(n.district)
    );

    const availableKg = marketplaceItems
      .filter((item) => item.status === 'AVAILABLE')
      .reduce((sum, item) => sum + item.weightKg, 0);
    const claimedKg = marketplaceItems
      .filter((item) => item.status === 'TAKEN')
      .reduce((sum, item) => sum + item.weightKg, 0);
    const buyerClaimedKg = currentUser?.buyerId
      ? marketplaceItems
          .filter((item) => item.status === 'TAKEN' && item.buyerId === currentUser.buyerId)
          .reduce((sum, item) => sum + item.weightKg, 0)
      : claimedKg;
    const buyerAvoidedCo2Kg = buyerClaimedKg * WASTE_AVOIDANCE_FACTOR_KG_CO2E_PER_KG;

    return {
      totalAlleys: alleys.length,
      servedAlleys,
      collectionNodes,
      petugasCollectionNodes,
      petugasRedCount: petugasRedNodes.length,
      petugasRedPayloadKg,
      petugasAvailableKg,
      alleyDropoffPairs,
      eastCorridorStops,
      southCorridorStops,
      redCount: redNodes.length,
      redPayloadKg,
      availableKg,
      claimedKg,
      buyerClaimedKg,
      buyerAvoidedCo2Kg,
    };
  }, [nodes, marketplaceItems, activeRole, currentUser]);

  const scaledCarbon = applyCityScale(carbonSummary, isCityScaleMode);
  const scaleFactor = isCityScaleMode ? CITY_SCALE_MULTIPLIER : 1;
  const savedFuelLiter =
    regularRoute && ecoRoute
      ? Math.max(0, (regularRoute.fuelConsumedLiter - ecoRoute.fuelConsumedLiter) * scaleFactor)
      : 0;

  const handleLogin = useCallback(
    (account: DemoAccount) => {
      setCurrentUser(account);
      setIsAccountMenuOpen(false);
      setIsCameraOpen(false);
      setCommandTab('routing');
      if (account.role !== 'command' && account.role !== 'auditor') {
        setCityScaleMode(false);
      }
      try {
        window.localStorage.setItem(AUTH_STORAGE_KEY, account.id);
      } catch {
        // ignore localStorage access failures
      }
    },
    [setCityScaleMode]
  );

  const handleLogout = useCallback(() => {
    setCurrentUser(null);
    setIsAccountMenuOpen(false);
    setIsCameraOpen(false);
    try {
      window.localStorage.removeItem(AUTH_STORAGE_KEY);
    } catch {
      // ignore localStorage access failures
    }
  }, []);

  const calculateDriverRoute = useCallback(
    async (profile: DriverProfileId, overrideDisruptions?: RoadDisruption[]) => {
      setIsDriverRouting(true);
      try {
        const currentDisruptions = overrideDisruptions ?? useEcoStore.getState().disruptions;
        const activeDisruptions = currentDisruptions.filter((d) => d.isActive);
        const tpaDestination = nodes.find((n) => n.type === 'TPA_BENOWO');

        const computeFallbackDistance = (coords: [number, number][]) => {
          let total = 0;
          for (let i = 1; i < coords.length; i += 1) {
            total += haversineDistanceKm(
              { lat: coords[i - 1][0], lng: coords[i - 1][1] },
              { lat: coords[i][0], lng: coords[i][1] }
            );
          }
          return Math.max(0.8, Number(total.toFixed(2)));
        };

        if (profile === 'gerobak-gang') {
          const pairs = stats.alleyDropoffPairs.filter((p) => p.nearestTarget !== null);
          const localCoords: [number, number][] = [];
          const visitedIds: string[] = [];

          for (const pair of pairs) {
            localCoords.push([pair.alley.lat, pair.alley.lng]);
            visitedIds.push(pair.alley.id);
            if (pair.nearestTarget) {
              localCoords.push([pair.nearestTarget.lat, pair.nearestTarget.lng]);
              visitedIds.push(pair.nearestTarget.id);
            }
          }

          if (localCoords.length < 2) return;

          let osrmCoords = localCoords;
          let distKm = computeFallbackDistance(localCoords);
          try {
            const fetched = await fetchOsrmRoute(localCoords);
            osrmCoords = fetched.coordinates;
            distKm = Number(Math.max(1.2, fetched.totalDistanceKm).toFixed(2));
          } catch {
            // Fallback to straight-line neighborhood waypoints if OSRM is unreachable
          }

          const localRegular: RouteMetrics = {
            mode: 'REGULAR',
            coordinates: localCoords,
            visitedNodeIds: visitedIds,
            totalDistanceKm: Number((distKm * 1.25).toFixed(2)),
            estimatedDurationMin: 24,
            totalPayloadKg: 180,
            fuelConsumedLiter: 0.55,
            carbonEmissionKg: Number((0.55 * 2.31).toFixed(2)),
          };

          const localEco: RouteMetrics = {
            mode: 'ECO_OPTIMIZED',
            coordinates: osrmCoords,
            visitedNodeIds: visitedIds,
            totalDistanceKm: distKm,
            estimatedDurationMin: 18,
            totalPayloadKg: 180,
            fuelConsumedLiter: 0.4,
            carbonEmissionKg: Number((0.4 * 2.31).toFixed(2)),
          };

          setRoutes(localRegular, localEco);
          return;
        }

        // Compactor Truck #01 (Eastern Corridor) or #02 (Southern & SIER Corridor)
        const corridorStops: WasteNode[] =
          profile === 'truk-timur'
            ? stats.eastCorridorStops
            : [...stats.southCorridorStops].sort((a, b) =>
                a.district === 'Rungkut SIER' && b.district !== 'Rungkut SIER' ? -1 : 1
              );

        if (corridorStops.length === 0) return;

        const corridorNodesWithTpa = tpaDestination
          ? [...corridorStops, tpaDestination]
          : corridorStops;
        const prioritized = optimizeTruckRoute(corridorNodesWithTpa, tpaDestination);
        const ecoStops = prioritized.length > 0 ? prioritized : corridorStops;

        const regularWaypoints: [number, number][] = corridorStops.map((n) => [n.lat, n.lng]);
        if (tpaDestination) regularWaypoints.push([tpaDestination.lat, tpaDestination.lng]);

        const ecoWaypoints = buildDetourWaypoints(ecoStops, tpaDestination, activeDisruptions);

        let rawRegular: RouteMetrics;
        let rawEco: RouteMetrics;
        try {
          [rawRegular, rawEco] = await Promise.all([
            fetchOsrmRoute(regularWaypoints),
            fetchOsrmRoute(ecoWaypoints),
          ]);
        } catch {
          const regDist = computeFallbackDistance(regularWaypoints);
          const ecoDist = computeFallbackDistance(ecoWaypoints);
          rawRegular = {
            mode: 'REGULAR',
            coordinates: regularWaypoints,
            visitedNodeIds: corridorStops.map((n) => n.id),
            totalDistanceKm: regDist,
            estimatedDurationMin: Math.round(regDist * 2.1),
            totalPayloadKg: 0,
            fuelConsumedLiter: Number((regDist * 0.35).toFixed(2)),
            carbonEmissionKg: 0,
          };
          rawEco = {
            mode: 'ECO_OPTIMIZED',
            coordinates: ecoWaypoints,
            visitedNodeIds: ecoStops.map((n) => n.id),
            totalDistanceKm: ecoDist,
            estimatedDurationMin: Math.round(ecoDist * 1.85),
            totalPayloadKg: 0,
            fuelConsumedLiter: Number((ecoDist * 0.35).toFixed(2)),
            carbonEmissionKg: 0,
          };
        }

        const regularPayloadKg = corridorStops.reduce((sum, n) => sum + n.currentLoadKg, 0);
        const ecoPayloadKg = ecoStops.reduce((sum, n) => sum + n.currentLoadKg, 0);
        const activeDelayMin = activeDisruptions.reduce((sum, d) => sum + d.delayMinutes, 0);

        const regular: RouteMetrics = {
          ...rawRegular,
          mode: 'REGULAR',
          visitedNodeIds: corridorStops.map((n) => n.id),
          estimatedDurationMin: rawRegular.estimatedDurationMin + activeDelayMin,
          totalPayloadKg: regularPayloadKg,
          fuelConsumedLiter: calculateTruckFuelLiter(rawRegular.totalDistanceKm, regularPayloadKg),
          carbonEmissionKg: Number(
            calculateTruckEmission(rawRegular.totalDistanceKm, regularPayloadKg).toFixed(2)
          ),
        };

        const eco: RouteMetrics = {
          ...rawEco,
          mode: 'ECO_OPTIMIZED',
          visitedNodeIds: ecoStops.map((n) => n.id),
          totalPayloadKg: ecoPayloadKg,
          fuelConsumedLiter: calculateTruckFuelLiter(rawEco.totalDistanceKm, ecoPayloadKg),
          carbonEmissionKg: Number(
            calculateTruckEmission(rawEco.totalDistanceKm, ecoPayloadKg).toFixed(2)
          ),
        };

        setRoutes(regular, eco);
      } finally {
        setIsDriverRouting(false);
      }
    },
    [nodes, setRoutes, stats.alleyDropoffPairs, stats.eastCorridorStops, stats.southCorridorStops]
  );

  const calculateCitywideMasterRoutes = useCallback(async () => {
    const allCollectionNodes = nodes.filter(
      (n) => n.type === 'CENTRAL_BIN' || n.type === 'TPS'
    );
    const tpaDestination = nodes.find((n) => n.type === 'TPA_BENOWO');
    const orderedEcoStops = optimizeTruckRoute(nodes, tpaDestination);
    if (allCollectionNodes.length === 0 || orderedEcoStops.length === 0) return;

    const activeDisruptions = disruptions.filter((d) => d.isActive);
    const regularWaypoints: [number, number][] = allCollectionNodes.map((n) => [n.lat, n.lng]);
    if (tpaDestination) regularWaypoints.push([tpaDestination.lat, tpaDestination.lng]);
    const ecoWaypoints = buildDetourWaypoints(orderedEcoStops, tpaDestination, activeDisruptions);

    try {
      const [rawRegular, rawEco] = await Promise.all([
        fetchOsrmRoute(regularWaypoints),
        fetchOsrmRoute(ecoWaypoints),
      ]);
      const regularPayloadKg = allCollectionNodes.reduce((sum, n) => sum + n.currentLoadKg, 0);
      const ecoPayloadKg = orderedEcoStops.reduce((sum, n) => sum + n.currentLoadKg, 0);
      const activeDelayMin = activeDisruptions.reduce((sum, d) => sum + d.delayMinutes, 0);

      setRoutes(
        {
          ...rawRegular,
          mode: 'REGULAR',
          visitedNodeIds: allCollectionNodes.map((n) => n.id),
          estimatedDurationMin: rawRegular.estimatedDurationMin + activeDelayMin,
          totalPayloadKg: regularPayloadKg,
          fuelConsumedLiter: calculateTruckFuelLiter(rawRegular.totalDistanceKm, regularPayloadKg),
          carbonEmissionKg: Number(
            calculateTruckEmission(rawRegular.totalDistanceKm, regularPayloadKg).toFixed(2)
          ),
        },
        {
          ...rawEco,
          mode: 'ECO_OPTIMIZED',
          visitedNodeIds: orderedEcoStops.map((n) => n.id),
          totalPayloadKg: ecoPayloadKg,
          fuelConsumedLiter: calculateTruckFuelLiter(rawEco.totalDistanceKm, ecoPayloadKg),
          carbonEmissionKg: Number(
            calculateTruckEmission(rawEco.totalDistanceKm, ecoPayloadKg).toFixed(2)
          ),
        }
      );
    } catch {
      // Keep existing route if OSRM is temporarily unreachable
    }
  }, [disruptions, nodes, setRoutes]);

  useEffect(() => {
    if (!currentUser) {
      prevUserIdRef.current = null;
      setIsDriverRouting(false);
      return;
    }

    let isMounted = true;
    if (activeRole === 'driver') {
      void calculateDriverRoute(driverProfile).finally(() => {
        if (isMounted) {
          setIsDriverRouting(false);
        }
      });
    } else {
      setIsDriverRouting(false);
      if (
        activeRole === 'command' &&
        prevUserIdRef.current !== null &&
        prevUserIdRef.current !== currentUser.id &&
        useEcoStore.getState().ecoRoute !== null
      ) {
        void calculateCitywideMasterRoutes();
      }
    }
    prevUserIdRef.current = currentUser.id;

    return () => {
      isMounted = false;
      setIsDriverRouting(false);
    };
  }, [currentUser, activeRole, driverProfile, calculateDriverRoute, calculateCitywideMasterRoutes]);

  const handleToggleDriverDisruption = (preset: (typeof DISRUPTION_PRESETS)[number]) => {
    const existing = disruptions.find((d) => d.title === preset.title);
    const nextDisruptions: RoadDisruption[] = existing
      ? disruptions.filter((d) => d.id !== existing.id)
      : [
          ...disruptions,
          {
            id: `disruption-${Date.now()}`,
            title: preset.title,
            lat: preset.lat,
            lng: preset.lng,
            radiusMeter: 180,
            delayMinutes: 12,
            isActive: true,
          },
        ];
    toggleDisruption(preset.lat, preset.lng, preset.title);
    void calculateDriverRoute(driverProfile, nextDisruptions);
  };

  // Shared compact mobile map wrapper class (read-only hides + Tambah Central Tong)
  const mapWrapperClass = (allowAddBin: boolean) =>
    `min-w-0 max-lg:[&_.map-shell_.leaflet-container]:!h-[280px] max-lg:[&_.map-shell_.leaflet-container]:!min-h-[280px] max-lg:[&_.map-shell]:overflow-hidden ${
      !allowAddBin ? '[&_button[aria-pressed]]:hidden' : ''
    }`;

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6f7f5] text-sm font-medium text-slate-600">
        Memuat sesi pengguna EcoRoute SBY...
      </div>
    );
  }

  if (!currentUser) {
    return <LoginPage onLogin={handleLogin} />;
  }

  const personalizedSubtitle =
    activeRole === 'command'
      ? `Operator: ${currentUser.name} · ${currentRole.headerSubtitle}`
      : activeRole === 'petugas'
        ? `${currentUser.name} · ${currentUser.unitLabel} · ${currentRole.headerSubtitle}`
        : activeRole === 'driver'
          ? `${currentUser.name} · ${currentUser.unitLabel}`
          : activeRole === 'industri'
            ? `${currentUser.name} · ${currentUser.unitLabel}`
            : `${currentUser.name} · ${currentUser.unitLabel}`;

  return (
    <>
      <a href="#main-content" className="skip-link">
        Langsung ke konten utama
      </a>

      <div className="flex min-h-screen flex-col bg-[#f6f7f5]">
        {/* ============================================================ */}
        {/* ROLE-THEMED TOP HEADER WITH AUTHENTICATED USER & LOGOUT      */}
        {/* ============================================================ */}
        <header className={`${currentRole.headerBgStyle} text-white shadow-sm transition-colors duration-200`}>
          <div className="mx-auto max-w-[1440px] px-4 py-3 sm:px-6 lg:px-8 space-y-3">
            {/* Row 1: Title + Role-specific badge + Authenticated User Menu */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/15">
                  <RoleIcon className="h-5 w-5 text-white" />
                </div>
                <div className="min-w-0">
                  <h1 className="text-base sm:text-lg font-bold tracking-tight leading-tight truncate">
                    {currentRole.headerTitle}
                  </h1>
                  <p className="text-[11px] sm:text-xs text-white/85 truncate">
                    {personalizedSubtitle}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {/* Prominent 189 TPS Scale Toggle Badge for Auditor Lingkungan */}
                {activeRole === 'auditor' && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isCityScaleMode}
                    onClick={toggleCityScaleMode}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold shadow-sm transition-colors ${
                      isCityScaleMode
                        ? 'bg-indigo-300 text-indigo-950'
                        : 'bg-white/15 text-white hover:bg-white/25 ring-1 ring-white/25'
                    }`}
                  >
                    {isCityScaleMode ? (
                      <ToggleRight className="h-4 w-4" />
                    ) : (
                      <ToggleLeft className="h-4 w-4" />
                    )}
                    <span>189 TPS (12,6×)</span>
                  </button>
                )}

                {/* Logged-in Account Menu (Locked to authenticated role) */}
                <div ref={accountMenuRef} className="relative flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Profil Akun Aktif"
                    aria-expanded={isAccountMenuOpen}
                    aria-haspopup="dialog"
                    onClick={() => setIsAccountMenuOpen((prev) => !prev)}
                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-white/15 hover:bg-white/25 px-2.5 text-xs font-semibold text-white transition-colors"
                  >
                    <User className="h-4 w-4 shrink-0" />
                    <span className="hidden sm:inline max-w-[140px] truncate">
                      {currentUser.name}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleLogout}
                    aria-label="Keluar dari akun"
                    title="Keluar / Ganti Akun"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 hover:bg-white/25 px-2.5 text-xs font-semibold text-white transition-colors"
                  >
                    <LogOut className="h-4 w-4 shrink-0" />
                    <span className="hidden md:inline">Keluar</span>
                  </button>

                  {isAccountMenuOpen && (
                    <div
                      role="dialog"
                      aria-label="Informasi Akun Login"
                      className="fixed left-4 right-4 top-16 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80 rounded-xl border border-[#d6ddd8] bg-white p-3 text-slate-900 shadow-2xl z-[1200]"
                    >
                      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Akun Login Aktif
                        </span>
                        <button
                          type="button"
                          aria-label="Tutup menu akun"
                          onClick={() => setIsAccountMenuOpen(false)}
                          className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="mt-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-slate-900 truncate">
                            {currentUser.name}
                          </span>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${currentRole.accentBgClass}`}>
                            {currentRole.label}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-slate-700">
                          {currentUser.unitLabel}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 truncate">
                          {currentUser.email}
                        </p>
                        <p className="pt-1 text-[10px] text-slate-500 leading-snug">
                          Hak akses dan tampilan dikunci sesuai peran login Anda. Untuk berpindah peran/pengguna, silakan keluar terlebih dahulu.
                        </p>
                      </div>

                      {(activeRole === 'command' || activeRole === 'auditor') && (
                        <div className="mt-2.5 border-t border-slate-100 pt-2.5">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isCityScaleMode}
                            onClick={toggleCityScaleMode}
                            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors ${
                              isCityScaleMode
                                ? 'bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200'
                                : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <span>Proyeksi Skala Kota (189 TPS — 12,6×)</span>
                            {isCityScaleMode ? (
                              <ToggleRight className="h-4 w-4 text-emerald-700 shrink-0" />
                            ) : (
                              <ToggleLeft className="h-4 w-4 text-slate-400 shrink-0" />
                            )}
                          </button>
                        </div>
                      )}

                      <div className="mt-2.5 border-t border-slate-100 pt-2.5">
                        <button
                          type="button"
                          onClick={handleLogout}
                          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-slate-800"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          <span>Keluar / Ganti Akun</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Row 2: Role-Specific KPI Strip */}
            {(activeRole === 'command' || activeRole === 'auditor') && (
              <div
                aria-label="Ringkasan Pengurangan Karbon"
                className="grid grid-cols-3 gap-1.5 sm:gap-3"
              >
                <div className="rounded-lg bg-white/10 px-2 py-2 sm:px-3.5 sm:py-2.5 backdrop-blur-sm min-w-0">
                  <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs text-white/85">
                    <Truck className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                    <span className="truncate">Emisi Truk Dihemat</span>
                  </div>
                  <p className="mt-0.5 text-xs sm:text-base font-bold truncate">
                    {scaledCarbon.truckEmissionSavedKg.toLocaleString('id-ID', {
                      maximumFractionDigits: 1,
                    })}{' '}
                    <span className="text-[10px] sm:text-xs font-normal text-white/80">
                      kg CO₂
                      {savedFuelLiter > 0 && (
                        <span className="hidden sm:inline">
                          {` (${savedFuelLiter.toLocaleString('id-ID', {
                            maximumFractionDigits: 1,
                          })} L solar)`}
                        </span>
                      )}
                    </span>
                  </p>
                </div>

                <div className="rounded-lg bg-white/10 px-2 py-2 sm:px-3.5 sm:py-2.5 backdrop-blur-sm min-w-0">
                  <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs text-white/85">
                    <Recycle className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                    <span className="truncate">Emisi Sampah Dihindari</span>
                  </div>
                  <p className="mt-0.5 text-xs sm:text-base font-bold truncate">
                    {scaledCarbon.wasteEmissionAvoidedKg.toLocaleString('id-ID', {
                      maximumFractionDigits: 1,
                    })}{' '}
                    <span className="text-[10px] sm:text-xs font-normal text-white/80">kg CO₂e</span>
                  </p>
                </div>

                <div className="rounded-lg bg-white/20 ring-1 ring-white/30 px-2 py-2 sm:px-3.5 sm:py-2.5 backdrop-blur-sm min-w-0">
                  <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs text-white">
                    <Leaf className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                    <span className="truncate">Total Pengurangan CO₂</span>
                  </div>
                  <p className="mt-0.5 text-xs sm:text-base font-bold truncate">
                    {scaledCarbon.totalCarbonSavedKg.toLocaleString('id-ID', {
                      maximumFractionDigits: 1,
                    })}{' '}
                    <span className="text-[10px] sm:text-xs font-normal text-white/85">kg CO₂e</span>
                  </p>
                </div>
              </div>
            )}

            {activeRole === 'petugas' && (
              <div
                aria-label="Ringkasan Operasional Lapangan"
                className="grid grid-cols-2 gap-2 sm:gap-3"
              >
                <div className="rounded-lg bg-white/10 px-3 py-2 sm:px-4 sm:py-2.5 backdrop-blur-sm min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-teal-100">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Tong Merah Wilayah Anda (&ge;75%)</span>
                  </div>
                  <p className="mt-0.5 text-sm sm:text-base font-bold truncate">
                    {stats.petugasRedCount} titik{' '}
                    <span className="text-xs font-normal text-teal-100">
                      ({Math.round(stats.petugasRedPayloadKg).toLocaleString('id-ID')} kg)
                    </span>
                  </p>
                </div>

                <div className="rounded-lg bg-white/15 ring-1 ring-white/25 px-3 py-2 sm:px-4 sm:py-2.5 backdrop-blur-sm min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-teal-50">
                    <Recycle className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Terpilah Siap Jual (Wilayah Anda)</span>
                  </div>
                  <p className="mt-0.5 text-sm sm:text-base font-bold truncate">
                    {stats.petugasAvailableKg.toLocaleString('id-ID', { maximumFractionDigits: 1 })}{' '}
                    <span className="text-xs font-normal text-teal-100">kg</span>
                  </p>
                </div>
              </div>
            )}

            {activeRole === 'driver' && (
              <div
                aria-label="Ringkasan Navigasi Armada"
                className="grid grid-cols-3 gap-1.5 sm:gap-3"
              >
                {driverProfile === 'gerobak-gang' ? (
                  <>
                    <div className="rounded-lg bg-white/10 px-2 py-2 sm:px-3.5 sm:py-2.5 backdrop-blur-sm min-w-0">
                      <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs text-blue-100">
                        <MapPin className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                        <span className="truncate">Titik Gang Sempit</span>
                      </div>
                      <p className="mt-0.5 text-xs sm:text-base font-bold truncate">
                        5 titik RW
                      </p>
                    </div>

                    <div className="rounded-lg bg-white/10 px-2 py-2 sm:px-3.5 sm:py-2.5 backdrop-blur-sm min-w-0">
                      <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs text-blue-100">
                        <Clock className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                        <span className="truncate">Estimasi Siklus Setor</span>
                      </div>
                      <p className="mt-0.5 text-xs sm:text-base font-bold truncate">
                        18 menit
                      </p>
                    </div>

                    <div className="rounded-lg bg-white/20 ring-1 ring-white/30 px-2 py-2 sm:px-3.5 sm:py-2.5 backdrop-blur-sm min-w-0">
                      <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs text-white">
                        <Fuel className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                        <span className="truncate">Konsumsi BBM</span>
                      </div>
                      <p className="mt-0.5 text-xs sm:text-base font-bold truncate">
                        0,4 L Pertalite
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="rounded-lg bg-white/10 px-2 py-2 sm:px-3.5 sm:py-2.5 backdrop-blur-sm min-w-0">
                      <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs text-blue-100">
                        <Navigation className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                        <span className="truncate">Jarak Rute Aktif</span>
                      </div>
                      <p className="mt-0.5 text-xs sm:text-base font-bold truncate">
                        {(ecoRoute?.totalDistanceKm ?? 28.4).toLocaleString('id-ID', {
                          maximumFractionDigits: 1,
                        })}{' '}
                        <span className="text-[10px] sm:text-xs font-normal text-blue-100">km</span>
                      </p>
                    </div>

                    <div className="rounded-lg bg-white/10 px-2 py-2 sm:px-3.5 sm:py-2.5 backdrop-blur-sm min-w-0">
                      <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs text-blue-100">
                        <Clock className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                        <span className="truncate">Estimasi Waktu</span>
                      </div>
                      <p className="mt-0.5 text-xs sm:text-base font-bold truncate">
                        {Math.round(ecoRoute?.estimatedDurationMin ?? 52)}{' '}
                        <span className="text-[10px] sm:text-xs font-normal text-blue-100">mnt</span>
                      </p>
                    </div>

                    <div className="rounded-lg bg-white/20 ring-1 ring-white/30 px-2 py-2 sm:px-3.5 sm:py-2.5 backdrop-blur-sm min-w-0">
                      <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs text-white">
                        <Fuel className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                        <span className="truncate">Konsumsi Biosolar</span>
                      </div>
                      <p className="mt-0.5 text-xs sm:text-base font-bold truncate">
                        {(ecoRoute?.fuelConsumedLiter ?? 11.2).toLocaleString('id-ID', {
                          maximumFractionDigits: 1,
                        })}{' '}
                        <span className="text-[10px] sm:text-xs font-normal text-blue-100">L</span>
                      </p>
                    </div>
                  </>
                )}
              </div>
            )}

            {activeRole === 'industri' && (
              <div
                aria-label="Ringkasan Bursa B2B"
                className="grid grid-cols-3 gap-1.5 sm:gap-3"
              >
                <div className="rounded-lg bg-white/10 px-2 py-2 sm:px-3.5 sm:py-2.5 backdrop-blur-sm min-w-0">
                  <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs text-amber-100">
                    <ShoppingBag className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                    <span className="truncate">Stok Bursa Tersedia</span>
                  </div>
                  <p className="mt-0.5 text-xs sm:text-base font-bold truncate">
                    {stats.availableKg.toLocaleString('id-ID', { maximumFractionDigits: 1 })}{' '}
                    <span className="text-[10px] sm:text-xs font-normal text-amber-100">kg</span>
                  </p>
                </div>

                <div className="rounded-lg bg-white/10 px-2 py-2 sm:px-3.5 sm:py-2.5 backdrop-blur-sm min-w-0">
                  <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs text-amber-100">
                    <PackageCheck className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                    <span className="truncate">Diklaim Akun Ini</span>
                  </div>
                  <p className="mt-0.5 text-xs sm:text-base font-bold truncate">
                    {stats.buyerClaimedKg.toLocaleString('id-ID', { maximumFractionDigits: 1 })}{' '}
                    <span className="text-[10px] sm:text-xs font-normal text-amber-100">kg</span>
                  </p>
                </div>

                <div className="rounded-lg bg-white/20 ring-1 ring-white/30 px-2 py-2 sm:px-3.5 sm:py-2.5 backdrop-blur-sm min-w-0">
                  <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs text-amber-50">
                    <Leaf className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                    <span className="truncate">Kredit ESG / Scope 3</span>
                  </div>
                  <p className="mt-0.5 text-xs sm:text-base font-bold truncate">
                    {stats.buyerAvoidedCo2Kg.toLocaleString('id-ID', {
                      maximumFractionDigits: 1,
                    })}{' '}
                    <span className="text-[10px] sm:text-xs font-normal text-amber-100">kg CO₂e</span>
                  </p>
                </div>
              </div>
            )}
          </div>
        </header>

        {/* ============================================================ */}
        {/* MAIN WORKSPACE BY ROLE                                       */}
        {/* ============================================================ */}
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 sm:py-5 sm:px-6 lg:px-8"
        >
          {/* ---------------------------------------------------------- */}
          {/* 1. COMMAND CENTER VIEW                                     */}
          {/* ---------------------------------------------------------- */}
          {activeRole === 'command' && (
            <>
              {/* 2 Infrastructure Cards (Cakupan Gang Sempit 150m & Titik Prioritas Merah ≥75%) */}
              <section
                aria-label="Ringkasan infrastruktur koridor"
                className="mb-4 grid grid-cols-2 gap-2 sm:gap-3"
              >
                <div className="rounded-xl border border-[#d6ddd8] bg-white px-3 py-2.5 sm:px-4 sm:py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5">
                  <span className="text-[11px] sm:text-xs font-semibold text-slate-600">
                    Cakupan Gang Sempit (150 m)
                  </span>
                  <span className="text-sm sm:text-base font-bold text-slate-900">
                    {stats.servedAlleys} / {stats.totalAlleys}{' '}
                    <span className="text-[11px] sm:text-xs font-medium text-slate-500">area terlayani</span>
                  </span>
                </div>

                <div className="rounded-xl border border-[#d6ddd8] bg-white px-3 py-2.5 sm:px-4 sm:py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5">
                  <span className="text-[11px] sm:text-xs font-semibold text-slate-600">
                    Titik Prioritas Merah (&ge;75%)
                  </span>
                  <span className="text-sm sm:text-base font-bold text-slate-900">
                    {isCityScaleMode
                      ? `${Math.round(stats.redCount * scaleFactor)} titik`
                      : `${stats.redCount} titik`}{' '}
                    <span className="text-[11px] sm:text-xs font-medium text-slate-500">
                      ({Math.round(stats.redPayloadKg * scaleFactor).toLocaleString('id-ID')} kg)
                    </span>
                  </span>
                </div>
              </section>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                {/* Left 7 cols: EcoMap with + Klik Peta: Tambah Central Tong enabled */}
                <div className={`lg:col-span-7 ${mapWrapperClass(true)}`}>
                  <EcoMap allowAddBin />
                </div>

                {/* Right 5 cols: Scan Kamera Tong (AI) + 3 Tabs */}
                <aside className="lg:col-span-5 flex flex-col rounded-xl border border-[#d6ddd8] bg-white overflow-hidden">
                  <div className="flex items-center justify-between gap-2 border-b border-[#d6ddd8] bg-emerald-50/70 px-3 py-2.5">
                    <span className="text-xs font-semibold text-emerald-950">
                      Deteksi Isi Tong &amp; Bank Sampah
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsCameraOpen(true)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#15803d] hover:bg-[#166534] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors"
                    >
                      {processingJobsCount > 0 ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Camera className="h-3.5 w-3.5" />
                      )}
                      <span>Scan Kamera Tong (AI)</span>
                      {processingJobsCount > 0 && (
                        <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] font-bold">
                          {processingJobsCount}
                        </span>
                      )}
                      {processingJobsCount === 0 && readyToApplyCount > 0 && (
                        <span className="rounded-full bg-amber-300 px-1.5 py-0.5 text-[10px] font-bold text-slate-900">
                          {readyToApplyCount}
                        </span>
                      )}
                    </button>
                  </div>

                  <div className="border-b border-[#d6ddd8] bg-[#f6f7f5] px-2 pt-2">
                    <div
                      role="tablist"
                      aria-label="Panel kerja Command Center"
                      className="grid w-full grid-cols-3 gap-1"
                    >
                      {COMMAND_TABS.map((tab) => {
                        const Icon = tab.icon;
                        const isSelected = commandTab === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={isSelected}
                            onClick={() => setCommandTab(tab.id)}
                            className={`inline-flex items-center justify-center gap-1.5 px-2 py-2.5 text-xs font-semibold border-b-2 transition-colors text-center ${
                              isSelected
                                ? 'border-[#065f46] text-[#065f46] bg-white rounded-t-lg'
                                : 'border-transparent text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{tab.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex-1 p-4 space-y-4">
                    {commandTab === 'routing' && (
                      <>
                        <RouteControlPanel />
                        <section
                          aria-labelledby="map-legend-heading"
                          className="rounded-xl border border-[#d6ddd8] bg-white p-5"
                        >
                          <h2 id="map-legend-heading" className="text-base font-bold text-slate-900">
                            Legenda Peta
                          </h2>
                          <ul className="mt-3.5 grid grid-cols-1 gap-2.5 text-xs text-slate-700 sm:grid-cols-2 lg:grid-cols-1">
                            {LEGEND_ITEMS.map((item) => (
                              <li key={item.label} className="flex items-center gap-2.5">
                                <span
                                  aria-hidden="true"
                                  className={`inline-block h-3.5 w-3.5 shrink-0 ${item.swatchClass}`}
                                />
                                <span>{item.label}</span>
                              </li>
                            ))}
                            <li className="flex items-center gap-2.5">
                              <span
                                aria-hidden="true"
                                className="inline-block h-0.5 w-4 shrink-0 bg-[#0f766e]"
                              />
                              <span>Jalur Eco-Routing Optimal</span>
                            </li>
                            <li className="flex items-center gap-2.5">
                              <span
                                aria-hidden="true"
                                className="inline-block h-0.5 w-4 shrink-0 border-t-2 border-dashed border-[#64748b]"
                              />
                              <span>Jalur Truk Reguler</span>
                            </li>
                          </ul>
                        </section>
                      </>
                    )}
                    {commandTab === 'marketplace' && <MarketplacePanel mode="command" />}
                    {commandTab === 'carbon' && <CarbonDashboard />}
                  </div>
                </aside>
              </div>
            </>
          )}

          {/* ---------------------------------------------------------- */}
          {/* 2. PETUGAS LAPANGAN VIEW (Field-First Layout)              */}
          {/* ---------------------------------------------------------- */}
          {activeRole === 'petugas' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left 7 cols: Hero Scan Card + Live Bin Status List + MarketplacePanel */}
              <div className="lg:col-span-7 space-y-5">
                {/* Prominent Hero Scan Kamera Tong (AI) Card */}
                <section className="rounded-xl border border-teal-200 bg-gradient-to-br from-[#0f766e] to-[#0e7490] p-5 text-white shadow-sm">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                    <Sparkles className="h-3 w-3" /> Wilayah Tugas: {currentUser.unitLabel}
                  </span>
                  <h2 className="mt-2 text-lg font-bold">
                    Scan Kamera Tong (AI) &amp; Triage Otomatis
                  </h2>
                  <p className="mt-1 text-xs sm:text-sm text-teal-100 leading-relaxed">
                    Halo <strong>{currentUser.name}</strong>, ambil atau unggah foto isi tong di {currentUser.unitLabel} untuk deteksi fraksi otomatis. Sampah terpilah langsung masuk ke Marketplace Sirkular; residu penuh ditandai untuk armada angkut.
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsCameraOpen(true)}
                    className="mt-4 inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-white px-5 py-2.5 text-xs sm:text-sm font-bold text-[#0f766e] shadow hover:bg-teal-50 transition-colors"
                  >
                    {processingJobsCount > 0 ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Camera className="h-4 w-4" />
                    )}
                    <span>Scan Kamera Tong (AI) Sekarang</span>
                  </button>
                </section>

                {/* Live Bin Capacity Status List scoped to Petugas's assigned corridor */}
                <section className="rounded-xl border border-[#d6ddd8] bg-white p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h2 className="text-sm font-bold text-slate-900">
                      Status Kapasitas Tong &amp; TPS ({currentUser.unitLabel})
                    </h2>
                    <span className="text-xs font-medium text-slate-500">
                      {stats.petugasCollectionNodes.length} titik tugas
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
                    {stats.petugasCollectionNodes.map((node) => {
                      const badgeCls =
                        node.status === 'RED'
                          ? 'bg-red-100 text-red-800'
                          : node.status === 'YELLOW'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800';
                      const barCls =
                        node.status === 'RED'
                          ? 'bg-red-600'
                          : node.status === 'YELLOW'
                            ? 'bg-amber-500'
                            : 'bg-emerald-600';
                      return (
                        <div
                          key={node.id}
                          className="rounded-lg border border-slate-200 p-3 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-bold text-slate-800 truncate">{node.name}</p>
                              <p className="text-[11px] text-slate-500">
                                {node.district} · {node.dominantWaste}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeCls}`}
                            >
                              {node.fillPercentage}%
                            </span>
                          </div>
                          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${barCls}`}
                              style={{ width: `${Math.min(100, node.fillPercentage)}%` }}
                            />
                          </div>
                          <p className="mt-1 text-[10px] text-slate-500">
                            Muatan: {node.currentLoadKg} / {node.capacityKg} kg
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Field Marketplace view: post sorted waste only (no buyer selector) */}
                <section className="rounded-xl border border-[#d6ddd8] bg-white p-4 sm:p-5">
                  <MarketplacePanel mode="field" />
                </section>
              </div>

              {/* Right 5 cols: Read-only EcoMap (no + Tambah Central Tong) */}
              <div className="lg:col-span-5">
                <div className="rounded-xl border border-[#d6ddd8] bg-white p-3 space-y-2">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600 px-1">
                    Peta Status Tong {currentUser.unitLabel}
                  </h2>
                  <div className={mapWrapperClass(false)}>
                    <EcoMap allowAddBin={false} />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ---------------------------------------------------------- */}
          {/* 3. INDUSTRI / UMKM VIEW (B2B Procurement Layout)           */}
          {/* ---------------------------------------------------------- */}
          {/* 3. ARMADA & PENGEMUDI VIEW (Driver Navigation Layout)      */}
          {/* ---------------------------------------------------------- */}
          {activeRole === 'driver' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left 7 cols: Read-only EcoMap titled "Peta Navigasi Rute & Titik Jemput" */}
              <div className="lg:col-span-7">
                <div className="rounded-xl border border-[#d6ddd8] bg-white p-3 space-y-2">
                  <div className="flex items-center gap-1.5 px-1 text-[#1e3a8a]">
                    <Navigation className="h-3.5 w-3.5" />
                    <h2 className="text-xs font-bold uppercase tracking-wider">
                      Peta Navigasi Rute &amp; Titik Jemput
                    </h2>
                  </div>
                  <div className={mapWrapperClass(false)}>
                    <EcoMap allowAddBin={false} />
                  </div>
                </div>
              </div>

              {/* Right 5 cols: Locked Fleet Profile Card + Manifest + RouteControlPanel */}
              <div className="lg:col-span-5 space-y-4">
                {/* Locked Vehicle / Driver Identity Card + Action Button */}
                <section className="rounded-xl border border-blue-200 bg-white p-4 shadow-sm space-y-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#1e3a8a]">
                      Armada Bertugas (Sesuai Akun Login)
                    </p>
                    <p className="mt-1 text-sm font-bold text-slate-900">
                      {currentUser.unitLabel}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Pengemudi: <strong>{currentUser.name}</strong> · {currentUser.orgLabel}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isDriverRouting}
                    onClick={() => void calculateDriverRoute(driverProfile)}
                    className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors disabled:opacity-60 ${
                      driverProfile === 'gerobak-gang'
                        ? 'bg-[#15803d] hover:bg-[#166534]'
                        : 'bg-[#1e3a8a] hover:bg-[#1e40af]'
                    }`}
                  >
                    {isDriverRouting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Navigation className="h-4 w-4" />
                    )}
                    <span>Hitung Rute Optimal Armada Ini</span>
                  </button>
                </section>

                {/* Profile 1: Narrow-Alley Collector Manifest + Shift Schedule */}
                {driverProfile === 'gerobak-gang' && (
                  <section className="rounded-xl border border-[#d6ddd8] bg-white p-4 space-y-3">
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-950">
                      <div className="flex items-center gap-1.5 font-bold">
                        <Clock className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                        <span>Jadwal &amp; Slot Setor WIB</span>
                      </div>
                      <p className="mt-0.5 text-[11px] font-medium text-emerald-900">
                        Shift Pagi Hulu: 06:00 – 06:45 WIB (Wajib setor sebelum Truk Compactor tiba pukul 07:00 WIB)
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Manifes Jemput Gang Sempit &rarr; Setor TPS
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          Pasangan titik gang sempit dengan Central Tong / TPS terdekat
                        </p>
                      </div>
                      <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-1 text-[10px] font-bold text-emerald-800">
                        QR Pass Slot TPS Aktif
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {stats.alleyDropoffPairs.map(({ alley, nearestTarget, distanceMeter }, idx) => {
                        const slotWindows = ['06:05 WIB', '06:18 WIB', '06:30 WIB', '06:40 WIB'];
                        const slotTime = slotWindows[idx] ?? `06:${Math.min(44, 5 + idx * 12).toString().padStart(2, '0')} WIB`;
                        return (
                          <div
                            key={alley.id}
                            className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-slate-900">{alley.name}</span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                  {slotTime}
                                </span>
                                <span className="rounded bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-800">
                                  {alley.district}
                                </span>
                              </div>
                            </div>
                            {nearestTarget && (
                              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                                <span className="inline-flex items-center gap-1.5">
                                  <ArrowRight className="h-3.5 w-3.5 text-[#1e3a8a] shrink-0" />
                                  <span>
                                    Setor ke <strong>{nearestTarget.name}</strong> ({distanceMeter} m)
                                  </span>
                                </span>
                                <span className="text-[10px] font-semibold text-emerald-700 shrink-0">
                                  Slot 15–30 mnt
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Profile 2 & 3: Compactor Truck Corridor Manifest + Shift Schedule + RouteControlPanel */}
                {(driverProfile === 'truk-timur' || driverProfile === 'truk-selatan') && (
                  <>
                    <section className="rounded-xl border border-[#d6ddd8] bg-white p-4 space-y-3">
                      <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs text-blue-950">
                        <div className="flex items-center gap-1.5 font-bold">
                          <Clock className="h-3.5 w-3.5 text-[#1e3a8a] shrink-0" />
                          <span>Jadwal &amp; Slot Jemput WIB</span>
                        </div>
                        <p className="mt-0.5 text-[11px] font-medium text-blue-900">
                          {driverProfile === 'truk-timur'
                            ? 'Shift 1 Koridor Timur: 07:00 – 08:30 WIB • Target Tiba TPA Benowo: 08:45 WIB'
                            : 'Shift 2 Koridor Selatan & SIER: 08:30 – 10:00 WIB • Target Tiba TPA Benowo: 10:15 WIB'}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-slate-900">
                          {driverProfile === 'truk-timur'
                            ? 'Manifes Jemput Koridor Timur -> TPA Benowo'
                            : 'Manifes Jemput Koridor Selatan & SIER -> TPA Benowo'}
                        </h3>
                        <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-[#1e3a8a]">
                          {(driverProfile === 'truk-timur'
                            ? stats.eastCorridorStops
                            : stats.southCorridorStops
                          ).length}{' '}
                          titik
                        </span>
                      </div>

                      <div className="space-y-2">
                        {(driverProfile === 'truk-timur'
                          ? stats.eastCorridorStops
                          : stats.southCorridorStops
                        ).map((stop, idx) => {
                          const isRed = stop.status === 'RED';
                          const eastSlots = ['07:10 WIB', '07:30 WIB', '07:50 WIB', '08:10 WIB'];
                          const southSlots = ['08:40 WIB', '09:05 WIB', '09:30 WIB', '09:45 WIB'];
                          const pickupSlot =
                            driverProfile === 'truk-timur'
                              ? eastSlots[idx] ?? '08:15 WIB'
                              : southSlots[idx] ?? '09:45 WIB';
                          return (
                            <div
                              key={stop.id}
                              className={`flex items-center justify-between gap-2 rounded-lg border p-2.5 text-xs ${
                                isRed
                                  ? 'border-red-200 bg-red-50/70'
                                  : 'border-slate-200 bg-slate-50/50'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-[#1e3a8a] shrink-0">
                                    {pickupSlot}
                                  </span>
                                  <p className="font-bold text-slate-900 truncate">{stop.name}</p>
                                </div>
                                <p className="mt-0.5 text-[11px] text-slate-500">
                                  {stop.district} · {stop.currentLoadKg} / {stop.capacityKg} kg
                                </p>
                              </div>
                              <span
                                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  isRed
                                    ? 'bg-red-600 text-white'
                                    : stop.status === 'YELLOW'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-emerald-100 text-emerald-800'
                                }`}
                              >
                                {isRed ? `PRIORITAS ${stop.fillPercentage}%` : `${stop.fillPercentage}%`}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  </>
                )}

                {/* Corridor-Locked Route Comparison & Road Disruption Controls */}
                <section
                  aria-label="Perbandingan Rute dan Simulasi Gangguan Jalan"
                  className="rounded-xl border border-[#d6ddd8] bg-white p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      Perbandingan Rute &amp; Gangguan Jalan
                    </h3>
                    <span className="text-[11px] font-semibold text-[#1e3a8a]">
                      {driverProfile === 'gerobak-gang'
                        ? 'Koridor Hulu RW'
                        : driverProfile === 'truk-timur'
                          ? 'Koridor Timur'
                          : 'Koridor Selatan'}
                    </span>
                  </div>

                  {regularRoute && ecoRoute && (
                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <p className="text-[11px] font-semibold text-slate-500">Rute Reguler</p>
                        <p className="mt-1 font-bold text-slate-800">
                          {regularRoute.totalDistanceKm.toFixed(1)} km ·{' '}
                          {Math.round(regularRoute.estimatedDurationMin)} mnt
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-600">
                          {regularRoute.carbonEmissionKg.toFixed(2)} kg CO₂
                        </p>
                      </div>

                      <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
                        <p className="text-[11px] font-semibold text-emerald-800">Eco-Routing</p>
                        <p className="mt-1 font-bold text-emerald-950">
                          {ecoRoute.totalDistanceKm.toFixed(1)} km ·{' '}
                          {Math.round(ecoRoute.estimatedDurationMin)} mnt
                        </p>
                        <p className="mt-0.5 text-[11px] font-semibold text-emerald-800">
                          {ecoRoute.carbonEmissionKg.toFixed(2)} kg CO₂
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2 pt-1 border-t border-slate-100">
                    <p className="text-[11px] font-semibold text-slate-600">
                      Simulasi Gangguan Jalan (Rerouting Otomatis)
                    </p>
                    {DISRUPTION_PRESETS.map((preset) => {
                      const isActive = disruptions.some(
                        (d) => d.title === preset.title && d.isActive
                      );
                      return (
                        <button
                          key={preset.title}
                          type="button"
                          role="switch"
                          aria-checked={isActive}
                          onClick={() => handleToggleDriverDisruption(preset)}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                            isActive
                              ? 'border-orange-300 bg-orange-50 text-orange-950'
                              : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="font-bold truncate">{preset.title}</p>
                            <p className="text-[11px] opacity-80 truncate">{preset.subtitle}</p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              isActive
                                ? 'bg-orange-600 text-white'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {isActive ? 'Aktif' : 'Normal'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* ---------------------------------------------------------- */}
          {/* 4. INDUSTRI / UMKM VIEW (B2B Procurement Layout)           */}
          {/* ---------------------------------------------------------- */}
          {activeRole === 'industri' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left 7 cols: Buyer guidance banner + Locked MarketplacePanel */}
              <div className="lg:col-span-7 space-y-4">
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
                  <div className="flex items-start gap-2.5">
                    <MapPin className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                    <div className="text-xs leading-relaxed">
                      <p className="font-bold">
                        Portal Pengadaan Bahan Baku — {currentUser.unitLabel}
                      </p>
                      <p className="mt-0.5 text-amber-900/90">
                        Selamat datang, <strong>{currentUser.name}</strong>. Daftar limbah di bawah telah diurutkan otomatis sesuai preferensi bahan baku dan jarak Haversine terdekat ke fasilitas Anda. Klik <strong>Take Limbah</strong> untuk mengunci stok pengambilan.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-[#d6ddd8] bg-white p-4 sm:p-5">
                  <MarketplacePanel mode="buyer" lockedBuyerId={currentUser.buyerId} />
                </div>

                <section className="rounded-xl border border-amber-200 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">Digital Wallet BSU</h2>
                      <p className="text-xs text-slate-500">Saldo prototype dari material yang berhasil disalurkan.</p>
                    </div>
                    <span className="rounded-full bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-800">SIMULASI</span>
                  </div>
                  <div className="mt-3 flex items-end justify-between rounded-lg bg-amber-50 p-3">
                    <div><p className="text-[11px] text-amber-800">Saldo tersedia</p><p className="text-xl font-bold text-amber-950">Rp {(stats.buyerClaimedKg * 1250).toLocaleString('id-ID')}</p></div>
                    <p className="text-right text-[11px] text-amber-800">{stats.buyerClaimedKg.toFixed(1)} kg<br />material diklaim</p>
                  </div>
                  <div className="mt-3 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs">
                    <span className="font-semibold text-emerald-900">ESG / Scope 3 contribution</span>
                    <span className="font-bold text-emerald-800">{stats.buyerAvoidedCo2Kg.toFixed(1)} kg CO₂e</span>
                  </div>
                </section>
              </div>

              {/* Right 5 cols: Read-only EcoMap */}
              <div className="lg:col-span-5">
                <div className="rounded-xl border border-[#d6ddd8] bg-white p-3 space-y-2">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-amber-900 px-1">
                    Peta Titik Penjemputan Bahan Baku
                  </h2>
                  <div className={mapWrapperClass(false)}>
                    <EcoMap allowAddBin={false} />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ---------------------------------------------------------- */}
          {/* 4. AUDITOR LINGKUNGAN VIEW (MRV Audit Layout)              */}
          {/* ---------------------------------------------------------- */}
          {activeRole === 'auditor' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left 7 cols: Full-width CarbonDashboard + PRD Methodology Verification Card */}
              <div className="lg:col-span-7 space-y-5">
                <CarbonDashboard />
                <WhatIfSimulator summary={carbonSummary} />

                <section className="rounded-xl border border-indigo-200 bg-white p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">AI Telematics &amp; Anomaly Audit</h2>
                      <p className="text-xs text-slate-500">Pemeriksaan rasio BBM terhadap baseline armada.</p>
                    </div>
                    <span className="rounded-full bg-emerald-100 px-2 py-1 text-[10px] font-bold text-emerald-800">NORMAL</span>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-lg bg-indigo-50 p-2"><p className="text-slate-500">Aktual</p><p className="font-bold text-indigo-900">0,36 L/km</p></div>
                    <div className="rounded-lg bg-slate-50 p-2"><p className="text-slate-500">Rentang audit</p><p className="font-bold text-slate-800">0,33–0,40</p></div>
                    <div className="rounded-lg bg-emerald-50 p-2"><p className="text-slate-500">Anomali</p><p className="font-bold text-emerald-800">Tidak ada</p></div>
                  </div>
                  <div className="mt-3 flex items-center justify-between rounded-lg border border-dashed border-indigo-200 px-3 py-2 text-xs">
                    <span className="text-slate-600">Status sertifikat Carbon Avoidance (MRV)</span>
                    <button type="button" className="rounded-md bg-indigo-700 px-2.5 py-1.5 font-semibold text-white hover:bg-indigo-800">Terbitkan Prototype</button>
                  </div>
                </section>

                <section
                  aria-label="Verifikasi Metodologi PRD"
                  className="rounded-xl border border-indigo-200 bg-white p-4 sm:p-5 shadow-sm"
                >
                  <div className="flex items-center gap-2 mb-3">
                    <div className="rounded-lg bg-indigo-50 p-2 text-[#3730a3]">
                      <Scale className="h-4 w-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">
                        Verifikasi Metodologi MRV GRK (PRD Section 3.1)
                      </h2>
                      <p className="text-xs text-slate-500">
                        Parameter baku perhitungan emisi armada &amp; pengalihan limbah
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 p-3">
                      <p className="text-[11px] text-slate-500">Faktor Emisi Solar</p>
                      <p className="mt-1 text-sm font-bold text-[#3730a3]">
                        {DIESEL_EMISSION_FACTOR_KG_CO2_PER_L.toFixed(2)} kg CO₂/L
                      </p>
                    </div>
                    <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 p-3">
                      <p className="text-[11px] text-slate-500">Konsumsi Dasar Truk</p>
                      <p className="mt-1 text-sm font-bold text-[#3730a3]">
                        {BASE_FUEL_CONSUMPTION_L_PER_KM.toFixed(2)} L/km
                      </p>
                    </div>
                    <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 p-3">
                      <p className="text-[11px] text-slate-500">Penghindaran Limbah</p>
                      <p className="mt-1 text-sm font-bold text-[#3730a3]">
                        {WASTE_AVOIDANCE_FACTOR_KG_CO2E_PER_KG.toFixed(2)} kg CO₂e/kg
                      </p>
                    </div>
                    <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 p-3">
                      <p className="text-[11px] text-slate-500">Pengali 189 TPS Kota</p>
                      <p className="mt-1 text-sm font-bold text-[#3730a3]">
                        {CITY_SCALE_MULTIPLIER}×
                      </p>
                    </div>
                  </div>
                </section>
              </div>

              {/* Right 5 cols: Read-only EcoMap */}
              <div className="lg:col-span-5">
                <div className="rounded-xl border border-[#d6ddd8] bg-white p-3 space-y-2">
                  <div className="flex items-center gap-1.5 px-1 text-[#3730a3]">
                    <FileCheck2 className="h-3.5 w-3.5" />
                    <h2 className="text-xs font-bold uppercase tracking-wider">
                      Peta Referensi Spasial Koridor Pilot
                    </h2>
                  </div>
                  <div className={mapWrapperClass(false)}>
                    <EcoMap allowAddBin={false} />
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>

        <footer className="border-t border-[#d6ddd8] bg-white">
          <div className="mx-auto flex max-w-[1440px] flex-col gap-1 px-4 py-4 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
            <span>
              EcoRoute SBY · Area Pilot Koridor Keputih, Sukolilo, Rungkut SIER hingga TPA Benowo
            </span>
            <span>
              Data peta OpenStreetMap · Perutean OSRM API ·{' '}
              {supabaseStatus === 'connected'
                ? 'DB: Supabase Terhubung'
                : supabaseStatus === 'loading'
                  ? 'DB: Menghubungkan Supabase...'
                  : supabaseStatus === 'error'
                    ? 'DB: Supabase Error (Fallback Lokal)'
                    : 'DB: Lokal (In-Memory)'}
            </span>
          </div>
        </footer>
      </div>

      <CameraScanModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        allowedDistricts={activeRole === 'petugas' ? currentUser.assignedDistricts : undefined}
      />

      {(activeRole === 'command' || activeRole === 'petugas') &&
        !isCameraOpen &&
        detectionJobs.length > 0 && (
        <aside
          aria-label="Status deteksi AI di background"
          className="fixed bottom-4 right-4 z-40 w-[340px] max-w-[calc(100vw-2rem)] rounded-xl border border-[#d6ddd8] bg-white shadow-xl"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3.5 py-2.5">
            <button
              type="button"
              onClick={() => setIsDockCollapsed((v) => !v)}
              className="flex min-w-0 flex-1 items-center gap-2 text-left"
            >
              {processingJobsCount > 0 ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#0f766e]" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#15803d]" />
              )}
              <span className="truncate text-xs font-bold text-slate-900">
                {processingJobsCount > 0
                  ? `${processingJobsCount} gambar diproses AI...`
                  : `${detectionJobs.length} hasil deteksi AI`}
              </span>
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setIsCameraOpen(true)}
                className="inline-flex items-center gap-1 rounded-md bg-[#f0fdfa] px-2 py-1 text-[11px] font-semibold text-[#0f766e] hover:bg-emerald-100"
              >
                <Plus className="h-3 w-3" />
                Tambah
              </button>
              {processingJobsCount === 0 && (
                <button
                  type="button"
                  onClick={clearCompletedDetectionJobs}
                  aria-label="Bersihkan daftar deteksi background"
                  className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {!isDockCollapsed && (
            <ul className="max-h-56 divide-y divide-slate-100 overflow-y-auto px-3.5 py-1.5">
              {detectionJobs.map((job) => (
                <li key={job.id} className="flex items-center gap-2.5 py-2 text-xs">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={job.previewSrc}
                    alt={job.imageLabel}
                    className="h-9 w-9 shrink-0 rounded-md border border-slate-200 object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-slate-800">{job.nodeName}</p>
                    {job.status === 'PROCESSING' && (
                      <p className="truncate text-[11px] text-[#0f766e]">Menganalisis {job.imageLabel}...</p>
                    )}
                    {job.status === 'DONE' && job.result && (
                      <p className={`truncate text-[11px] ${job.result.placementStatus === 'SALAH_TEMPAT' ? 'text-red-600' : 'text-slate-600'}`}>
                        {job.result.placementStatus === 'SALAH_TEMPAT' ? '⚠️ Salah tempat · ' : ''}
                        {job.result.wasteCategory} ({job.result.fillPercentage}%) ·{' '}
                        <span className="font-semibold">
                          {job.result.decision === 'LAYAK_MARKETPLACE' ? 'Marketplace' : 'TPA'}
                        </span>
                      </p>
                    )}
                    {job.status === 'ERROR' && (
                      <p className="inline-flex items-center gap-1 truncate text-[11px] text-red-600">
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        Gagal diproses
                      </p>
                    )}
                  </div>
                  {job.status === 'ERROR' && (
                    <button
                      type="button"
                      onClick={() => retryDetectionJob(job.id)}
                      className="shrink-0 rounded-md border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                    >
                      Coba Lagi
                    </button>
                  )}
                  {job.status === 'DONE' && !job.applied && (
                    <button
                      type="button"
                      onClick={() => applyDetectionJob(job.id)}
                      className="shrink-0 rounded-md bg-[#15803d] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#166534]"
                    >
                      Terapkan
                    </button>
                  )}
                  {job.status === 'DONE' && job.applied && (
                    <span className="shrink-0 text-[10px] font-semibold text-emerald-700">
                      Diterapkan
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </aside>
      )}
    </>
  );
}

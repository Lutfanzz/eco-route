'use client';

import { useState, useMemo, useCallback } from 'react';
import {
  ShoppingBag,
  MapPin,
  Weight,
  Star,
  CheckCircle,
  Plus,
  Package,
  Truck,
  Leaf,
  TrendingDown,
} from 'lucide-react';
import { useEcoStore } from '@/store/useEcoStore';
import {
  enrichAndSortItems,
  buildConsolidationSummary,
} from '@/lib/geospatial';
import type { MarketplaceItem, WasteCategory, WasteNode } from '@/types/ecoroute';

// ─── Constants ────────────────────────────────────────────────────────────────

const CATEGORY_LABELS: Record<WasteCategory, string> = {
  ORGANIC: 'Organik',
  PLASTIC_PET: 'Plastik PET',
  CARDBOARD: 'Kardus',
  MIXED_RESIDUAL: 'Campuran',
};

const CATEGORY_COLORS: Record<WasteCategory, string> = {
  ORGANIC: 'bg-green-100 text-green-800',
  PLASTIC_PET: 'bg-blue-100 text-blue-800',
  CARDBOARD: 'bg-amber-100 text-amber-800',
  MIXED_RESIDUAL: 'bg-slate-100 text-slate-700',
};

const PRICE_PER_KG: Record<WasteCategory, number> = {
  ORGANIC: 500,
  PLASTIC_PET: 3500,
  CARDBOARD: 1500,
  MIXED_RESIDUAL: 0,
};

/** kg CO₂e dihindari per kg sampah teralihkan (dari carbonEngine PRD 3.1) */
const WASTE_AVOIDANCE_FACTOR = 1.2;

// ─── Sub-components ───────────────────────────────────────────────────────────

function CategoryBadge({ category }: { category: WasteCategory }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${CATEGORY_COLORS[category]}`}
    >
      {CATEGORY_LABELS[category]}
    </span>
  );
}

function ScoreMeter({ score }: { score: number | undefined }) {
  if (score === undefined) return null;
  const color =
    score >= 70
      ? 'text-emerald-600'
      : score >= 40
      ? 'text-amber-600'
      : 'text-slate-400';
  return (
    <span
      title={`Skor kecocokan AI: ${score}/100`}
      className={`flex items-center gap-0.5 text-[10px] font-bold tabular-nums ${color}`}
    >
      <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
      {score}
    </span>
  );
}

// ─── Carbon Impact Toast ──────────────────────────────────────────────────────

interface CarbonToastProps {
  weightKg: number;
  onDismiss: () => void;
}

function CarbonToast({ weightKg, onDismiss }: CarbonToastProps) {
  const co2Saved = (weightKg * WASTE_AVOIDANCE_FACTOR).toFixed(1);
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-start gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50 p-3 shadow-sm"
    >
      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-100">
        <Leaf className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1 text-xs">
        <p className="font-bold text-emerald-900">Transaksi Berhasil! 🎉</p>
        <p className="mt-0.5 text-emerald-700">
          <strong>{weightKg} kg</strong> sampah teralihkan →{' '}
          <span className="inline-flex items-center gap-0.5 font-bold text-emerald-800">
            <TrendingDown className="h-3 w-3" aria-hidden="true" />
            {co2Saved} kg CO₂e dihindari
          </span>
        </p>
        <p className="mt-0.5 text-emerald-600">
          Metrik karbon diperbarui secara langsung.
        </p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Tutup notifikasi karbon"
        className="shrink-0 text-emerald-500 hover:text-emerald-700 text-xs font-semibold"
      >
        ✕
      </button>
    </div>
  );
}

// ─── Add Listing Form ─────────────────────────────────────────────────────────

interface AddListingFormProps {
  sourceNodes: WasteNode[];
  onAdd: () => void;
  addMarketplaceListing: (item: Omit<MarketplaceItem, 'id' | 'status'>) => void;
}

function AddListingForm({
  sourceNodes,
  onAdd,
  addMarketplaceListing,
}: AddListingFormProps) {
  const [sourceNodeId, setSourceNodeId] = useState('');
  const [category, setCategory] = useState<WasteCategory>('PLASTIC_PET');
  const [weightKg, setWeightKg] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const sourceNode = sourceNodes.find((n) => n.id === sourceNodeId) ?? null;

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!sourceNode) return;
      const weight = parseFloat(weightKg);
      if (!weight || weight <= 0) return;

      addMarketplaceListing({
        sourceNodeId: sourceNode.id,
        sourceName: sourceNode.name,
        lat: sourceNode.lat,
        lng: sourceNode.lng,
        wasteCategory: category,
        title: `${CATEGORY_LABELS[category]} dari ${sourceNode.name}`,
        weightKg: weight,
        pricePerKg: PRICE_PER_KG[category],
      });

      setSourceNodeId('');
      setWeightKg('');
      setSubmitted(true);
      setTimeout(() => {
        setSubmitted(false);
        onAdd();
      }, 1500);
    },
    [sourceNode, category, weightKg, addMarketplaceListing, onAdd]
  );

  if (submitted) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 py-4 text-sm font-semibold text-emerald-700">
        <CheckCircle className="h-4 w-4" aria-hidden="true" />
        Postingan limbah berhasil ditambahkan!
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
    >
      <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800">
        Posting Limbah Baru (Industri / Warga)
      </h3>

      <div>
        <label
          htmlFor="add-listing-source"
          className="mb-1 block text-xs font-medium text-slate-600"
        >
          Lokasi Sumber
        </label>
        <select
          id="add-listing-source"
          required
          value={sourceNodeId}
          onChange={(e) => setSourceNodeId(e.target.value)}
          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0f766e] focus:outline-none focus:ring-2 focus:ring-[#0f766e]/30"
        >
          <option value="">-- Pilih titik sumber --</option>
          {sourceNodes.map((n) => (
            <option key={n.id} value={n.id}>
              {n.name} · {n.district}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label
            htmlFor="add-listing-category"
            className="mb-1 block text-xs font-medium text-slate-600"
          >
            Kategori
          </label>
          <select
            id="add-listing-category"
            value={category}
            onChange={(e) => setCategory(e.target.value as WasteCategory)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0f766e] focus:outline-none focus:ring-2 focus:ring-[#0f766e]/30"
          >
            {(Object.entries(CATEGORY_LABELS) as [WasteCategory, string][]).map(
              ([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              )
            )}
          </select>
        </div>
        <div>
          <label
            htmlFor="add-listing-weight"
            className="mb-1 block text-xs font-medium text-slate-600"
          >
            Berat (kg)
          </label>
          <input
            id="add-listing-weight"
            type="number"
            required
            min={1}
            max={5000}
            step={0.5}
            value={weightKg}
            onChange={(e) => setWeightKg(e.target.value)}
            placeholder="mis. 80"
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0f766e] focus:outline-none focus:ring-2 focus:ring-[#0f766e]/30"
          />
        </div>
      </div>

      {weightKg && parseFloat(weightKg) > 0 && (
        <p className="text-[10px] text-slate-500">
          Estimasi nilai:{' '}
          <span className="font-bold text-slate-800">
            Rp{' '}
            {(parseFloat(weightKg) * PRICE_PER_KG[category]).toLocaleString(
              'id-ID'
            )}
          </span>{' '}
          · CO₂e dihindari:{' '}
          <span className="font-bold text-emerald-700">
            {(parseFloat(weightKg) * WASTE_AVOIDANCE_FACTOR).toFixed(1)} kg
          </span>
        </p>
      )}

      <button
        type="submit"
        disabled={!sourceNodeId || !weightKg || parseFloat(weightKg) <= 0}
        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0f766e] py-2 text-xs font-semibold text-white transition-colors hover:bg-[#115e59] disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        Tambah Postingan Limbah
      </button>
    </form>
  );
}

// ─── Marketplace Item Card ────────────────────────────────────────────────────

interface ItemCardProps {
  item: MarketplaceItem;
  isSelected: boolean;
  onToggleSelect: () => void;
  onTake: () => void;
  activeBuyer: WasteNode | null;
  isTaking: boolean;
  allowSelect: boolean;
}

function ItemCard({
  item,
  isSelected,
  onToggleSelect,
  onTake,
  activeBuyer,
  isTaking,
  allowSelect,
}: ItemCardProps) {
  const isTaken = item.status === 'TAKEN';
  const co2Preview = (item.weightKg * WASTE_AVOIDANCE_FACTOR).toFixed(1);

  return (
    <article
      className={`rounded-xl border p-3.5 transition-all ${
        isTaken
          ? 'border-slate-100 bg-slate-50 opacity-60'
          : isSelected
          ? 'border-[#0f766e] bg-emerald-50 ring-1 ring-[#0f766e]/30'
          : 'border-slate-200 bg-white hover:border-slate-300'
      }`}
    >
      {/* Top row */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <CategoryBadge category={item.wasteCategory} />
            {item.matchScore !== undefined && (
              <ScoreMeter score={item.matchScore} />
            )}
            {isTaken && (
              <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                Sudah Diambil
              </span>
            )}
          </div>
          <p className="mt-1 truncate text-xs font-semibold leading-tight text-slate-900">
            {item.title}
          </p>
        </div>

        {/* Select checkbox for consolidation */}
        {!isTaken && allowSelect && (
          <input
            type="checkbox"
            aria-label={`Pilih ${item.title} untuk konsolidasi`}
            checked={isSelected}
            onChange={onToggleSelect}
            className="mt-0.5 h-4 w-4 cursor-pointer rounded border-slate-300 accent-[#0f766e]"
          />
        )}
      </div>

      {/* Stats row */}
      <div className="mt-2 flex flex-wrap items-center gap-3 text-[10px] text-slate-500">
        <span className="flex items-center gap-1">
          <Weight className="h-2.5 w-2.5" aria-hidden="true" />
          <strong className="text-slate-700">{item.weightKg} kg</strong>
        </span>
        <span>Rp {item.pricePerKg.toLocaleString('id-ID')}/kg</span>
        {item.distanceKm !== undefined && activeBuyer && (
          <span className="flex items-center gap-1">
            <MapPin className="h-2.5 w-2.5 text-[#0f766e]" aria-hidden="true" />
            <strong className="text-[#0f766e]">{item.distanceKm} km</strong>
          </span>
        )}
        <span className="flex items-center gap-1 text-slate-400">
          <MapPin className="h-2.5 w-2.5" aria-hidden="true" />
          {item.sourceName}
        </span>
      </div>

      {/* Economic value + CO₂ preview */}
      <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[10px]">
        <span className="font-semibold text-slate-700">
          Nilai:{' '}
          <span className="text-[#0f766e]">
            Rp {(item.weightKg * item.pricePerKg).toLocaleString('id-ID')}
          </span>
        </span>
        {!isTaken && (
          <span className="flex items-center gap-0.5 font-semibold text-emerald-700">
            <Leaf className="h-2.5 w-2.5" aria-hidden="true" />
            -{co2Preview} kg CO₂e jika diambil
          </span>
        )}
      </div>

      {/* Take button — only shown when buyer is selected and item is available */}
      {!isTaken && activeBuyer && (
        <button
          type="button"
          disabled={isTaking}
          onClick={onTake}
          className="mt-2.5 flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#15803d] text-[11px] font-semibold text-white transition-colors hover:bg-[#166534] active:bg-[#14532d] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isTaking ? (
            <>
              <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-white border-t-transparent" />
              Memproses...
            </>
          ) : (
            <>
              <CheckCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Take Limbah
            </>
          )}
        </button>
      )}
    </article>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

interface MarketplacePanelProps {
  lockedBuyerId?: string;
  mode?: 'command' | 'field' | 'buyer';
}

export default function MarketplacePanel({
  lockedBuyerId,
  mode = 'command',
}: MarketplacePanelProps) {
  const nodes = useEcoStore((s) => s.nodes);
  const marketplaceItems = useEcoStore((s) => s.marketplaceItems);
  const carbonSummary = useEcoStore((s) => s.carbonSummary);
  const addMarketplaceListing = useEcoStore((s) => s.addMarketplaceListing);
  const takeMarketplaceItem = useEcoStore((s) => s.takeMarketplaceItem);

  const [selectedBuyerId, setSelectedBuyerId] = useState('');
  const activeBuyerId =
    mode === 'field' ? '' : lockedBuyerId ?? selectedBuyerId;
  const setActiveBuyerId = setSelectedBuyerId;
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(new Set());
  const [takingIds, setTakingIds] = useState<Set<string>>(new Set());
  const [showAddForm, setShowAddForm] = useState(false);
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'AVAILABLE' | 'TAKEN'>(
    'AVAILABLE'
  );

  // Toast state: tracks the most recent "take" action for carbon feedback
  const [lastTakeToast, setLastTakeToast] = useState<{
    weightKg: number;
    id: string;
  } | null>(null);

  const industryBuyers = nodes.filter((n) => n.type === 'INDUSTRY_BUYER');
  const activeBuyer = industryBuyers.find((n) => n.id === activeBuyerId) ?? null;

  const sourceNodes = nodes.filter(
    (n) =>
      n.type === 'CENTRAL_BIN' ||
      n.type === 'TPS' ||
      n.type === 'INDUSTRY_BUYER'
  );

  // ── Enrich + sort items via geospatial.ts ────────────────────────────────────
  const sortedItems = useMemo(
    () => enrichAndSortItems(marketplaceItems, activeBuyer),
    [marketplaceItems, activeBuyer]
  );

  const displayedItems = useMemo(
    () =>
      filterStatus === 'ALL'
        ? sortedItems
        : sortedItems.filter((i) => i.status === filterStatus),
    [sortedItems, filterStatus]
  );

  // ── Consolidation summary ────────────────────────────────────────────────────
  const selectedItems = useMemo(
    () =>
      sortedItems.filter(
        (i) => selectedItemIds.has(i.id) && i.status === 'AVAILABLE'
      ),
    [sortedItems, selectedItemIds]
  );
  const consolidation = useMemo(
    () => buildConsolidationSummary(selectedItems, activeBuyer),
    [selectedItems, activeBuyer]
  );

  const toggleSelect = useCallback((id: string) => {
    setSelectedItemIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }, []);

  // ── Take single item → calls Zustand → updates carbonSummary immediately ─────
  const handleTake = useCallback(
    async (itemId: string) => {
      if (!activeBuyerId) return;

      const item = marketplaceItems.find((i) => i.id === itemId);
      if (!item || item.status === 'TAKEN') return;

      setTakingIds((prev) => new Set(prev).add(itemId));
      await new Promise<void>((resolve) => setTimeout(resolve, 400));

      // This calls takeMarketplaceItem in useEcoStore which:
      // 1. Marks item as TAKEN
      // 2. Adds weightKg to wasteDivertedKg
      // 3. Adds weightKg*1.2 to wasteEmissionAvoidedKg
      // 4. Updates totalCarbonSavedKg
      // — all done inside the Zustand action, reflected in carbonSummary immediately
      takeMarketplaceItem(itemId, activeBuyerId);

      setLastTakeToast({ weightKg: item.weightKg, id: itemId });
      setTakingIds((prev) => {
        const next = new Set(prev);
        next.delete(itemId);
        return next;
      });
      setSelectedItemIds((prev) => {
        const next = new Set(prev);
        next.delete(itemId);
        return next;
      });
    },
    [activeBuyerId, marketplaceItems, takeMarketplaceItem]
  );

  // ── Take all selected items (consolidation) ──────────────────────────────────
  const handleTakeSelected = useCallback(async () => {
    if (!activeBuyerId) return;
    for (const id of Array.from(selectedItemIds)) {
      const item = marketplaceItems.find((i) => i.id === id);
      if (item?.status === 'AVAILABLE') {
        await handleTake(id);
      }
    }
    setSelectedItemIds(new Set());
  }, [activeBuyerId, selectedItemIds, marketplaceItems, handleTake]);

  const availableCount = marketplaceItems.filter(
    (i) => i.status === 'AVAILABLE'
  ).length;
  const takenCount = marketplaceItems.filter((i) => i.status === 'TAKEN').length;

  return (
    <section aria-labelledby="marketplace-panel-heading" className="space-y-4">
      {/* Panel header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50">
            <ShoppingBag className="h-4 w-4 text-amber-600" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="marketplace-panel-heading"
              className="text-sm font-bold text-slate-900"
            >
              Marketplace Limbah Sirkular
            </h2>
            <p className="text-[10px] text-slate-500">
              {availableCount} tersedia · {takenCount} diambil
            </p>
          </div>
        </div>
        {mode !== 'buyer' && (
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              showAddForm
                ? 'border-[#0f766e] bg-emerald-50 text-[#0f766e]'
                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
            }`}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Posting Limbah</span>
          </button>
        )}
      </div>

      {/* Add listing form (toggled) */}
      {mode !== 'buyer' && showAddForm && (
        <AddListingForm
          sourceNodes={sourceNodes}
          onAdd={() => setShowAddForm(false)}
          addMarketplaceListing={addMarketplaceListing}
        />
      )}

      {/* Carbon take feedback toast */}
      {lastTakeToast && (
        <CarbonToast
          weightKg={lastTakeToast.weightKg}
          onDismiss={() => setLastTakeToast(null)}
        />
      )}

      {/* Live cumulative carbon impact strip */}
      {carbonSummary.wasteDivertedKg > 0 && (
        <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-[10px]">
          <Leaf className="h-3.5 w-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
          <span className="text-emerald-800">
            Total teralihkan:{' '}
            <strong>
              {carbonSummary.wasteDivertedKg.toLocaleString('id-ID')} kg
            </strong>{' '}
            →{' '}
            <strong className="text-emerald-700">
              {carbonSummary.wasteEmissionAvoidedKg.toLocaleString('id-ID')} kg
              CO₂e dihindari
            </strong>
          </span>
        </div>
      )}

      {/* ── Buyer identity / selector ─────────────────────────────────────────── */}
      {mode === 'buyer' && activeBuyer && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                Akun Pembeli Terverifikasi
              </p>
              <p className="text-xs font-bold text-slate-900 mt-0.5">
                {activeBuyer.name} · {activeBuyer.district}
              </p>
            </div>
            <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-amber-900 ring-1 ring-amber-200">
              Preferensi: {CATEGORY_LABELS[activeBuyer.dominantWaste]}
            </span>
          </div>
          <p className="mt-1 text-[10px] text-amber-900/80">
            Daftar diurutkan otomatis berdasarkan skor kecocokan AI ⭐ &amp; jarak terdekat 📍 ke lokasi Anda.
          </p>
        </div>
      )}

      {mode === 'command' && !lockedBuyerId && (
        <div>
          <label
            htmlFor="marketplace-buyer-select"
            className="mb-1 block text-xs font-semibold text-slate-700"
          >
            Profil Pembeli Aktif
            {!activeBuyer && availableCount > 0 && (
              <span className="ml-1.5 font-normal text-amber-600">
                (pilih untuk lihat rekomendasi &amp; Take Limbah)
              </span>
            )}
          </label>
          <select
            id="marketplace-buyer-select"
            value={activeBuyerId}
            onChange={(e) => {
              setActiveBuyerId(e.target.value);
              setSelectedItemIds(new Set());
            }}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0f766e] focus:outline-none focus:ring-2 focus:ring-[#0f766e]/30"
          >
            <option value="">-- Pilih pembeli industri / UMKM --</option>
            {industryBuyers.map((buyer) => (
              <option key={buyer.id} value={buyer.id}>
                {buyer.name} · {buyer.district}
              </option>
            ))}
          </select>

          {/* Buyer info pill */}
          {activeBuyer && (
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px]">
              <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-600">
                Preferensi:{' '}
                <strong className="text-slate-800">
                  {CATEGORY_LABELS[activeBuyer.dominantWaste]}
                </strong>
              </span>
              <span className="text-slate-400">
                Daftar diurutkan: skor kecocokan ⭐ + jarak terdekat 📍
              </span>
            </div>
          )}
        </div>
      )}

      {/* ── Consolidation bar ───────────────────────────────────────────────── */}
      {selectedItems.length > 1 && (
        <div className="rounded-xl border border-[#0f766e] bg-emerald-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-emerald-900">
              Konsolidasi {consolidation.count} item ·{' '}
              <strong>{consolidation.totalWeightKg} kg</strong>
              {activeBuyer && (
                <>
                  {' '}
                  · jarak total{' '}
                  <strong>{consolidation.totalDistanceKm} km</strong>
                </>
              )}
            </div>
            <div className="flex items-center gap-3 text-xs font-bold">
              <span className="text-emerald-700">
                Rp {consolidation.estimatedValueRp.toLocaleString('id-ID')}
              </span>
              <span className="flex items-center gap-0.5 text-emerald-600">
                <Leaf className="h-3 w-3" aria-hidden="true" />-
                {(consolidation.totalWeightKg * WASTE_AVOIDANCE_FACTOR).toFixed(
                  1
                )}{' '}
                kg CO₂e
              </span>
            </div>
          </div>
          {activeBuyer && (
            <button
              type="button"
              onClick={() => void handleTakeSelected()}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0f766e] py-2 text-xs font-semibold text-white transition-colors hover:bg-[#115e59]"
            >
              <Truck className="h-3.5 w-3.5" aria-hidden="true" />
              Take Semua Item Terpilih ({consolidation.count})
            </button>
          )}
        </div>
      )}

      {/* ── Filter tabs ─────────────────────────────────────────────────────── */}
      <div
        role="tablist"
        aria-label="Filter status limbah"
        className="flex gap-1 rounded-lg bg-slate-100 p-1"
      >
        {(['AVAILABLE', 'ALL', 'TAKEN'] as const).map((status) => {
          const labels = {
            AVAILABLE: 'Tersedia',
            ALL: 'Semua',
            TAKEN: 'Diambil',
          };
          const counts = {
            AVAILABLE: availableCount,
            ALL: marketplaceItems.length,
            TAKEN: takenCount,
          };
          return (
            <button
              key={status}
              type="button"
              role="tab"
              aria-selected={filterStatus === status}
              onClick={() => setFilterStatus(status)}
              className={`flex-1 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors ${
                filterStatus === status
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {labels[status]} ({counts[status]})
            </button>
          );
        })}
      </div>

      {/* ── Item list ────────────────────────────────────────────────────────── */}
      {displayedItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 py-10 text-center">
          <Package
            className="h-10 w-10 mb-2 opacity-30 text-slate-400"
            aria-hidden="true"
          />
          <p className="text-xs font-medium text-slate-600">
            {filterStatus === 'AVAILABLE'
              ? 'Belum ada limbah tersedia.'
              : 'Belum ada data limbah.'}
          </p>
          <p className="mt-1 text-[10px] text-slate-400">
            {mode === 'buyer'
              ? 'Menunggu pasokan limbah terpilah dari petugas lapangan.'
              : 'Scan tong dengan kamera AI atau klik "Posting Limbah".'}
          </p>
        </div>
      ) : (
        <ul
          className="space-y-2.5"
          role="list"
          aria-label="Daftar item marketplace"
        >
          {displayedItems.map((item) => (
            <li key={item.id}>
              <ItemCard
                item={item}
                isSelected={selectedItemIds.has(item.id)}
                onToggleSelect={() => toggleSelect(item.id)}
                onTake={() => void handleTake(item.id)}
                activeBuyer={activeBuyer}
                isTaking={takingIds.has(item.id)}
                allowSelect={mode !== 'field'}
              />
            </li>
          ))}
        </ul>
      )}

      {/* Guidance tip when no buyer selected (Command Center mode only) */}
      {mode === 'command' && !activeBuyer && availableCount > 0 && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[10px] text-amber-700">
          💡 Pilih profil pembeli di atas untuk melihat rekomendasi jarak &amp;
          skor kecocokan AI, lalu klik{' '}
          <strong>Take Limbah</strong> untuk memperbarui metrik karbon secara
          langsung.
        </p>
      )}
    </section>
  );
}

'use client';

import { useRef, useState, useCallback } from 'react';
import {
  Camera,
  Upload,
  X,
  CheckCircle,
  AlertTriangle,
  Loader2,
  ImageIcon,
} from 'lucide-react';
import { useEcoStore } from '@/store/useEcoStore';
import type { DetectionResult, WasteNode } from '@/types/ecoroute';

// ─── Constants ────────────────────────────────────────────────────────────────

const SAMPLE_IMAGES = [
  {
    fileName: 'sample-mixed-full.jpg',
    label: 'Sampah Tercampur Penuh',
    emoji: '🗑️',
    description: 'Memicu ANGKUT_TPA',
  },
  {
    fileName: 'sample-pet-clean.jpg',
    label: 'Botol PET Bersih',
    emoji: '♻️',
    description: 'Memicu LAYAK_MARKETPLACE',
  },
  {
    fileName: 'sample-cardboard.jpg',
    label: 'Tumpukan Kardus',
    emoji: '📦',
    description: 'Memicu LAYAK_MARKETPLACE',
  },
  {
    fileName: 'sample-organic.jpg',
    label: 'Sisa Organik',
    emoji: '🌿',
    description: 'Memicu LAYAK_MARKETPLACE',
  },
] as const;

const CATEGORY_LABELS: Record<string, string> = {
  ORGANIC: 'Organik Terpilah',
  PLASTIC_PET: 'Plastik PET Bersih',
  CARDBOARD: 'Kardus/Karton',
  MIXED_RESIDUAL: 'Sampah Tercampur',
};

const ACCEPTED_TYPES = 'image/jpeg,image/jpg,image/png,image/webp';
const MAX_FILE_MB = 10;

// ─── Props ────────────────────────────────────────────────────────────────────

interface CameraScanModalProps {
  isOpen: boolean;
  onClose: () => void;
}

// ─── Helper: status badge colour ─────────────────────────────────────────────

function StatusBadge({ decision }: { decision: DetectionResult['decision'] }) {
  const isMarketplace = decision === 'LAYAK_MARKETPLACE';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${
        isMarketplace
          ? 'bg-emerald-100 text-emerald-800'
          : 'bg-orange-100 text-orange-800'
      }`}
    >
      {isMarketplace ? (
        <CheckCircle className="h-3 w-3" />
      ) : (
        <AlertTriangle className="h-3 w-3" />
      )}
      {isMarketplace ? 'LAYAK MARKETPLACE' : 'ANGKUT TPA'}
    </span>
  );
}

// ─── Helper: fill indicator bar ───────────────────────────────────────────────

function FillBar({ value }: { value: number }) {
  const color =
    value >= 75 ? 'bg-red-500' : value >= 50 ? 'bg-amber-500' : 'bg-emerald-500';
  return (
    <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
      <div
        className={`h-full rounded-full transition-all duration-500 ${color}`}
        style={{ width: `${value}%` }}
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={100}
      />
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function CameraScanModal({ isOpen, onClose }: CameraScanModalProps) {
  const nodes = useEcoStore((s) => s.nodes);
  const applyCameraDetection = useEcoStore((s) => s.applyCameraDetection);

  const [selectedNodeId, setSelectedNodeId] = useState<string>('');
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [activeSampleName, setActiveSampleName] = useState<string | null>(null);
  const [isDetecting, setIsDetecting] = useState(false);
  const [result, setResult] = useState<DetectionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Only collection points (tong & TPS) can be scanned
  const targetNodes = nodes.filter(
    (n) => n.type === 'CENTRAL_BIN' || n.type === 'TPS'
  );
  const selectedNode = targetNodes.find((n) => n.id === selectedNodeId) ?? null;

  // ── Reset state ─────────────────────────────────────────────────────────────

  const resetScan = useCallback(() => {
    setPreviewSrc(null);
    setUploadedFile(null);
    setActiveSampleName(null);
    setResult(null);
    setError(null);
    setApplied(false);
  }, []);

  const handleClose = useCallback(() => {
    resetScan();
    setSelectedNodeId('');
    onClose();
  }, [onClose, resetScan]);

  // ── File upload ──────────────────────────────────────────────────────────────

  const handleFileChange = useCallback(
    (evt: React.ChangeEvent<HTMLInputElement>) => {
      const file = evt.target.files?.[0];
      if (!file) return;

      if (file.size > MAX_FILE_MB * 1024 * 1024) {
        setError(`Ukuran file melebihi ${MAX_FILE_MB} MB.`);
        return;
      }
      if (!file.type.startsWith('image/')) {
        setError('File harus berupa gambar (JPEG, PNG, atau WebP).');
        return;
      }

      const reader = new FileReader();
      reader.onload = (e) => {
        setPreviewSrc(e.target?.result as string);
        setUploadedFile(file);
        setActiveSampleName(null);
        setResult(null);
        setError(null);
        setApplied(false);
      };
      reader.readAsDataURL(file);

      // Reset input so the same file can be re-selected
      evt.target.value = '';
    },
    []
  );

  // ── Sample selection ─────────────────────────────────────────────────────────

  const handleSampleSelect = useCallback(
    (fileName: string) => {
      setPreviewSrc(`/samples/${fileName}`);
      setActiveSampleName(fileName);
      setUploadedFile(null);
      setResult(null);
      setError(null);
      setApplied(false);
    },
    []
  );

  // ── API call ─────────────────────────────────────────────────────────────────

  const handleDetect = useCallback(async () => {
    if (!selectedNodeId) {
      setError('Pilih tong target terlebih dahulu.');
      return;
    }
    if (!uploadedFile && !activeSampleName) {
      setError('Pilih foto atau foto sampel terlebih dahulu.');
      return;
    }

    setIsDetecting(true);
    setError(null);
    setResult(null);
    setApplied(false);

    try {
      const formData = new FormData();
      formData.set('nodeName', selectedNode?.name ?? '');
      formData.set('capacityKg', String(selectedNode?.capacityKg ?? 500));

      if (uploadedFile) {
        formData.set('image', uploadedFile);
      } else {
        formData.set('sampleName', activeSampleName!);
      }

      const response = await fetch('/api/detect-waste', {
        method: 'POST',
        body: formData,
      });

      const data = (await response.json()) as DetectionResult & { error?: string };

      if (!response.ok || data.error) {
        throw new Error(data.error ?? `HTTP ${response.status}`);
      }

      setResult(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal terhubung ke Gemini Vision API. Coba lagi.'
      );
    } finally {
      setIsDetecting(false);
    }
  }, [selectedNodeId, uploadedFile, activeSampleName, selectedNode]);

  // ── Apply to Zustand & Marketplace ──────────────────────────────────────────

  const handleApply = useCallback(() => {
    if (!result || !selectedNodeId) return;
    applyCameraDetection(selectedNodeId, result);
    setApplied(true);
  }, [result, selectedNodeId, applyCameraDetection]);

  if (!isOpen) return null;

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-scan-modal-title"
    >
      <div className="relative flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-black/10">
        {/* Header */}
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50">
            <Camera className="h-5 w-5 text-[#15803d]" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="camera-scan-modal-title" className="text-base font-bold text-slate-900">
              Scan Kamera Tong (AI)
            </h2>
            <p className="text-xs text-slate-500">
              Gemini Vision · <span className="font-medium">gemini-2.5-flash</span>
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Tutup modal scan kamera"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">

          {/* Step 1 — Node picker */}
          <section>
            <label
              htmlFor="scan-node-select"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              1. Pilih Tong Target
            </label>
            <select
              id="scan-node-select"
              value={selectedNodeId}
              onChange={(e) => {
                setSelectedNodeId(e.target.value);
                resetScan();
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-[#0f766e] focus:outline-none focus:ring-2 focus:ring-[#0f766e]/30"
            >
              <option value="">-- Pilih tong atau TPS --</option>
              {targetNodes.map((node) => (
                <option key={node.id} value={node.id}>
                  {node.name} · {node.district} ({node.fillPercentage}% penuh)
                </option>
              ))}
            </select>
          </section>

          {/* Step 2 — Image source */}
          <section>
            <p className="mb-2 text-xs font-semibold text-slate-700">
              2. Pilih Foto Sampah
            </p>

            {/* Upload button */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 py-3 text-sm font-medium text-slate-600 transition-colors hover:border-[#0f766e] hover:bg-emerald-50 hover:text-[#0f766e]"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              Upload Foto dari Perangkat
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_TYPES}
              className="hidden"
              aria-label="Upload foto sampah"
              onChange={handleFileChange}
            />

            {/* OR divider */}
            <div className="relative my-3 flex items-center">
              <div className="flex-1 border-t border-slate-200" />
              <span className="mx-3 text-xs font-medium text-slate-400">atau pakai foto sampel demo</span>
              <div className="flex-1 border-t border-slate-200" />
            </div>

            {/* 4 sample tiles */}
            <div className="grid grid-cols-2 gap-2">
              {SAMPLE_IMAGES.map((sample) => {
                const isActive = activeSampleName === sample.fileName;
                return (
                  <button
                    key={sample.fileName}
                    type="button"
                    onClick={() => handleSampleSelect(sample.fileName)}
                    className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                      isActive
                        ? 'border-[#0f766e] bg-emerald-50 ring-2 ring-[#0f766e]/30'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                    }`}
                    aria-pressed={isActive}
                  >
                    <span className="text-xl" aria-hidden="true">{sample.emoji}</span>
                    <span className="mt-1 text-xs font-semibold text-slate-800 leading-tight">
                      {sample.label}
                    </span>
                    <span className="mt-0.5 text-[10px] text-slate-500">{sample.description}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Preview */}
          {previewSrc && (
            <section>
              <p className="mb-1.5 text-xs font-semibold text-slate-700">3. Preview Foto</p>
              <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewSrc}
                  alt="Preview foto yang akan dianalisis"
                  className="h-40 w-full object-cover"
                />
                <button
                  type="button"
                  onClick={resetScan}
                  aria-label="Hapus foto yang dipilih"
                  className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </section>
          )}

          {/* Error */}
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-700"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Detection result card */}
          {result && (
            <section
              aria-label="Hasil deteksi AI"
              className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">Hasil Deteksi AI</span>
                <StatusBadge decision={result.decision} />
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-white p-2.5 border border-slate-200">
                  <p className="text-slate-500 font-medium">Kategori Sampah</p>
                  <p className="mt-0.5 font-bold text-slate-900">
                    {CATEGORY_LABELS[result.wasteCategory] ?? result.wasteCategory}
                  </p>
                </div>
                <div className="rounded-lg bg-white p-2.5 border border-slate-200">
                  <p className="text-slate-500 font-medium">Estimasi Berat</p>
                  <p className="mt-0.5 font-bold text-slate-900">
                    {result.estimatedWeightKg.toLocaleString('id-ID')} kg
                  </p>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs font-medium text-slate-600 mb-1">
                  <span>Tingkat Kepenuhan</span>
                  <span className="font-bold text-slate-900">{result.fillPercentage}%</span>
                </div>
                <FillBar value={result.fillPercentage} />
              </div>

              <div className="rounded-lg bg-white p-2.5 border border-slate-200 text-xs">
                <p className="text-slate-500 font-medium mb-0.5">
                  Catatan AI{' '}
                  <span className="text-slate-400">
                    (keyakinan {Math.round(result.confidenceScore * 100)}%)
                  </span>
                </p>
                <p className="text-slate-700 leading-relaxed">{result.aiNote}</p>
              </div>

              {/* Apply button */}
              {!applied ? (
                <button
                  type="button"
                  onClick={handleApply}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#15803d] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#166534] active:bg-[#14532d]"
                >
                  <CheckCircle className="h-4 w-4" aria-hidden="true" />
                  {result.decision === 'LAYAK_MARKETPLACE'
                    ? 'Terapkan & Daftarkan ke Marketplace'
                    : 'Terapkan ke Status Tong'}
                </button>
              ) : (
                <div className="flex items-center justify-center gap-2 rounded-lg bg-emerald-50 py-2.5 text-sm font-semibold text-emerald-700 ring-1 ring-emerald-200">
                  <CheckCircle className="h-4 w-4" aria-hidden="true" />
                  {result.decision === 'LAYAK_MARKETPLACE'
                    ? 'Berhasil didaftarkan ke Marketplace!'
                    : 'Status tong berhasil diperbarui!'}
                </div>
              )}
            </section>
          )}

          {/* Empty state — no preview yet */}
          {!previewSrc && !error && (
            <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 py-8 text-center text-slate-400">
              <ImageIcon className="h-10 w-10 mb-2 opacity-40" aria-hidden="true" />
              <p className="text-xs font-medium">Upload foto atau pilih sampel di atas</p>
            </div>
          )}
        </div>

        {/* Footer — Detect button */}
        <div className="border-t border-slate-100 px-5 py-4">
          <button
            type="button"
            disabled={isDetecting || !selectedNodeId || (!uploadedFile && !activeSampleName)}
            onClick={() => void handleDetect()}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#0f766e] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#115e59] active:bg-[#134e4a] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isDetecting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Menganalisis foto dengan Gemini Vision...
              </>
            ) : (
              <>
                <Camera className="h-4 w-4" aria-hidden="true" />
                Deteksi Sampah dengan AI
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

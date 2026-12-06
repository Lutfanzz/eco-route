'use client';

import { useRef, useState, useCallback, useEffect } from 'react';
import {
  Camera,
  Upload,
  X,
  CheckCircle,
  AlertTriangle,
  Loader2,
  ImageIcon,
  Video,
  SwitchCamera,
  Aperture,
  Trash2,
  Sparkles,
  RotateCcw,
} from 'lucide-react';
import { useEcoStore } from '@/store/useEcoStore';
import type { DetectionJob, DetectionResult } from '@/types/ecoroute';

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

// ─── Draft item before enqueueing ─────────────────────────────────────────────

interface DraftPhoto {
  id: string;
  label: string;
  previewSrc: string;
  file?: File | null;
  sampleName?: string | null;
}

// ─── Props ────────────────────────────────────────────────────────────────────

interface CameraScanModalProps {
  isOpen: boolean;
  onClose: () => void;
  allowedDistricts?: string[];
}

// ─── Helper: status badge colour ─────────────────────────────────────────────

function StatusBadge({ decision }: { decision: DetectionResult['decision'] }) {
  const isMarketplace = decision === 'LAYAK_MARKETPLACE';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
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

function PlacementBadge({ status }: { status: DetectionResult['placementStatus'] }) {
  const isCorrect = status === 'SESUAI_TEMPAT';
  const isUnknown = status === 'TIDAK_YAKIN';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
        isCorrect
          ? 'bg-blue-100 text-blue-800'
          : isUnknown
            ? 'bg-slate-100 text-slate-700'
            : 'bg-red-100 text-red-800'
      }`}
    >
      {isCorrect ? <CheckCircle className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
      {isCorrect ? 'TEMPAT SESUAI' : isUnknown ? 'PERLU CEK LOKASI' : 'SALAH TEMPAT'}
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

// ─── Helper: Job Card ─────────────────────────────────────────────────────────

function DetectionJobCard({
  job,
  onApply,
  onRetry,
  onRemove,
}: {
  job: DetectionJob;
  onApply: (jobId: string) => void;
  onRetry: (jobId: string) => void;
  onRemove: (jobId: string) => void;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
      <div className="flex items-start gap-2.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={job.previewSrc}
          alt={job.imageLabel}
          className="h-12 w-12 shrink-0 rounded-lg border border-slate-200 object-cover bg-white"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-xs font-bold text-slate-900">
              {job.nodeName}
            </p>
            {job.status !== 'PROCESSING' && (
              <button
                type="button"
                onClick={() => onRemove(job.id)}
                aria-label={`Hapus hasil ${job.imageLabel}`}
                className="shrink-0 text-slate-400 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <p className="truncate text-[11px] text-slate-500">{job.imageLabel}</p>

          {job.status === 'PROCESSING' && (
            <div className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#0f766e]">
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              Memproses di background...
            </div>
          )}

          {job.status === 'ERROR' && (
            <div className="mt-1 space-y-1.5">
              <p className="text-[11px] font-medium text-red-600">
                {job.error ?? 'Gagal mendeteksi gambar.'}
              </p>
              <button
                type="button"
                onClick={() => onRetry(job.id)}
                className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Coba Lagi
              </button>
            </div>
          )}
        </div>
      </div>

      {job.status === 'DONE' && job.result && (
        <div className="space-y-2 border-t border-slate-200/80 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800">
              {CATEGORY_LABELS[job.result.wasteCategory] ?? job.result.wasteCategory} ·{' '}
              {job.result.estimatedWeightKg.toLocaleString('id-ID')} kg
            </span>
            <div className="flex flex-wrap justify-end gap-1">
              <StatusBadge decision={job.result.decision} />
              <PlacementBadge status={job.result.placementStatus} />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-[11px] text-slate-600">
              <span>Kepenuhan ({Math.round(job.result.confidenceScore * 100)}% yakin)</span>
              <span className="font-bold text-slate-900">{job.result.fillPercentage}%</span>
            </div>
            <FillBar value={job.result.fillPercentage} />
          </div>

          <div className="flex items-center justify-between rounded-lg border border-orange-100 bg-orange-50 px-2.5 py-2 text-[11px]">
            <span className="font-medium text-orange-900">Kontaminasi terdeteksi</span>
            <span className="font-bold text-orange-800">{job.result.contaminationPercentage}%</span>
          </div>

          <p className="rounded-lg border border-slate-200 bg-white p-2 text-[11px] text-slate-700 leading-relaxed">
            {job.result.aiNote}
          </p>

          {job.result.placementStatus !== 'SESUAI_TEMPAT' && (
            <div
              role="alert"
              className={`flex items-start gap-1.5 rounded-lg border p-2 text-[11px] leading-relaxed ${
                job.result.placementStatus === 'SALAH_TEMPAT'
                  ? 'border-red-200 bg-red-50 text-red-800'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{job.result.placementMessage}</span>
            </div>
          )}

          {!job.applied ? (
            <button
              type="button"
              onClick={() => onApply(job.id)}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#15803d] py-2 text-xs font-semibold text-white transition-colors hover:bg-[#166534]"
            >
              <CheckCircle className="h-3.5 w-3.5" aria-hidden="true" />
              {job.result.decision === 'LAYAK_MARKETPLACE'
                && job.result.placementStatus === 'SESUAI_TEMPAT'
                ? 'Terapkan & Daftarkan ke Marketplace'
                : job.result.placementStatus === 'SALAH_TEMPAT'
                  ? 'Tandai sebagai Salah Tempat'
                  : 'Terapkan ke Status Tong'}
            </button>
          ) : (
            <div className="flex items-center justify-center gap-1.5 rounded-lg bg-emerald-50 py-1.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
              <CheckCircle className="h-3.5 w-3.5" aria-hidden="true" />
              {job.result.decision === 'LAYAK_MARKETPLACE'
                && job.result.placementStatus === 'SESUAI_TEMPAT'
                ? 'Sudah diterapkan ke Marketplace'
                : 'Status tong sudah diperbarui'}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function CameraScanModal({
  isOpen,
  onClose,
  allowedDistricts,
}: CameraScanModalProps) {
  const nodes = useEcoStore((s) => s.nodes);
  const detectionJobs = useEcoStore((s) => s.detectionJobs);
  const startDetectionJob = useEcoStore((s) => s.startDetectionJob);
  const retryDetectionJob = useEcoStore((s) => s.retryDetectionJob);
  const applyDetectionJob = useEcoStore((s) => s.applyDetectionJob);
  const removeDetectionJob = useEcoStore((s) => s.removeDetectionJob);
  const clearCompletedDetectionJobs = useEcoStore((s) => s.clearCompletedDetectionJobs);

  const [selectedNodeId, setSelectedNodeId] = useState<string>('');
  const [drafts, setDrafts] = useState<DraftPhoto[]>([]);
  const [autoApply, setAutoApply] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Live WebRTC camera state
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isStartingCamera, setIsStartingCamera] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const nativeCaptureInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Only collection points (tong & TPS) can be scanned (scoped by officer's corridor if provided)
  const allCollectionNodes = nodes.filter(
    (n) => n.type === 'CENTRAL_BIN' || n.type === 'TPS'
  );
  const targetNodes =
    allowedDistricts && allowedDistricts.length > 0
      ? allCollectionNodes.filter((n) => allowedDistricts.includes(n.district))
      : allCollectionNodes;
  const selectedNode = targetNodes.find((n) => n.id === selectedNodeId) ?? null;

  // ── Camera stream lifecycle ─────────────────────────────────────────────────

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
    setIsStartingCamera(false);
  }, []);

  const startCameraStream = useCallback(
    async (mode: 'environment' | 'user' = facingMode) => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        nativeCaptureInputRef.current?.click();
        return;
      }

      stopCameraStream();
      setIsStartingCamera(true);
      setError(null);

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        streamRef.current = stream;
        setIsCameraActive(true);
      } catch {
        setError(
          'Tidak dapat mengakses kamera langsung. Pastikan izin kamera diaktifkan atau gunakan tombol Kamera Perangkat / Upload Foto.'
        );
        stopCameraStream();
      } finally {
        setIsStartingCamera(false);
      }
    },
    [facingMode, stopCameraStream]
  );

  useEffect(() => {
    if (isCameraActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [isCameraActive]);

  useEffect(() => {
    if (!isOpen) {
      stopCameraStream();
    }
    return () => {
      stopCameraStream();
    };
  }, [isOpen, stopCameraStream]);

  const handleClose = useCallback(() => {
    stopCameraStream();
    onClose();
  }, [onClose, stopCameraStream]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleClose]);

  // ── Add captured frame from live camera to drafts ───────────────────────────

  const handleCapturePhoto = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setError('Kamera belum siap. Tunggu sebentar lalu coba ambil foto lagi.');
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setError('Gagal mengambil gambar dari kamera.');
      return;
    }

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError('Gagal mengonversi foto kamera.');
          return;
        }
        const fileName = `camera-scan-${Date.now()}.jpg`;
        const capturedFile = new File([blob], fileName, {
          type: 'image/jpeg',
        });

        setDrafts((prev) => [
          ...prev,
          {
            id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            label: `Foto Kamera (${new Date().toLocaleTimeString('id-ID')})`,
            previewSrc: dataUrl,
            file: capturedFile,
          },
        ]);
        stopCameraStream();
        setError(null);
      },
      'image/jpeg',
      0.9
    );
  }, [stopCameraStream]);

  const handleSwitchCamera = useCallback(() => {
    const nextMode = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextMode);
    void startCameraStream(nextMode);
  }, [facingMode, startCameraStream]);

  // ── Multi-file upload ───────────────────────────────────────────────────────

  const handleFileChange = useCallback(
    (evt: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(evt.target.files ?? []);
      if (files.length === 0) return;

      stopCameraStream();
      setError(null);

      for (const file of files) {
        if (file.size > MAX_FILE_MB * 1024 * 1024) {
          setError(`File "${file.name}" melebihi batas ${MAX_FILE_MB} MB.`);
          continue;
        }
        if (!file.type.startsWith('image/')) {
          setError(`File "${file.name}" harus berupa gambar (JPEG, PNG, atau WebP).`);
          continue;
        }

        const reader = new FileReader();
        reader.onload = (e) => {
          const dataUrl = e.target?.result as string;
          setDrafts((prev) => [
            ...prev,
            {
              id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              label: file.name,
              previewSrc: dataUrl,
              file,
            },
          ]);
        };
        reader.readAsDataURL(file);
      }

      evt.target.value = '';
    },
    [stopCameraStream]
  );

  // ── Sample selection (toggle or add multiple) ───────────────────────────────

  const handleSampleToggle = useCallback(
    (sample: (typeof SAMPLE_IMAGES)[number]) => {
      stopCameraStream();
      setError(null);
      setDrafts((prev) => {
        const exists = prev.some((d) => d.sampleName === sample.fileName);
        if (exists) {
          return prev.filter((d) => d.sampleName !== sample.fileName);
        }
        return [
          ...prev,
          {
            id: `draft-sample-${sample.fileName}-${Date.now()}`,
            label: sample.label,
            previewSrc: `/samples/${sample.fileName}`,
            sampleName: sample.fileName,
          },
        ];
      });
    },
    [stopCameraStream]
  );

  const removeDraft = useCallback((draftId: string) => {
    setDrafts((prev) => prev.filter((d) => d.id !== draftId));
  }, []);

  // ── Enqueue drafts to background store ──────────────────────────────────────

  const handleEnqueueJobs = useCallback(() => {
    if (!selectedNode) {
      setError('Pilih tong target terlebih dahulu.');
      return;
    }
    if (drafts.length === 0) {
      setError('Tambahkan minimal 1 foto (kamera, upload, atau sampel) terlebih dahulu.');
      return;
    }

    setError(null);
    for (const draft of drafts) {
      startDetectionJob({
        nodeId: selectedNode.id,
        nodeName: selectedNode.name,
        capacityKg: selectedNode.capacityKg,
        imageLabel: draft.label,
        previewSrc: draft.previewSrc,
        file: draft.file,
        sampleName: draft.sampleName,
        autoApply,
        expectedWasteCategory: selectedNode.dominantWaste,
      });
    }

    // Clear composer immediately so user can add more images or close modal
    setDrafts([]);
  }, [selectedNode, drafts, autoApply, startDetectionJob]);

  if (!isOpen) return null;

  const processingCount = detectionJobs.filter((j) => j.status === 'PROCESSING').length;
  const finishedCount = detectionJobs.filter((j) => j.status !== 'PROCESSING').length;

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-scan-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="relative flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-black/10">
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
              Gemini Vision · <span className="font-medium">gemini-3.8-flash</span> · Antrean Background
            </p>
          </div>
          {processingCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-[#0f766e]">
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              {processingCount} diproses
            </span>
          )}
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
                setError(null);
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
              2. Tambah Foto (Bisa Banyak Gambar Sekaligus)
            </p>

            {/* Primary actions: Direct Camera + Multi Upload */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isStartingCamera}
                onClick={() =>
                  isCameraActive ? stopCameraStream() : void startCameraStream()
                }
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-semibold transition-colors ${
                  isCameraActive
                    ? 'border-[#c2410c] bg-[#fff7ed] text-[#c2410c]'
                    : 'border-[#0f766e] bg-[#f0fdfa] text-[#0f766e] hover:bg-emerald-100'
                }`}
              >
                {isStartingCamera ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Video className="h-4 w-4" aria-hidden="true" />
                )}
                {isCameraActive ? 'Tutup Kamera' : 'Kamera Langsung'}
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-600 transition-colors hover:border-[#0f766e] hover:bg-emerald-50 hover:text-[#0f766e]"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                Upload Foto (Multi)
              </button>
            </div>

            <button
              type="button"
              onClick={() => nativeCaptureInputRef.current?.click()}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              Buka Aplikasi Kamera Perangkat (HP)
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_TYPES}
              multiple
              className="hidden"
              aria-label="Upload satu atau beberapa foto sampah"
              onChange={handleFileChange}
            />
            <input
              ref={nativeCaptureInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              aria-label="Ambil foto langsung dari kamera perangkat"
              onChange={handleFileChange}
            />

            {/* OR divider */}
            <div className="relative my-3 flex items-center">
              <div className="flex-1 border-t border-slate-200" />
              <span className="mx-3 text-xs font-medium text-slate-400">
                atau pilih foto sampel demo
              </span>
              <div className="flex-1 border-t border-slate-200" />
            </div>

            {/* 4 sample tiles (multi-select) */}
            <div className="grid grid-cols-2 gap-2">
              {SAMPLE_IMAGES.map((sample) => {
                const isSelected = drafts.some((d) => d.sampleName === sample.fileName);
                return (
                  <button
                    key={sample.fileName}
                    type="button"
                    onClick={() => handleSampleToggle(sample)}
                    className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                      isSelected
                        ? 'border-[#0f766e] bg-emerald-50 ring-2 ring-[#0f766e]/30'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                    }`}
                    aria-pressed={isSelected}
                  >
                    <span className="text-xl" aria-hidden="true">
                      {sample.emoji}
                    </span>
                    <span className="mt-1 text-xs font-semibold text-slate-800 leading-tight">
                      {sample.label}
                    </span>
                    <span className="mt-0.5 text-[10px] text-slate-500">
                      {sample.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Live Camera Viewfinder */}
          {isCameraActive && (
            <section aria-label="Kamera langsung">
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-xs font-semibold text-slate-700">
                  Arahkan Kamera ke Isi Tong
                </p>
                <button
                  type="button"
                  onClick={handleSwitchCamera}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                >
                  <SwitchCamera className="h-3 w-3" aria-hidden="true" />
                  Balik Kamera
                </button>
              </div>
              <div className="relative overflow-hidden rounded-xl border border-[#0f766e] bg-slate-900">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-56 w-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-2 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-3">
                  <button
                    type="button"
                    onClick={handleCapturePhoto}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-white px-5 py-2 text-xs font-bold text-slate-900 shadow-lg transition-transform hover:scale-105 active:scale-95"
                  >
                    <Aperture className="h-4 w-4 text-[#0f766e]" aria-hidden="true" />
                    Ambil Foto
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Staged Draft Photos */}
          {drafts.length > 0 && (
            <section aria-label="Foto siap dikirim ke AI" className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-700">
                  3. Foto Siap Diproses ({drafts.length})
                </p>
                <button
                  type="button"
                  onClick={() => setDrafts([])}
                  className="text-[11px] font-medium text-slate-500 hover:text-red-600"
                >
                  Kosongkan pilihan
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {drafts.map((draft) => (
                  <div
                    key={draft.id}
                    className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={draft.previewSrc}
                      alt={draft.label}
                      className="h-24 w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removeDraft(draft.id)}
                      aria-label={`Hapus ${draft.label}`}
                      className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/65 text-white hover:bg-black/85"
                    >
                      <X className="h-3 w-3" />
                    </button>
                    <p className="truncate px-2 py-1 text-[10px] font-medium text-slate-700">
                      {draft.label}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Auto-apply option */}
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={autoApply}
              onChange={(e) => setAutoApply(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 accent-[#0f766e]"
            />
            <span>Otomatis terapkan hasil ke peta tong &amp; marketplace setelah selesai</span>
          </label>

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

          {/* Background Queue & Detection Results */}
          {detectionJobs.length > 0 && (
            <section aria-label="Antrean dan hasil deteksi AI" className="space-y-2.5 pt-2 border-t border-slate-200">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                  Antrean &amp; Hasil AI ({detectionJobs.length})
                </h3>
                {finishedCount > 0 && (
                  <button
                    type="button"
                    onClick={clearCompletedDetectionJobs}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    Bersihkan selesai
                  </button>
                )}
              </div>
              <div className="space-y-2.5">
                {detectionJobs.map((job) => (
                  <DetectionJobCard
                    key={job.id}
                    job={job}
                    onApply={applyDetectionJob}
                    onRetry={retryDetectionJob}
                    onRemove={removeDetectionJob}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Empty state */}
          {drafts.length === 0 && !isCameraActive && detectionJobs.length === 0 && !error && (
            <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 py-6 text-center text-slate-400">
              <ImageIcon className="h-9 w-9 mb-2 opacity-40" aria-hidden="true" />
              <p className="text-xs font-medium">
                Ambil foto kamera, upload banyak gambar, atau pilih sampel di atas
              </p>
            </div>
          )}
        </div>

        {/* Footer — Enqueue & Continue in background */}
        <div className="flex flex-col gap-2 border-t border-slate-100 px-5 py-3.5 sm:flex-row">
          <button
            type="button"
            disabled={!selectedNodeId || drafts.length === 0}
            onClick={handleEnqueueJobs}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#0f766e] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#115e59] active:bg-[#134e4a] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            {drafts.length > 1
              ? `Proses ${drafts.length} Foto di Background`
              : 'Proses Deteksi di Background'}
          </button>

          <button
            type="button"
            onClick={handleClose}
            className="flex min-h-[44px] items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
          >
            {processingCount > 0 ? 'Tutup & Pakai Fitur Lain' : 'Tutup'}
          </button>
        </div>
      </div>
    </div>
  );
}

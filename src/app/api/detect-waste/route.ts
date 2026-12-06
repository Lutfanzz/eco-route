import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { GoogleGenAI, Type, type Schema } from '@google/genai';
import { NextResponse } from 'next/server';
import type { DetectionResult, WasteCategory } from '@/types/ecoroute';

export const runtime = 'nodejs';

const DEFAULT_MODEL_CANDIDATES = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.1-flash-lite',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
];
const GEMINI_MODELS = process.env.GEMINI_MODEL?.trim()
  ? [process.env.GEMINI_MODEL.trim(), ...DEFAULT_MODEL_CANDIDATES.filter((m) => m !== process.env.GEMINI_MODEL?.trim())]
  : DEFAULT_MODEL_CANDIDATES;
const PER_MODEL_TIMEOUT_MS = 12000;
const RETRY_DELAY_MS = 1200;

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const DEFAULT_BIN_CAPACITY_KG = 500;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const SAMPLES_DIR = path.resolve(process.cwd(), 'public', 'samples');

const VALID_CATEGORIES: readonly WasteCategory[] = [
  'ORGANIC',
  'PLASTIC_PET',
  'CARDBOARD',
  'MIXED_RESIDUAL',
];

const MIME_BY_EXTENSION: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const DETECTION_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  description: 'Structured waste bin inspection result for EcoRoute SBY smart triage.',
  properties: {
    wasteCategory: {
      type: Type.STRING,
      format: 'enum',
      enum: [...VALID_CATEGORIES],
      description:
        'Dominant waste category: ORGANIC (food/plant scraps), PLASTIC_PET (clean PET bottles), CARDBOARD (dry cardboard/paperboard), or MIXED_RESIDUAL (mixed/contaminated trash).',
    },
    fillPercentage: {
      type: Type.INTEGER,
      minimum: 0,
      maximum: 100,
      description: 'Estimated bin or collection batch fullness percentage from 0 to 100.',
    },
    contaminationPercentage: {
      type: Type.NUMBER,
      minimum: 0,
      maximum: 100,
      description: 'Estimated percentage of material contamination or unwanted mixed waste from 0 to 100.',
    },
    estimatedWeightKg: {
      type: Type.NUMBER,
      minimum: 0,
      description: 'Estimated waste weight in kilograms proportional to bin capacity and fullness.',
    },
    decision: {
      type: Type.STRING,
      format: 'enum',
      enum: ['ANGKUT_TPA', 'LAYAK_MARKETPLACE'],
      description:
        'Smart triage decision: LAYAK_MARKETPLACE if sorted ORGANIC/PLASTIC_PET/CARDBOARD with fillPercentage >= 50; otherwise ANGKUT_TPA.',
    },
    confidenceScore: {
      type: Type.NUMBER,
      minimum: 0,
      maximum: 1,
      description: 'Model confidence score between 0 and 1 (e.g. 0.92).',
    },
    aiNote: {
      type: Type.STRING,
      description:
        'Concise Indonesian operational note (1-2 sentences) describing detected material condition and recommended action.',
    },
    placementStatus: {
      type: Type.STRING,
      format: 'enum',
      enum: ['SESUAI_TEMPAT', 'SALAH_TEMPAT', 'TIDAK_YAKIN'],
      description: 'Apakah kategori sampah sesuai dengan kategori utama titik tong yang dipilih.',
    },
    placementMessage: {
      type: Type.STRING,
      description: 'Pemberitahuan singkat dalam Bahasa Indonesia jika sampah salah tempat atau perlu dicek.',
    },
  },
  required: [
    'wasteCategory',
    'fillPercentage',
    'contaminationPercentage',
    'estimatedWeightKg',
    'decision',
    'confidenceScore',
    'aiNote',
    'placementStatus',
    'placementMessage',
  ],
  propertyOrdering: [
    'wasteCategory',
    'fillPercentage',
    'contaminationPercentage',
    'estimatedWeightKg',
    'decision',
    'confidenceScore',
    'aiNote',
    'placementStatus',
    'placementMessage',
  ],
};

interface ParsedImagePayload {
  base64Data: string;
  mimeType: string;
  nodeName?: string;
  capacityKg: number;
  expectedWasteCategory?: WasteCategory;
}

class BadRequestError extends Error {}

function parsePositiveCapacity(raw: unknown): number {
  const numeric = typeof raw === 'number' ? raw : Number(raw);
  if (Number.isFinite(numeric) && numeric > 0 && numeric <= 10000) {
    return numeric;
  }
  return DEFAULT_BIN_CAPACITY_KG;
}

function parseExpectedCategory(raw: unknown): WasteCategory | undefined {
  return VALID_CATEGORIES.includes(raw as WasteCategory) ? (raw as WasteCategory) : undefined;
}

function parseDataUrlOrBase64(
  rawBase64: string,
  fallbackMimeType?: string
): { base64Data: string; mimeType: string } {
  const trimmed = rawBase64.trim();
  const dataUrlMatch = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/.exec(trimmed);
  if (dataUrlMatch) {
    return {
      mimeType: dataUrlMatch[1].toLowerCase(),
      base64Data: dataUrlMatch[2].replace(/\s+/g, ''),
    };
  }

  const mimeType =
    typeof fallbackMimeType === 'string' && fallbackMimeType.startsWith('image/')
      ? fallbackMimeType.toLowerCase()
      : 'image/jpeg';

  return {
    mimeType,
    base64Data: trimmed.replace(/\s+/g, ''),
  };
}

async function loadSampleImage(sampleInput: string): Promise<{ base64Data: string; mimeType: string }> {
  const sanitizedName = path.basename(sampleInput.trim());
  const extension = path.extname(sanitizedName).toLowerCase();
  const mimeType = MIME_BY_EXTENSION[extension];

  if (!sanitizedName || !mimeType) {
    throw new BadRequestError('Nama file sampel tidak valid. Gunakan file .jpg, .png, atau .webp.');
  }

  const resolvedPath = path.resolve(SAMPLES_DIR, sanitizedName);
  if (!resolvedPath.startsWith(`${SAMPLES_DIR}${path.sep}`)) {
    throw new BadRequestError('Lokasi file sampel tidak diizinkan.');
  }

  let buffer: Buffer;
  try {
    buffer = await readFile(resolvedPath);
  } catch {
    throw new BadRequestError(`Foto sampel "${sanitizedName}" tidak ditemukan di public/samples.`);
  }

  return {
    base64Data: buffer.toString('base64'),
    mimeType,
  };
}

async function extractImagePayload(request: Request): Promise<ParsedImagePayload> {
  const contentType = request.headers.get('content-type') ?? '';

  if (contentType.includes('multipart/form-data')) {
    const formData = await request.formData();
    const fileField = formData.get('image') ?? formData.get('file');
    const sampleField = formData.get('sampleName') ?? formData.get('samplePath');
    const nodeNameField = formData.get('nodeName');
    const capacityField = formData.get('capacityKg');
    const expectedWasteCategory = parseExpectedCategory(formData.get('expectedWasteCategory'));

    const nodeName = typeof nodeNameField === 'string' && nodeNameField.trim() ? nodeNameField.trim() : undefined;
    const capacityKg = parsePositiveCapacity(capacityField);

    if (fileField instanceof File && fileField.size > 0) {
      if (fileField.size > MAX_IMAGE_BYTES) {
        throw new BadRequestError('Ukuran gambar melebihi batas maksimum 10 MB.');
      }
      if (fileField.type && !fileField.type.startsWith('image/')) {
        throw new BadRequestError('File harus berupa gambar (JPEG, PNG, atau WebP).');
      }

      const arrayBuffer = await fileField.arrayBuffer();
      return {
        base64Data: Buffer.from(arrayBuffer).toString('base64'),
        mimeType: fileField.type || 'image/jpeg',
        nodeName,
        capacityKg,
        expectedWasteCategory,
      };
    }

    if (typeof sampleField === 'string' && sampleField.trim()) {
      const sample = await loadSampleImage(sampleField);
      return { ...sample, nodeName, capacityKg, expectedWasteCategory };
    }

    throw new BadRequestError('Sertakan file gambar (`image`) atau nama foto sampel (`sampleName`).');
  }

  if (contentType.includes('application/json')) {
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      throw new BadRequestError('Body JSON tidak valid.');
    }

    const nodeName = typeof body.nodeName === 'string' && body.nodeName.trim() ? body.nodeName.trim() : undefined;
    const capacityKg = parsePositiveCapacity(body.capacityKg);
    const expectedWasteCategory = parseExpectedCategory(body.expectedWasteCategory);

    if (typeof body.imageBase64 === 'string' && body.imageBase64.trim()) {
      const parsed = parseDataUrlOrBase64(
        body.imageBase64,
        typeof body.mimeType === 'string' ? body.mimeType : undefined
      );
      if (Buffer.byteLength(parsed.base64Data, 'base64') > MAX_IMAGE_BYTES) {
        throw new BadRequestError('Ukuran gambar melebihi batas maksimum 10 MB.');
      }
      return { ...parsed, nodeName, capacityKg, expectedWasteCategory };
    }

    const sampleInput =
      typeof body.sampleName === 'string'
        ? body.sampleName
        : typeof body.samplePath === 'string'
          ? body.samplePath
          : '';

    if (sampleInput.trim()) {
      const sample = await loadSampleImage(sampleInput);
      return { ...sample, nodeName, capacityKg, expectedWasteCategory };
    }

    throw new BadRequestError('Sertakan `imageBase64` atau `sampleName` pada payload JSON.');
  }

  throw new BadRequestError('Gunakan Content-Type multipart/form-data atau application/json.');
}

function buildVisionPrompt(
  capacityKg: number,
  nodeName?: string,
  expectedWasteCategory?: WasteCategory,
): string {
  const locationContext = nodeName
    ? `Titik pengumpulan target: "${nodeName}" (kapasitas tong ${capacityKg} kg).`
    : `Kapasitas tong standar: ${capacityKg} kg.`;

  return [
    'Anda adalah AI inspector sistem pengelolaan sampah sirkular EcoRoute SBY di Surabaya.',
    locationContext,
    'Analisis foto isi tong atau kumpulan sampah berikut dengan kriteria ketat:',
    '1. Klasifikasikan `wasteCategory` ke salah satu nilai persis:',
    '   - `PLASTIC_PET`: botol/kemasan plastik PET bersih dan terpilah.',
    '   - `CARDBOARD`: tumpukan kardus/karton kering dan terpilah.',
    '   - `ORGANIC`: sisa sayur, buah, daun, atau bahan kompos organik terpilah.',
    '   - `MIXED_RESIDUAL`: sampah tercampur/residu kotor yang tidak terpilah.',
    '2. Perkirakan `fillPercentage` (bilangan bulat 0-100) berdasarkan seberapa penuh wadah/tumpukan sampah pada foto.',
    '3. Perkirakan `contaminationPercentage` (0-100) dari material yang salah campur/kotor. Sampah tercampur biasanya >50%, material terpilah bersih biasanya <10%.',
    '4. Perkirakan `estimatedWeightKg` secara proporsional terhadap kapasitas tong (`fillPercentage / 100 * capacityKg`) serta jenis materialnya.',
    '5. Tentukan `decision` sesuai aturan Smart Triage:',
    '   - `LAYAK_MARKETPLACE`: jika sampah terpilah (`PLASTIC_PET`, `CARDBOARD`, atau `ORGANIC`) dengan `fillPercentage >= 50`.',
    '   - `ANGKUT_TPA`: jika `MIXED_RESIDUAL` atau `fillPercentage < 50`.',
    expectedWasteCategory
      ? `6. Kategori utama titik ini adalah \`${expectedWasteCategory}\`. Bandingkan hasil deteksi dengan kategori tersebut: sama = \`SESUAI_TEMPAT\`, berbeda = \`SALAH_TEMPAT\`. Jika foto tidak cukup jelas, gunakan \`TIDAK_YAKIN\`. Isi \`placementMessage\` dengan peringatan operasional yang jelas.`
      : '6. Jika kategori utama titik tidak tersedia, gunakan `TIDAK_YAKIN` untuk `placementStatus` dan jelaskan bahwa lokasi perlu diverifikasi.',
    '7. Isi `confidenceScore` antara 0.0 sampai 1.0 dan `aiNote` dalam Bahasa Indonesia singkat (1-2 kalimat) mengenai kondisi material & tindak lanjut.',
  ].join('\n');
}

function normalizeDetectionResult(
  raw: Partial<DetectionResult>,
  capacityKg: number,
  expectedWasteCategory?: WasteCategory,
  nodeName?: string,
): DetectionResult {
  const wasteCategory: WasteCategory = VALID_CATEGORIES.includes(raw.wasteCategory as WasteCategory)
    ? (raw.wasteCategory as WasteCategory)
    : 'MIXED_RESIDUAL';

  const rawFill = typeof raw.fillPercentage === 'number' ? raw.fillPercentage : Number(raw.fillPercentage ?? 0);
  const fillPercentage = Number.isFinite(rawFill) ? Math.min(100, Math.max(0, Math.round(rawFill))) : 0;
  const rawContamination = typeof raw.contaminationPercentage === 'number'
    ? raw.contaminationPercentage
    : Number(raw.contaminationPercentage ?? (wasteCategory === 'MIXED_RESIDUAL' ? 75 : 5));
  const contaminationPercentage = Number.isFinite(rawContamination)
    ? Number(Math.min(100, Math.max(0, rawContamination)).toFixed(1))
    : wasteCategory === 'MIXED_RESIDUAL' ? 75 : 5;

  const fallbackWeight = Number(((fillPercentage / 100) * capacityKg).toFixed(1));
  const rawWeight =
    typeof raw.estimatedWeightKg === 'number' ? raw.estimatedWeightKg : Number(raw.estimatedWeightKg);
  const estimatedWeightKg =
    Number.isFinite(rawWeight) && rawWeight >= 0
      ? Number(Math.min(capacityKg * 1.2, rawWeight).toFixed(1))
      : fallbackWeight;

  const rawConfidence =
    typeof raw.confidenceScore === 'number' ? raw.confidenceScore : Number(raw.confidenceScore ?? 0.85);
  const normalizedConfidence = Number.isFinite(rawConfidence)
    ? rawConfidence > 1
      ? rawConfidence / 100
      : rawConfidence
    : 0.85;
  const confidenceScore = Number(Math.min(1, Math.max(0, normalizedConfidence)).toFixed(2));

  // Enforce Smart Triage rule from PRD Section 2.1
  const decision: DetectionResult['decision'] =
    wasteCategory !== 'MIXED_RESIDUAL' && fillPercentage >= 50 ? 'LAYAK_MARKETPLACE' : 'ANGKUT_TPA';

  const placementStatus: DetectionResult['placementStatus'] = expectedWasteCategory
    ? wasteCategory === expectedWasteCategory
      ? 'SESUAI_TEMPAT'
      : 'SALAH_TEMPAT'
    : 'TIDAK_YAKIN';
  const placementMessage =
    placementStatus === 'SESUAI_TEMPAT'
      ? `Kategori sampah sesuai dengan kategori utama ${nodeName ? `di ${nodeName}` : 'titik ini'}.`
      : placementStatus === 'SALAH_TEMPAT'
        ? `Peringatan: terdeteksi ${wasteCategory}, sedangkan ${nodeName ? `titik ${nodeName}` : 'tong ini'} ditujukan untuk ${expectedWasteCategory}. Pindahkan sampah ke tempat yang sesuai.`
        : 'Kategori utama titik belum tersedia. Periksa kembali lokasi pembuangan sebelum menerapkan hasil.';

  const aiNote =
    typeof raw.aiNote === 'string' && raw.aiNote.trim()
      ? raw.aiNote.trim()
      : decision === 'LAYAK_MARKETPLACE'
        ? `Terdeteksi limbah terpilah (${wasteCategory}) dengan muatan ${fillPercentage}%, siap disalurkan ke Marketplace Sirkular.`
        : `Terdeteksi ${wasteCategory} dengan muatan ${fillPercentage}%, dijadwalkan untuk pengangkutan ke TPA Benowo.`;

  return {
    wasteCategory,
    fillPercentage,
    contaminationPercentage,
    estimatedWeightKg,
    decision,
    confidenceScore,
    aiNote,
    placementStatus,
    placementMessage,
  };
}

export async function POST(request: Request) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: 'GEMINI_API_KEY belum dikonfigurasi pada file .env.local.' },
      { status: 503 }
    );
  }

  let payload: ParsedImagePayload;
  try {
    payload = await extractImagePayload(request);
  } catch (error) {
    if (error instanceof BadRequestError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ error: 'Gagal memproses input gambar.' }, { status: 400 });
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    let lastError: unknown = null;
    const attempts = [...GEMINI_MODELS, ...GEMINI_MODELS.slice(0, 2)];

    for (let idx = 0; idx < attempts.length; idx += 1) {
      const model = attempts[idx];
      if (idx === GEMINI_MODELS.length) {
        await delay(RETRY_DELAY_MS);
      }

      try {
        const response = await ai.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                { text: buildVisionPrompt(payload.capacityKg, payload.nodeName, payload.expectedWasteCategory) },
                {
                  inlineData: {
                    mimeType: payload.mimeType,
                    data: payload.base64Data,
                  },
                },
              ],
            },
          ],
          config: {
            temperature: 0.1,
            responseMimeType: 'application/json',
            responseSchema: DETECTION_RESPONSE_SCHEMA,
            abortSignal: AbortSignal.timeout(PER_MODEL_TIMEOUT_MS),
          },
        });

        const responseText = response.text?.trim();
        if (!responseText) {
          lastError = new Error(`Model ${model} tidak mengembalikan output JSON.`);
          continue;
        }

        const parsed = JSON.parse(responseText) as Partial<DetectionResult>;
        const result = normalizeDetectionResult(
          parsed,
          payload.capacityKg,
          payload.expectedWasteCategory,
          payload.nodeName,
        );

        return NextResponse.json(result, { status: 200 });
      } catch (err) {
        lastError = err;
        const message = err instanceof Error ? err.message : String(err);
        const isRetriable = /404|429|503|NOT_FOUND|UNAVAILABLE|RESOURCE_EXHAUSTED|TimeoutError|AbortError|aborted/i.test(
          message
        );
        if (!isRetriable) {
          throw err;
        }
      }
    }

    const rawMessage = lastError instanceof Error ? lastError.message : '';
    const isOverloaded = /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand/i.test(rawMessage);
    if (isOverloaded) {
      return NextResponse.json(
        {
          error:
            'Server Gemini Vision sedang mengalami lonjakan trafik sementara (503). Klik "Coba Lagi" beberapa detik lagi.',
        },
        { status: 503 }
      );
    }

    return NextResponse.json(
      {
        error: `Gagal menganalisis foto sampah dengan Gemini Vision: ${rawMessage || 'Semua model tidak merespons.'}`,
      },
      { status: 502 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Terjadi kesalahan pada Gemini Vision API.';
    return NextResponse.json(
      { error: `Gagal menganalisis foto sampah dengan Gemini Vision: ${message}` },
      { status: 502 }
    );
  }
}

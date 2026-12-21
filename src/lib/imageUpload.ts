import {getDownloadURL, ref, uploadBytes} from 'firebase/storage';
import {storage} from './firebase.ts';

export type ImageUploadPreset = 'logo' | 'avatar' | 'banner' | 'gallery';

interface PresetConfig {
  maxWidth: number;
  maxHeight: number;
  initialQuality: number;
  maxDataUrlChars: number;
}

const PRESET_CONFIGS: Record<ImageUploadPreset, PresetConfig> = {
  logo: {maxWidth: 256, maxHeight: 256, initialQuality: 0.82, maxDataUrlChars: 55_000},
  avatar: {maxWidth: 256, maxHeight: 256, initialQuality: 0.78, maxDataUrlChars: 55_000},
  banner: {maxWidth: 1024, maxHeight: 640, initialQuality: 0.74, maxDataUrlChars: 170_000},
  gallery: {maxWidth: 960, maxHeight: 640, initialQuality: 0.72, maxDataUrlChars: 160_000},
};

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_RAW_IMAGE_BYTES = 8 * 1024 * 1024;

export interface UploadedImageResult {
  url: string;
  mode: 'storage' | 'compressed';
  storagePath?: string;
  sizeBytes: number;
  mimeType: string;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('ছবিটি পড়া যায়নি। অনুগ্রহ করে অন্য একটি ছবি নির্বাচন করুন।'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('ছবির ফরম্যাটটি সঠিক নয় বা নষ্ট হয়ে গেছে।'));
    img.src = src;
  });
}

export async function compressImageToDataUrl(
  file: File,
  preset: ImageUploadPreset,
): Promise<{dataUrl: string; mimeType: string; approxBytes: number}> {
  const cfg = PRESET_CONFIGS[preset];
  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('ব্রাউজারে ছবি প্রসেস করা সম্ভব হয়নি।');
  }

  let scale = Math.min(1, cfg.maxWidth / Math.max(1, img.width), cfg.maxHeight / Math.max(1, img.height));
  let quality = cfg.initialQuality;
  const outputMime = file.type === 'image/png' && preset === 'logo' ? 'image/webp' : 'image/jpeg';

  let bestUrl = '';
  let bestMime = outputMime;

  for (let attempt = 0; attempt < 8; attempt++) {
    const w = Math.max(32, Math.round(img.width * scale));
    const h = Math.max(32, Math.round(img.height * scale));
    canvas.width = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    if (outputMime === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);

    let candidate = canvas.toDataURL(outputMime, quality);
    let candidateMime = outputMime;
    if (!candidate.startsWith('data:image/jpeg') && !candidate.startsWith('data:image/webp')) {
      candidate = canvas.toDataURL('image/jpeg', quality);
      candidateMime = 'image/jpeg';
    }

    bestUrl = candidate;
    bestMime = candidateMime;
    if (candidate.length <= cfg.maxDataUrlChars) {
      break;
    }
    if (quality > 0.42) {
      quality = Math.max(0.35, quality - 0.1);
    } else {
      scale *= 0.8;
    }
  }

  if (!bestUrl || bestUrl.length > cfg.maxDataUrlChars) {
    throw new Error('ছবিটি কম্প্রেস করার পরেও অনেক বড় রয়ে গেছে। অনুগ্রহ করে ছোট আকারের JPG/PNG ছবি ব্যবহার করুন।');
  }

  const approxBytes = Math.round((bestUrl.length * 3) / 4);
  return {dataUrl: bestUrl, mimeType: bestMime, approxBytes};
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('Storage upload timeout')), ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export async function uploadOrCompressImage(params: {
  file: File;
  preset: ImageUploadPreset;
  tenantId?: string;
}): Promise<UploadedImageResult> {
  const {file, preset, tenantId} = params;
  if (!ALLOWED_IMAGE_MIME.has(file.type)) {
    throw new Error('শুধুমাত্র JPG, PNG অথবা WebP ছবি আপলোড করা যাবে।');
  }
  if (file.size <= 0 || file.size > MAX_RAW_IMAGE_BYTES) {
    throw new Error('ছবির সাইজ সর্বোচ্চ ৮ MB হতে পারবে।');
  }

  if (tenantId) {
    const id = `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120) || 'image.jpg';
    const storagePath = `tenants/${tenantId}/media/${id}-${safeName}`;
    try {
      const storageRef = ref(storage, storagePath);
      const snap = await withTimeout(uploadBytes(storageRef, file, {contentType: file.type}), 6000);
      const downloadUrl = await withTimeout(getDownloadURL(snap.ref), 4000);
      return {
        url: downloadUrl,
        mode: 'storage',
        storagePath,
        sizeBytes: Math.round(file.size),
        mimeType: file.type,
      };
    } catch {
      // Fallback gracefully to compressed inline image when Storage bucket rules aren't configured
    }
  }

  const compressed = await compressImageToDataUrl(file, preset);
  return {
    url: compressed.dataUrl,
    mode: 'compressed',
    sizeBytes: compressed.approxBytes,
    mimeType: compressed.mimeType,
  };
}

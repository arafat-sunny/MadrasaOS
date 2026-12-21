import React, {useEffect, useRef, useState} from 'react';
import {Image as ImageIcon, Loader2, Upload, X} from 'lucide-react';
import {normalizeImageUrl, sanitizeSafeImageUrl} from '../lib/rbac.ts';
import {uploadOrCompressImage, type ImageUploadPreset} from '../lib/imageUpload.ts';

interface ImageUploadFieldProps {
  label: string;
  value: string;
  onChange: (nextUrl: string) => void;
  preset: ImageUploadPreset;
  tenantId?: string;
  presets?: ReadonlyArray<{label: string; url: string}>;
  placeholder?: string;
  helpText?: string;
  allowUrlInput?: boolean;
  previewShape?: 'square' | 'banner';
  onNotify?: (type: 'success' | 'error', message: string) => void;
}

export const ImageUploadField: React.FC<ImageUploadFieldProps> = ({
  label,
  value,
  onChange,
  preset,
  tenantId,
  presets,
  placeholder = 'https://... অথবা সরাসরি ছবি আপলোড করুন',
  helpText,
  allowUrlInput = true,
  previewShape = preset === 'logo' || preset === 'avatar' ? 'square' : 'banner',
  onNotify,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);

  useEffect(() => {
    setPreviewFailed(false);
  }, [value]);

  const maxLen = preset === 'logo' || preset === 'avatar' ? 60_000 : 180_000;
  const safePreview = sanitizeSafeImageUrl(value, maxLen);
  const isDataUrl = Boolean(value && value.startsWith('data:image/'));

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setLocalError(null);
    try {
      const result = await uploadOrCompressImage({file, preset, tenantId});
      onChange(result.url);
      onNotify?.(
        'success',
        result.mode === 'storage'
          ? 'ছবিটি সফলভাবে আপলোড হয়েছে।'
          : 'ছবিটি অপটিমাইজ করে সফলভাবে যুক্ত করা হয়েছে। সেভ বাটনে ক্লিক করুন।',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ছবি আপলোড করা যায়নি।';
      setLocalError(msg);
      onNotify?.('error', msg);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleUrlChange = (raw: string) => {
    setLocalError(null);
    const trimmed = raw.trim();
    if (!trimmed) {
      onChange('');
      return;
    }
    const normalized = normalizeImageUrl(trimmed);
    onChange(normalized);
    if (!sanitizeSafeImageUrl(normalized, maxLen)) {
      setLocalError('সঠিক https:// লিংক দিন অথবা পাশের বাটন থেকে সরাসরি ছবি আপলোড করুন।');
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-xs font-medium text-slate-700">{label}</label>
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setLocalError(null);
            }}
            className="inline-flex items-center gap-0.5 text-[11px] font-medium text-red-600 hover:text-red-700"
          >
            <X className="h-3 w-3" /> মুছুন
          </button>
        )}
      </div>

      <div className="flex items-start gap-3">
        <div
          className={`shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center ${
            previewShape === 'square' ? 'h-16 w-16' : 'h-16 w-28'
          }`}
        >
          {safePreview && !previewFailed ? (
            <img
              src={safePreview}
              alt={label}
              referrerPolicy="no-referrer"
              onError={() => setPreviewFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <ImageIcon className="h-5 w-5 text-slate-400" />
          )}
        </div>

        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              {uploading ? 'আপলোড হচ্ছে...' : 'ছবি আপলোড করুন'}
            </button>
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
            {isDataUrl && (
              <span className="text-[11px] font-medium text-emerald-800">
                আপলোড করা ছবি প্রস্তুত
              </span>
            )}
          </div>

          {allowUrlInput && !isDataUrl && (
            <input
              type="text"
              value={value}
              onChange={(e) => handleUrlChange(e.target.value)}
              placeholder={placeholder}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-emerald-800 focus:outline-none"
            />
          )}

          {presets && presets.length > 0 && (
            <select
              value={presets.some((p) => p.url === value) ? value : ''}
              onChange={(e) => {
                if (e.target.value) {
                  setLocalError(null);
                  onChange(e.target.value);
                }
              }}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="">ডিফল্ট / লাইব্রেরি ছবি বাছুন (ঐচ্ছিক)</option>
              {presets.map((p) => (
                <option key={p.url} value={p.url}>
                  {p.label}
                </option>
              ))}
            </select>
          )}

          {localError && <p className="text-[11px] text-red-600">{localError}</p>}
          {previewFailed && !localError && (
            <p className="text-[11px] text-amber-700">
              এই URL থেকে ছবিটি লোড করা যাচ্ছে না। সরাসরি "ছবি আপলোড করুন" বাটন ব্যবহার করুন।
            </p>
          )}
          {helpText && !localError && <p className="text-[11px] text-slate-500">{helpText}</p>}
        </div>
      </div>
    </div>
  );
};

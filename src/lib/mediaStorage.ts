import type { MediaType } from '../types/models';

export interface UploadedMediaResult {
  fileId: string;
  mediaUrl: string;
  mediaType: MediaType;
  size: number;
}

const CLOUD_NAME = String(import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || '').trim();
const UPLOAD_PRESET = String(import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || '').trim();

export function isFreeMediaStorageConfigured(): boolean {
  return Boolean(CLOUD_NAME && UPLOAD_PRESET);
}

export function detectMediaType(file: File): MediaType {
  const lower = (file.name || '').toLowerCase();
  if (file.type.startsWith('audio/') || /\.(mp3|m4a|aac|wav|opus|ogg)$/.test(lower)) {
    return 'audio';
  }
  if (
    file.type.startsWith('video/') ||
    /\.(mp4|mov|webm|mkv|avi|m4v|3gp|3g2|ogv|mpeg|mpg|ts|flv|wmv)$/.test(lower)
  ) {
    return 'video';
  }
  return 'image';
}

function sanitizeFolder(folder: string): string {
  const cleaned = folder
    .replace(/[^a-zA-Z0-9/_-]/g, '_')
    .replace(/\/+/g, '/')
    .replace(/^\/|\/$/g, '');
  return cleaned ? `unisphere/${cleaned}` : 'unisphere/uploads';
}

/**
 * Uploads photos, videos, and audio directly from the browser to Cloudinary's
 * free unsigned upload API (no credit card or backend server required).
 */
export async function uploadMediaToCloudinary(
  file: File,
  folder: string,
  onProgress?: (percent: number) => void
): Promise<UploadedMediaResult> {
  if (!CLOUD_NAME || !UPLOAD_PRESET) {
    throw new Error(
      'Free media storage is not connected yet. Add VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET in Vercel → Settings → Environment Variables (free at cloudinary.com, no card needed), then redeploy.'
    );
  }

  const mediaType = detectMediaType(file);
  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(CLOUD_NAME)}/auto/upload`;

  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', UPLOAD_PRESET);
  formData.append('folder', sanitizeFolder(folder));

  return new Promise<UploadedMediaResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint, true);

    xhr.upload.onprogress = (event) => {
      if (onProgress && event.lengthComputable && event.total > 0) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = () => {
      try {
        const payload = JSON.parse(xhr.responseText || '{}') as {
          secure_url?: string;
          public_id?: string;
          bytes?: number;
          error?: { message?: string };
        };

        if (xhr.status >= 200 && xhr.status < 300 && payload.secure_url) {
          onProgress?.(100);
          resolve({
            fileId: `cloudinary:${payload.public_id || ''}`,
            mediaUrl: payload.secure_url,
            mediaType,
            size: typeof payload.bytes === 'number' ? payload.bytes : file.size,
          });
          return;
        }

        const serverMsg = payload.error?.message || `Upload failed (HTTP ${xhr.status}).`;
        if (/upload preset/i.test(serverMsg)) {
          reject(
            new Error(
              'Cloudinary upload preset must be set to Unsigned. Check Settings → Upload → Upload presets in Cloudinary.'
            )
          );
          return;
        }
        if (/file size too large/i.test(serverMsg)) {
          reject(
            new Error(
              mediaType === 'video'
                ? 'This video exceeds Cloudinary’s free single-file limit (100 MB). Trim or compress it slightly and try again.'
                : 'This photo exceeds Cloudinary’s free single-file limit (10 MB). Compress it slightly and try again.'
            )
          );
          return;
        }
        reject(new Error(serverMsg));
      } catch {
        reject(new Error(`Upload failed (HTTP ${xhr.status}). Please try again.`));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading media. Check your internet connection.'));
    };

    xhr.onabort = () => {
      reject(new Error('Upload was canceled.'));
    };

    xhr.send(formData);
  });
}

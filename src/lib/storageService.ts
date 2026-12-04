import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from './firebase';

const MAX_STORAGE_MEDIA_BYTES = 15 * 1024 * 1024; // 15 MB when Firebase Storage is enabled
const MAX_INLINE_VIDEO_BYTES = 600 * 1024; // 600 KB (~800k base64 chars, safely under 1 MB Firestore doc limit)

let storageBucketUnavailable = false;

export type UploadFolder =
  | `statuses/${string}`
  | `groups/${string}`
  | `channels/${string}`
  | `chats/${string}`
  | `avatars/${string}`;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Invalid or unsupported image format.'));
    img.src = src;
  });
}

async function compressImageToDataUrl(
  file: File,
  initialMaxDim: number,
  maxChars: number
): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is unavailable in this browser.');
    }

    const dimensionSteps = [initialMaxDim, Math.round(initialMaxDim * 0.7), Math.round(initialMaxDim * 0.45)];
    const qualitySteps = [0.78, 0.64, 0.5, 0.36];

    for (const dim of dimensionSteps) {
      const scale = Math.min(1, dim / Math.max(img.width || 1, img.height || 1));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      canvas.width = width;
      canvas.height = height;
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      for (const quality of qualitySteps) {
        const webpUrl = canvas.toDataURL('image/webp', quality);
        if (webpUrl.startsWith('data:image/') && webpUrl.length <= maxChars) {
          return webpUrl;
        }
        const jpegUrl = canvas.toDataURL('image/jpeg', quality);
        if (jpegUrl.length <= maxChars) {
          return jpegUrl;
        }
      }
    }

    throw new Error('Image is too large even after compression. Please pick a smaller image.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function tryFirebaseStorageUpload(
  file: Blob,
  objectPath: string,
  contentType: string
): Promise<string | null> {
  if (storageBucketUnavailable) return null;

  const storageRef = ref(storage, objectPath);
  const timeoutMs = 3500;

  try {
    const snapshot = await Promise.race([
      uploadBytes(storageRef, file, { contentType }),
      new Promise<never>((_, reject) =>
        window.setTimeout(() => reject(new Error('storage/timeout')), timeoutMs)
      ),
    ]);
    return await getDownloadURL(snapshot.ref);
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || (err instanceof Error ? err.message : '');
    if (
      code === 'storage/unauthorized' ||
      code === 'storage/bucket-not-found' ||
      code === 'storage/project-not-found' ||
      code === 'storage/retry-limit-exceeded' ||
      code === 'storage/unknown' ||
      code.includes('storage/timeout')
    ) {
      storageBucketUnavailable = true;
      return null;
    }
    storageBucketUnavailable = true;
    return null;
  }
}

export async function uploadMediaFile(
  file: File,
  folder: UploadFolder,
  allowedKind: 'image' | 'video' | 'media' = 'media'
): Promise<{ url: string; kind: 'image' | 'video' }> {
  const isImage = file.type.startsWith('image/');
  const isVideo = file.type.startsWith('video/');

  if (allowedKind === 'image' && !isImage) {
    throw new Error('Please choose a valid image file (PNG, JPG, GIF, WebP).');
  }
  if (allowedKind === 'video' && !isVideo) {
    throw new Error('Please choose a valid short video file (MP4, WebM, MOV).');
  }
  if (!isImage && !isVideo) {
    throw new Error('Only image and video files are supported.');
  }

  if (file.size > MAX_STORAGE_MEDIA_BYTES) {
    throw new Error('File must be 15 MB or smaller.');
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64) || 'media';
  const objectPath = `${folder}/${Date.now()}_${safeName}`;

  if (isImage) {
    const isUserAvatar = folder.startsWith('avatars/');
    const isGroupOrChannel = folder.startsWith('groups/') || folder.startsWith('channels/');
    const maxDim = isUserAvatar ? 256 : isGroupOrChannel ? 720 : 880;
    const maxChars = isUserAvatar ? 72000 : isGroupOrChannel ? 220000 : 420000;

    // Try Firebase Storage first if available, otherwise compress cleanly for Firestore
    if (!storageBucketUnavailable && file.size <= 3 * 1024 * 1024) {
      const uploadedUrl = await tryFirebaseStorageUpload(file, objectPath, file.type);
      if (uploadedUrl) {
        return { url: uploadedUrl, kind: 'image' };
      }
    }

    const compressedDataUrl = await compressImageToDataUrl(file, maxDim, maxChars);
    return { url: compressedDataUrl, kind: 'image' };
  }

  // Video handling
  const uploadedUrl = await tryFirebaseStorageUpload(file, objectPath, file.type);
  if (uploadedUrl) {
    return { url: uploadedUrl, kind: 'video' };
  }

  if (file.size > MAX_INLINE_VIDEO_BYTES) {
    throw new Error(
      'Video must be 600 KB or smaller in built-in mode. Try a shorter clip (photos & avatars compress automatically).'
    );
  }

  const videoDataUrl = await readFileAsDataUrl(file);
  if (videoDataUrl.length > 840000) {
    throw new Error('Video is slightly too large after encoding. Please choose a clip under 600 KB.');
  }

  return { url: videoDataUrl, kind: 'video' };
}

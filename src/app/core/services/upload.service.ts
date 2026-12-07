import { Service, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

const MAX_DIMENSION = 1600;
const QUALITY = 0.85;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];

/** Resizes product photos in the browser, then stores them via POST /api/admin/upload. */
@Service()
export class UploadService {
  private readonly http = inject(HttpClient);

  readonly accept = ACCEPTED.join(',');

  /** Returns the public URL of the stored image. Throws an Error with a readable message. */
  async uploadProductImage(file: File): Promise<string> {
    if (!ACCEPTED.includes(file.type)) throw new Error(`${file.name}: use a JPEG, PNG or WebP image.`);
    const { contentType, dataBase64 } = await resize(file);
    const { url } = await firstValueFrom(
      this.http.post<{ url: string }>('/api/admin/upload', { contentType, dataBase64 }),
    );
    return url;
  }
}

/** Scales the longest side down to MAX_DIMENSION. WebP keeps transparency; browsers without a WebP encoder get JPEG on white. */
async function resize(file: File): Promise<{ contentType: string; dataBase64: string }> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error(`${file.name} couldn't be read as an image.`);
  });
  const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image processing is not supported in this browser.');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  let dataUrl = canvas.toDataURL('image/webp', QUALITY);
  if (!dataUrl.startsWith('data:image/webp')) {
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    dataUrl = canvas.toDataURL('image/jpeg', QUALITY);
  }
  const [header, dataBase64] = dataUrl.split(',');
  return { contentType: header!.slice(5, header!.indexOf(';')), dataBase64: dataBase64! };
}

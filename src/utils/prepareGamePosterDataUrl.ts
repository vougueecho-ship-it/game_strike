/** Resize/compress lobby posters so JSON+base64 stays under typical reverse-proxy limits (~1MB). */
export async function prepareGamePosterDataUrl(file: File): Promise<string> {
  const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'];
  if (!allowed.includes(file.type)) {
    throw new Error('Use PNG, JPG, or WebP for the poster.');
  }

  const bitmap = await createImageBitmap(file);
  const maxW = 960;
  const scale = Math.min(1, maxW / bitmap.width);
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Could not process image.');
  }
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  const targetJsonBytes = 700 * 1024;
  let quality = 0.9;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  while (dataUrl.length > targetJsonBytes && quality > 0.45) {
    quality -= 0.07;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }

  if (dataUrl.length > 1.4 * 1024 * 1024) {
    throw new Error('Poster is still too large after compression. Try a smaller image.');
  }

  return dataUrl;
}
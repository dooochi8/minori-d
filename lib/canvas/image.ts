/** ブラウザで、画像を小さくして data: の文字にする（スライドに埋め込むため）。サーバーでは使わない */

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("画像を読めませんでした"));
    img.src = url;
  });
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

export const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("画像を読めませんでした"));
    reader.readAsDataURL(blob);
  });

/** 2D の描画面を取り出す。ブラウザが面を渡せないとき（メモリ不足など）は、理由を伝えて止める */
export function context2d(canvas: HTMLCanvasElement, options?: CanvasRenderingContext2DSettings): CanvasRenderingContext2D {
  const context = canvas.getContext("2d", options);
  if (!context) throw new Error("画像を描く準備ができませんでした");
  return context;
}

/** WebP にする。書き出せないブラウザ（Safari など）では PNG になるので、大きければ JPEG に替える */
export async function canvasToDataUrl(canvas: HTMLCanvasElement, quality = 0.86): Promise<string> {
  const webp = await toBlob(canvas, "image/webp", quality);
  if (webp && webp.type === "image/webp") return blobToDataUrl(webp);
  if (webp && webp.size < 300_000) return blobToDataUrl(webp);
  const jpeg = await toBlob(canvas, "image/jpeg", quality);
  if (!jpeg) throw new Error("画像を変換できませんでした");
  return blobToDataUrl(jpeg);
}

/** SVG も含めて、ブラウザが描ける画像なら何でも受け、長い辺を max までに縮める */
export async function shrinkImage(
  blob: Blob,
  max = 1600,
  crop = { l: 0, t: 0, r: 0, b: 0 },
): Promise<{ src: string; w: number; h: number }> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    const fullW = img.naturalWidth || 600;
    const fullH = img.naturalHeight || 400;
    const nw = Math.max(1, fullW * (1 - crop.l - crop.r));
    const nh = Math.max(1, fullH * (1 - crop.t - crop.b));
    const f = blob.type === "image/svg+xml" ? Math.min(max / Math.max(nw, nh), 4) : Math.min(1, max / Math.max(nw, nh));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(nw * f));
    canvas.height = Math.max(1, Math.round(nh * f));
    context2d(canvas).drawImage(img, fullW * crop.l, fullH * crop.t, nw, nh, 0, 0, canvas.width, canvas.height);
    return { src: await canvasToDataUrl(canvas), w: canvas.width, h: canvas.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

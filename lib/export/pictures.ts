import { context2d } from "@/lib/canvas/image";
import type { Picture } from "./shapes";

const JPEG_QUALITY = 0.92;

function encode(canvas: HTMLCanvasElement, type: "image/png" | "image/jpeg"): Promise<Uint8Array> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)), reject) : reject(new Error("画像を変換できませんでした"))),
      type,
      JPEG_QUALITY,
    ),
  );
}

async function convert(image: ImageBitmap): Promise<Pick<Picture, "bytes" | "ext">> {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = context2d(canvas, { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const seeThrough = data.some((value, i) => i % 4 === 3 && value < 255);
  const ext = seeThrough ? "png" : "jpeg";
  return { ext, bytes: await encode(canvas, `image/${ext}`) };
}

async function read(src: string): Promise<Picture> {
  const blob = await fetch(src).then((res) => res.blob());
  const image = await createImageBitmap(blob);
  try {
    const size = { w: image.width, h: image.height };
    if (blob.type === "image/png" || blob.type === "image/jpeg") {
      return { ...size, ext: blob.type === "image/png" ? "png" : "jpeg", bytes: new Uint8Array(await blob.arrayBuffer()) };
    }
    return { ...size, ...(await convert(image)) };
  } finally {
    image.close();
  }
}

export const officePicture = (src: string): Promise<Picture | null> => read(src).catch(() => null);

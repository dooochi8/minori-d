import { shrinkImage } from "@/lib/canvas/image";
import type { PictureSize } from "./read";

const AS_IS = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const SMALL_ENOUGH = 600_000;
const LONG_SIDE: Record<PictureSize, number> = { normal: 1600, small: 800 };

async function embed(dataUrl: string, size: PictureSize): Promise<string> {
  const blob = await fetch(dataUrl).then((res) => res.blob());
  const max = LONG_SIDE[size];
  if (size === "normal" && dataUrl.length <= SMALL_ENOUGH && AS_IS.test(dataUrl)) {
    const image = await createImageBitmap(blob);
    const fits = Math.max(image.width, image.height) <= max;
    image.close();
    if (fits) return dataUrl;
  }
  return (await shrinkImage(blob, max)).src;
}

export const embedPicture = (dataUrl: string, size: PictureSize): Promise<string | null> => embed(dataUrl, size).catch(() => null);

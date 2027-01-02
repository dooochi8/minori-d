import { shrinkImage } from "@/lib/canvas/image";

const AS_IS = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const SMALL_ENOUGH = 600_000;

async function shrink(dataUrl: string): Promise<string> {
  const blob = await fetch(dataUrl).then((res) => res.blob());
  return (await shrinkImage(blob)).src;
}

export const embedPicture = async (dataUrl: string): Promise<string | null> =>
  dataUrl.length <= SMALL_ENOUGH && AS_IS.test(dataUrl) ? dataUrl : shrink(dataUrl).catch(() => null);

/** 1 枚のスライド。本文と台本は別の文字として持つ（要件定義 6 章「表示の分け方」）。 */
export type Slide = {
  /** 1 から数えた番号 */
  index: number;
  /** 目次の名前 */
  title: string;
  /** 台本を取り除いた section.dd-page の HTML */
  html: string;
  /** 台本の文字（br は改行に変えたもの）。台本がなければ null */
  notes: string | null;
};

export const SLIDE_WIDTH = 1280;
export const SLIDE_HEIGHT = 720;

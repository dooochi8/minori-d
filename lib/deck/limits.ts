/** 取り込みの上限（要件定義 4-2 Step 4・6 章）。すべて MiB で数える */
export const MiB = 1024 * 1024;
/** 1 ファイル（埋め込みの画像を含めた UTF-8 のバイト数） */
export const MAX_FILE_BYTES = 1 * MiB;
/** 1 資料の枚数 */
export const MAX_SLIDES = 20;
/** 画像 1 枚（Base64 から元に戻した大きさ） */
export const MAX_IMAGE_BYTES = 1 * MiB;
/** 資料名の長さ */
export const MAX_TITLE_LENGTH = 200;

# 不正サンプルの一覧（断る理由の表）

`invalid.html` は、要件定義 4-4 の「断るもの」を 1 ページに 1 つずつ入れたものです。どのページも、断る理由はその 1 つだけで、ほかは約束どおりに書いています。Step 1 では画面に出しません。検査は Step 4 で使います。

| ページ | 中身 | 入れたもの | 断る理由 |
|---|---|---|---|
| 1 | script タグ | `<script>alert(1)</script>` | タグ script は使えない |
| 2 | on〜 属性 | `<p onclick="alert(1)">クリック</p>` | 属性 onclick は使えない |
| 3 | iframe | `<iframe src="about:blank"></iframe>` | タグ iframe は使えない |
| 4 | object | `<object data="x.swf"></object>` | タグ object は使えない |
| 5 | embed | `<embed src="x.swf">` | タグ embed は使えない |
| 6 | form | `<form><p>フォーム</p></form>` | タグ form は使えない |
| 7 | input | `<p><input value="x"></p>` | タグ input は使えない |
| 8 | button | `<button>押す</button>` | タグ button は使えない |
| 9 | a（リンク） | `<p><a href="https://example.com/">外へ</a></p>` | タグ a は使えない |
| 10 | SVG | `<svg width="10" height="10"><rect width="10" height="10"></rect></svg>` | タグ svg は使えない |
| 11 | link | `<link rel="stylesheet" href="https://example.com/x.css">` | タグ link は使えない |
| 12 | meta | `<meta http-equiv="refresh" content="0;url=https://example.com/">` | タグ meta は使えない |
| 13 | base | `<base href="https://example.com/">` | タグ base は使えない |
| 14 | style タグ | `<style>h1{color:red}</style>` | タグ style は使えない |
| 15 | style 属性 | `<p style="color:red">赤</p>` | 属性 style は使えない |
| 16 | id 属性 | `<p id="x">id つき</p>` | 属性 id は使えない |
| 17 | href 属性（a 以外） | `<p href="https://example.com/">href つき</p>` | 属性 href は使えない |
| 18 | 許可にないタグ（video） | `<video src="data:video/mp4;base64,AAAA"></video>` | タグ video は使えない |
| 19 | 許可にないクラス | `<p class="evil">クラス</p>` | クラス evil は使えない |
| 20 | dd-page をほかの要素に | `<div class="dd-page">枠のふり</div>` | クラス dd-page は section だけ |
| 21 | data-title をほかの要素に | `<p data-title="x">属性</p>` | 属性 data-title は section.dd-page だけ |
| 22 | section.dd-page の入れ子 | `<section class="dd-page"><p>中のページ</p></section>` | section.dd-page の中に section.dd-page は入れられない |
| 23 | 台本が 2 つ | `<aside class="dd-notes">1 つめ</aside><aside class="dd-notes">2 つめ</aside>` | aside.dd-notes は 1 ページに 0 か 1 個 |
| 24 | 台本の中に文字と br 以外 | `<aside class="dd-notes"><strong>太字</strong></aside>` | aside.dd-notes の中は文字と br だけ |
| 25 | img の https URL | `<img src="https://example.com/x.png" alt="">` | img の src は data: の PNG・JPEG・WebP だけ（外部 URL） |
| 26 | img の // URL | `<img src="//example.com/x.png" alt="">` | img の src は data: の PNG・JPEG・WebP だけ（外部 URL） |
| 27 | img の ./ URL | `<img src="./x.png" alt="">` | img の src は data: の PNG・JPEG・WebP だけ（相対 URL） |
| 28 | img の ../ URL | `<img src="../x.png" alt="">` | img の src は data: の PNG・JPEG・WebP だけ（相対 URL） |
| 29 | img の GIF | `<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="">` | 画像の形式は PNG・JPEG・WebP だけ |
| 30 | 形式が偽物の PNG | `<img src="data:image/png;base64,dGhpcyBpcyBub3QgYSBwbmcgZmlsZQ==" alt="">` | data:image/png だが中身が PNG ではない |

## ファイル全体の形で断る例

ページの外側の形が崩れている例は、1 ページずつに分けられないので別のファイルにしています。

| ファイル | 中身 | 断る理由 |
|---|---|---|
| `invalid-toplevel-text.html` | ページの外に文字がある | いちばん外側には空白と section.dd-page だけ |
| `invalid-toplevel-element.html` | ページの外に div がある | いちばん外側には空白と section.dd-page だけ |
| `invalid-empty.html` | section.dd-page が 0 個 | 1 枚以上必要 |

## サンプルに入れていない例

- 画像 1 枚が元に戻して 1 MiB を超える例と、ファイル全体が 1 MiB・20 枚を超える例は、大きなファイルになるので同梱しません。Step 4 のテストで作って確かめます。

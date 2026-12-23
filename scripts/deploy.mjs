// 把網站打包到 docs/（GitHub Pages 從這個資料夾發佈），並換上正式的照片網址
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { ROOT, SITE, OUTPUT, rebuildIndex, loadAlbums, loadConfig } from './lib.mjs';

const media = (process.env.MEDIA_BASE_URL || '').replace(/\/$/, '');
if (!media) {
  console.error('尚未設定 MEDIA_BASE_URL（R2 的公開網址）。請在 .env 填入，做法見 README.md。');
  process.exit(1);
}
rebuildIndex();
const dest = path.join(ROOT, 'docs');
const SITE_DATA_DIR = path.join(SITE, 'data');
fs.rmSync(dest, { recursive: true, force: true });
fs.cpSync(SITE, dest, { recursive: true, filter: (p) => !p.endsWith('admin.js') });
// 縮圖隨網站一起發佈到 GitHub Pages：docs/t/<相簿>/<檔名>.webp
for (const a of loadAlbums()) fs.cpSync(path.join(OUTPUT, a.slug, 'thumb'), path.join(dest, 't', a.slug), { recursive: true });
// 內容安全政策（CSP）：只允許載入自己的網站、R2 照片來源與 Google 字型
const mediaOrigin = new URL(media).origin;
for (const f of ['index.html', 'album.html']) {
  const fp = path.join(dest, f);
  fs.writeFileSync(fp, fs.readFileSync(fp, 'utf8').replaceAll('__MEDIA__', mediaOrigin));
}
// LINE / Facebook 分享預覽：每本相簿產生 og 圖（1200×630）與一個帶預覽資訊的分享頁 s/<代號>/，
// 分享頁打開後立刻導向真正的相簿頁（LINE 的爬蟲不執行 JavaScript，所以相簿頁本身出不了預覽）
const SITE_URL = 'https://rongdream.github.io/gallery';
const siteName = loadConfig().siteName;
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
fs.mkdirSync(path.join(dest, 'og'), { recursive: true });
for (const a of loadAlbums().filter((x) => x.visibility === 'public')) { // 私人相簿不產生分享頁（避免多放一張大圖到公開 repo）
  const m = JSON.parse(fs.readFileSync(path.join(SITE_DATA_DIR, `${a.slug}.json`), 'utf8'));
  const c = m.photos.find((p) => p.name === a.cover) || m.photos[0];
  const src = path.join(OUTPUT, a.slug, 'web', c.base + '.jpg');
  const W = 1200, H = 630;
  const meta = await sharp(src).metadata();
  // 直式照片整張放進去、兩側補相簿底色（裁成橫的會切到臉）；橫式照片才裁切
  let og;
  if (meta.height > meta.width) {
    og = sharp(src).resize(W, H, { fit: 'contain', background: a.coverColor || '#54493c' });
  } else {
    const k = Math.max(W / meta.width, H / meta.height);
    const rw = Math.max(W, Math.round(meta.width * k)), rh = Math.max(H, Math.round(meta.height * k));
    og = sharp(src).resize(rw, rh).extract({ left: Math.round((rw - W) * (a.coverX ?? 50) / 100), top: Math.round((rh - H) * (a.coverPos ?? 50) / 100), width: W, height: H });
  }
  await og.jpeg({ quality: 82, mozjpeg: true }).toFile(path.join(dest, 'og', a.slug + '.jpg'));
  const target = `${SITE_URL}/album.html?a=${a.slug}`;
  const desc = `${m.count} 張照片，點開即可瀏覽、播放幻燈片${a.downloads ? '與下載' : ''}`;
  const dir = path.join(dest, 's', a.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), `<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(a.title)}｜${esc(siteName)}</title>
<meta property="og:type" content="website"><meta property="og:site_name" content="${esc(siteName)}">
<meta property="og:title" content="${esc(a.title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE_URL}/s/${a.slug}/"><meta property="og:image" content="${SITE_URL}/og/${a.slug}.jpg">
<meta property="og:image:width" content="${W}"><meta property="og:image:height" content="${H}"><meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0;url=${target}"><script>location.replace(${JSON.stringify(target)})</script>
</head><body><a href="${target}">${esc(a.title)}</a></body></html>\n`);
}
fs.writeFileSync(path.join(dest, 'config.js'), `window.GALLERY = { media: ${JSON.stringify(media)} };\n`);
fs.writeFileSync(path.join(dest, '.nojekyll'), '');
console.log('✔ 網站已打包到 docs/ 。接著 git add / commit / push 就會更新 GitHub Pages。');

// share-image.js - Exclusive 12-photo verse sharing catalog, rotation, and canvas renderer
// with self-hosted SIL OFL 1.1 fonts and the KJVTRUTH wordmark.
// Note: These 12 images (img/share/*) are reserved EXCLUSIVELY for verse sharing,
// keeping the 12 UI tile images (img/tiles/*) strictly for the app UI.

export const SHARE_PHOTOS = [
  {
    id: 'autumn-river',
    file: 'img/share/autumn-river.jpg',
    label: 'Autumn River'
  },
  {
    id: 'lavender-valley',
    file: 'img/share/lavender-valley.jpg',
    label: 'Golden Valley'
  },
  {
    id: 'coastal-cliffs',
    file: 'img/share/coastal-cliffs.jpg',
    label: 'Coastal Cliffs'
  },
  {
    id: 'winter-pines',
    file: 'img/share/winter-pines.jpg',
    label: 'Winter Dawn'
  },
  {
    id: 'emerald-falls',
    file: 'img/share/emerald-falls.jpg',
    label: 'Emerald Falls'
  },
  {
    id: 'aurora-sky',
    file: 'img/share/aurora-sky.jpg',
    label: 'Northern Sky'
  },
  {
    id: 'redwood-mist',
    file: 'img/share/redwood-mist.jpg',
    label: 'Redwood Mist'
  },
  {
    id: 'canyon-sunset',
    file: 'img/share/canyon-sunset.jpg',
    label: 'Canyon Sunset'
  },
  {
    id: 'tranquil-pond',
    file: 'img/share/tranquil-pond.jpg',
    label: 'Tranquil Pond'
  },
  {
    id: 'highland-hills',
    file: 'img/share/highland-hills.jpg',
    label: 'Highland Hills'
  },
  {
    id: 'coastal-bay',
    file: 'img/share/coastal-bay.jpg',
    label: 'Coastal Bay'
  },
  {
    id: 'twilight-dusk',
    file: 'img/share/twilight-dusk.jpg',
    label: 'Twilight Dusk'
  }
];

export const SHARE_FONTS = [
  { id: 'cormorant',   name: 'Cormorant Garamond', family: '"Cormorant Garamond", Georgia, serif', weight: 600, italic: false, sizeMult: 1.04 },
  { id: 'cormorant-i', name: 'Cormorant Italic',   family: '"Cormorant Garamond", Georgia, serif', weight: 600, italic: true,  sizeMult: 1.06 },
  { id: 'dancing',     name: 'Dancing Script',     family: '"Dancing Script", cursive',            weight: 600, italic: false, sizeMult: 1.10 },
  { id: 'great-vibes', name: 'Great Vibes',        family: '"Great Vibes", cursive',               weight: 400, italic: false, sizeMult: 1.18 },
  { id: 'allura',      name: 'Allura',             family: '"Allura", cursive',                    weight: 400, italic: false, sizeMult: 1.20 },
  { id: 'alex-brush',  name: 'Alex Brush',         family: '"Alex Brush", cursive',                weight: 400, italic: false, sizeMult: 1.14 },
  { id: 'parisienne',  name: 'Parisienne',         family: '"Parisienne", cursive',                weight: 400, italic: false, sizeMult: 1.10 },
  { id: 'sacramento',  name: 'Sacramento',         family: '"Sacramento", cursive',                weight: 400, italic: false, sizeMult: 1.24 },
  { id: 'segoe',       name: 'Segoe UI Clean',     family: '"Segoe UI", system-ui, sans-serif',    weight: 400, italic: false, sizeMult: 0.92 }
];

export const SHARE_SIZES = {
  square: { id: 'square', label: 'Square (1:1)',    width: 1080, height: 1080 },
  story:  { id: 'story',  label: 'Story (9:16)',    width: 1080, height: 1920 },
  wide:   { id: 'wide',   label: 'Landscape (16:9)', width: 1200, height: 675 }
};

const SHARE_SIZE_KEYS = ['square', 'story', 'wide'];
const SHARE_SCRIM_KEYS = ['dark', 'light'];
// Bijective permutation mod 1296 (= 36^2, room for up to 24 photos x 9 fonts x 3 sizes x 2 scrims):
// 179 * 1115 = 199585 = 154 * 1296 + 1, so gcd(179, 1296) = 1.
const SHARE_CODE_MOD = 1296;
const SHARE_CODE_MUL = 179;
const SHARE_CODE_INV = 1115;
const SHARE_CODE_ADD = 277;

const ROT_STORAGE_KEY = 'kjvtruth_share_photo_rot_v1';
const imageCache = new Map();

export function getSharePhotoById(id) {
  if (!id) return null;
  return SHARE_PHOTOS.find(p => p.id === id) || null;
}

export function getSharePhotoIndex(id) {
  const idx = SHARE_PHOTOS.findIndex(p => p.id === id);
  return idx >= 0 ? idx : 0;
}

export function getShareFontById(id) {
  return SHARE_FONTS.find(f => f.id === id) || SHARE_FONTS[0];
}

export function getShareSizeById(id) {
  return SHARE_SIZES[id] || SHARE_SIZES.square;
}

/**
 * Packs (photoId, fontId, sizeId, scrim) into an opaque 2-character base-36 token
 * so shared URLs stay short (e.g. #/john/3/16?s=7p) and only ever select allowlisted presets.
 */
export function encodeShareCode(opts = {}) {
  const photoIdx = getSharePhotoIndex(opts.photoId);
  const fIdx = SHARE_FONTS.findIndex(f => f.id === opts.fontId);
  const fontIdx = fIdx >= 0 ? fIdx : 0;
  const sIdx = SHARE_SIZE_KEYS.indexOf(opts.sizeId);
  const sizeIdx = sIdx >= 0 ? sIdx : 0;
  const scrimIdx = opts.scrim === 'light' ? 1 : 0;
  const idx = ((((photoIdx * SHARE_FONTS.length) + fontIdx) * SHARE_SIZE_KEYS.length) + sizeIdx) * SHARE_SCRIM_KEYS.length + scrimIdx;
  const mixed = (idx * SHARE_CODE_MUL + SHARE_CODE_ADD) % SHARE_CODE_MOD;
  return mixed.toString(36).padStart(2, '0');
}

/**
 * Decodes an opaque 2-character base-36 token back into strict allowlisted preset IDs.
 * Returns null for any malformed or out-of-range code.
 */
export function decodeShareCode(raw) {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toLowerCase();
  if (!/^[0-9a-z]{2}$/.test(clean)) return null;
  const mixed = parseInt(clean, 36);
  if (!Number.isInteger(mixed) || mixed < 0 || mixed >= SHARE_CODE_MOD) return null;
  const shifted = (((mixed - SHARE_CODE_ADD) % SHARE_CODE_MOD) + SHARE_CODE_MOD) % SHARE_CODE_MOD;
  const idx = (shifted * SHARE_CODE_INV) % SHARE_CODE_MOD;
  const scrimIdx = idx % SHARE_SCRIM_KEYS.length;
  const sizeIdx = Math.floor(idx / SHARE_SCRIM_KEYS.length) % SHARE_SIZE_KEYS.length;
  const fontIdx = Math.floor(idx / (SHARE_SCRIM_KEYS.length * SHARE_SIZE_KEYS.length)) % SHARE_FONTS.length;
  const photoIdx = Math.floor(idx / (SHARE_SCRIM_KEYS.length * SHARE_SIZE_KEYS.length * SHARE_FONTS.length));
  if (photoIdx < 0 || photoIdx >= SHARE_PHOTOS.length) return null;
  if (fontIdx < 0 || fontIdx >= SHARE_FONTS.length) return null;
  return {
    photoId: SHARE_PHOTOS[photoIdx].id,
    fontId: SHARE_FONTS[fontIdx].id,
    sizeId: SHARE_SIZE_KEYS[sizeIdx],
    scrim: SHARE_SCRIM_KEYS[scrimIdx]
  };
}

/**
 * Rotates evenly through ALL 12 exclusive share images, persisting the rotation cursor
 * so every share advances cleanly across the complete 12-photo set.
 */
export function nextRotatedSharePhoto(advance = true) {
  let idx = 0;
  try {
    const raw = localStorage.getItem(ROT_STORAGE_KEY);
    if (raw !== null) idx = parseInt(raw, 10) || 0;
  } catch {}
  const n = SHARE_PHOTOS.length;
  const safeIdx = ((idx % n) + n) % n;
  const photo = SHARE_PHOTOS[safeIdx];
  if (advance) {
    try {
      localStorage.setItem(ROT_STORAGE_KEY, String((safeIdx + 1) % n));
    } catch {}
  }
  return photo;
}

export function stepSharePhoto(currentId, delta = 1) {
  const n = SHARE_PHOTOS.length;
  const cur = getSharePhotoIndex(currentId);
  const next = (((cur + delta) % n) + n) % n;
  try {
    localStorage.setItem(ROT_STORAGE_KEY, String((next + 1) % n));
  } catch {}
  return SHARE_PHOTOS[next];
}

function loadShareImage(src) {
  if (imageCache.has(src)) return imageCache.get(src);
  const promise = new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => {
      imageCache.delete(src);
      reject(new Error(`Could not load share image: ${src}`));
    };
    img.src = src;
  });
  imageCache.set(src, promise);
  return promise;
}

function wrapLines(ctx, text, maxWidth) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines = [];
  let line = words[0];
  for (let i = 1; i < words.length; i++) {
    const test = `${line} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      lines.push(line);
      line = words[i];
    }
  }
  lines.push(line);
  return lines;
}

function drawCoverImage(ctx, img, w, h) {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const dstRatio = w / Math.max(1, h);
  let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
  if (imgRatio > dstRatio) {
    sw = img.naturalHeight * dstRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / dstRatio;
    sy = (img.naturalHeight - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
}

/**
 * Renders a high-resolution KJV Truth verse share image onto the supplied <canvas>,
 * ALWAYS displaying our crisp KJVTRUTH wordmark and kjvtruth.org branding.
 */
export async function renderVerseImageToCanvas(canvas, opts = {}) {
  if (!canvas) return null;
  const photo = getSharePhotoById(opts.photoId) || SHARE_PHOTOS[0];
  const fontDef = getShareFontById(opts.fontId);
  const sizeDef = getShareSizeById(opts.sizeId);
  const scrim = opts.scrim === 'light' ? 'light' : 'dark';
  const scalePct = Math.max(70, Math.min(130, Number(opts.fontScale) || 100)) / 100;
  const ref = String(opts.ref || 'John 3:16').trim();
  const verseText = String(opts.text || '').trim();
  const quoteText = verseText ? `“${verseText}”` : '';

  const w = sizeDef.width;
  const h = sizeDef.height;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Ensure the chosen self-hosted font is loaded before measuring/drawing text
  if (document.fonts && typeof document.fonts.load === 'function') {
    const fontStyle = fontDef.italic ? 'italic' : 'normal';
    try {
      await Promise.race([
        document.fonts.load(`${fontStyle} ${fontDef.weight} 54px ${fontDef.family}`),
        new Promise(r => setTimeout(r, 1200))
      ]);
    } catch {}
  }

  // 1. Background exclusive share photo (cover-cropped)
  try {
    const img = await loadShareImage(photo.file);
    drawCoverImage(ctx, img, w, h);
  } catch {
    const fallback = ctx.createLinearGradient(0, 0, w, h);
    fallback.addColorStop(0, '#1B365D');
    fallback.addColorStop(1, '#0F223A');
    ctx.fillStyle = fallback;
    ctx.fillRect(0, 0, w, h);
  }

  // 2. Refined scrim overlay for crystal-clear readability
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (scrim === 'light') {
    grad.addColorStop(0, 'rgba(252, 250, 245, 0.72)');
    grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.80)');
    grad.addColorStop(1, 'rgba(244, 242, 236, 0.86)');
  } else {
    grad.addColorStop(0, 'rgba(8, 12, 20, 0.42)');
    grad.addColorStop(0.5, 'rgba(8, 12, 20, 0.58)');
    grad.addColorStop(1, 'rgba(6, 10, 18, 0.78)');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle vignette for dark scrim
  if (scrim === 'dark') {
    const rad = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.72);
    rad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    rad.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);
  }

  const inkPrimary = scrim === 'light' ? '#17202A' : '#FFFFFF';
  const inkSecondary = scrim === 'light' ? 'rgba(23, 32, 42, 0.82)' : 'rgba(255, 255, 255, 0.88)';
  const inkSubtle = scrim === 'light' ? 'rgba(23, 32, 42, 0.34)' : 'rgba(255, 255, 255, 0.34)';
  const shadowColor = scrim === 'light' ? 'rgba(255, 255, 255, 0.45)' : 'rgba(0, 0, 0, 0.52)';

  // 3. Minimal fine architectural frame
  const inset = Math.round(Math.min(w, h) * 0.044);
  ctx.save();
  ctx.strokeStyle = inkSubtle;
  ctx.lineWidth = 2;
  ctx.strokeRect(inset, inset, w - inset * 2, h - inset * 2);
  ctx.restore();

  // 4. Auto-fit KJV verse typography in the safe center zone
  const padX = Math.round(w * 0.11);
  const maxTextW = w - padX * 2;
  const topSafe = Math.round(h * 0.12);
  const botBrandH = Math.round(h * 0.17);
  const availH = h - topSafe - botBrandH;

  const isWide = sizeDef.id === 'wide';
  const baseFontSize = Math.round((isWide ? 44 : 58) * fontDef.sizeMult * scalePct);
  const minFontSize = Math.round((isWide ? 24 : 28) * fontDef.sizeMult);
  const fontStyle = fontDef.italic ? 'italic' : 'normal';

  let fontSize = baseFontSize;
  let lines = [];
  let lineH = 0;
  let refFontSize = isWide ? 24 : 30;
  let blockH = 0;

  while (fontSize >= minFontSize) {
    ctx.font = `${fontStyle} ${fontDef.weight} ${fontSize}px ${fontDef.family}`;
    lines = wrapLines(ctx, quoteText, maxTextW);
    lineH = Math.round(fontSize * 1.34);
    refFontSize = Math.max(20, Math.min(isWide ? 26 : 34, Math.round(fontSize * 0.54)));
    blockH = lines.length * lineH + 30 + refFontSize;
    if (blockH <= availH) break;
    fontSize -= 2;
  }

  const startY = Math.round(topSafe + Math.max(0, (availH - blockH) / 2));

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = inkPrimary;
  ctx.shadowColor = shadowColor;
  ctx.shadowBlur = scrim === 'light' ? 2 : 12;
  ctx.shadowOffsetY = scrim === 'light' ? 0 : 2;
  ctx.font = `${fontStyle} ${fontDef.weight} ${fontSize}px ${fontDef.family}`;

  let y = startY;
  for (const ln of lines) {
    ctx.fillText(ln, w / 2, y);
    y += lineH;
  }

  // Divider accent rule between verse and reference
  const ruleW = Math.round(Math.min(120, w * 0.12));
  ctx.shadowBlur = 0;
  ctx.fillStyle = inkSubtle;
  ctx.fillRect(Math.round((w - ruleW) / 2), y + 10, ruleW, 2);

  // Verse reference (KJV)
  ctx.fillStyle = inkSecondary;
  ctx.font = `600 ${refFontSize}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillText(`${ref}  \u2022  KJV`, w / 2, y + 24);
  ctx.restore();

  // 5. ALWAYS draw the crisp KJVTRUTH wordmark + kjvtruth.org vertically centered
  //    between the end of the shared verse block and the bottom architectural frame line
  const wmSize = isWide ? 28 : 34;
  const subSize = isWide ? 18 : 22;
  const subOffset = Math.round(wmSize * 0.92);
  const verseBlockBottomY = y + 24 + refFontSize;
  const frameBottomY = h - inset;
  const gapMidY = (verseBlockBottomY + frameBottomY) / 2;
  const brandCenterOffset = (subOffset + (subSize - wmSize) * 0.5) / 2;
  const minWmY = verseBlockBottomY + Math.round(wmSize * 0.5) + 12;
  const maxWmY = frameBottomY - subOffset - Math.round(subSize * 0.5) - 10;
  const wmY = Math.max(minWmY, Math.min(maxWmY, Math.round(gapMidY - brandCenterOffset)));

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Draw crisp tracked KJVTRUTH wordmark
  ctx.font = `700 ${wmSize}px "Segoe UI", system-ui, sans-serif`;
  const chars = 'KJVTRUTH'.split('');
  const tracking = isWide ? 5 : 7;
  const charWidths = chars.map(c => ctx.measureText(c).width);
  const wmWidth = charWidths.reduce((a, b) => a + b, 0) + tracking * (chars.length - 1);
  const flankGap = 20;
  const flankLen = Math.min(72, Math.max(24, (w - inset * 2 - wmWidth - flankGap * 2) * 0.18));

  ctx.fillStyle = inkSubtle;
  ctx.fillRect(w / 2 - wmWidth / 2 - flankGap - flankLen, wmY - 1, flankLen, 2);
  ctx.fillRect(w / 2 + wmWidth / 2 + flankGap, wmY - 1, flankLen, 2);

  ctx.fillStyle = inkPrimary;
  ctx.shadowColor = shadowColor;
  ctx.shadowBlur = scrim === 'light' ? 0 : 8;
  ctx.textAlign = 'left';
  let cx = w / 2 - wmWidth / 2;
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cx, wmY);
    cx += charWidths[i] + tracking;
  }

  ctx.textAlign = 'center';
  ctx.shadowBlur = 0;
  ctx.fillStyle = inkSecondary;
  ctx.font = `500 ${subSize}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillText('kjvtruth.org', w / 2, wmY + subOffset);
  ctx.restore();

  return { photo, font: fontDef, size: sizeDef, scrim };
}

export function canvasToPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    if (!canvas || typeof canvas.toBlob !== 'function') {
      reject(new Error('Canvas export is not supported in this browser.'));
      return;
    }
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode verse image.'));
    }, 'image/png');
  });
}

export async function canvasToPngFile(canvas, ref = 'verse') {
  const blob = await canvasToPngBlob(canvas);
  const slug = String(ref || 'verse').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const filename = `kjvtruth-${slug || 'verse'}.png`;
  return { blob, filename, file: new File([blob], filename, { type: 'image/png' }) };
}

export async function downloadCanvasPng(canvas, ref = 'verse') {
  const { blob, filename } = await canvasToPngFile(canvas, ref);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return filename;
}

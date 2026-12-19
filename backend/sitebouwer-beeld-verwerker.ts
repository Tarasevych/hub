// SITEBOUWER-008 — чистий процесор пікселів Image-Proxy (0 €, лише TypeScript + node:zlib).
// Декодує PNG (1/2/3/4 канали, PLTE, tRNS, фільтри 0..4, Adam7), нестиснутий BMP, базовий JPEG (SOF0/SOF1 + IDCT)
// та WebP VP8L; виконує розумне кадрування навколо focalPoint, ресайз (area-averaging / bilinear), правки Фотостудії,
// 3-прохідне розмиття LQIP та кодує у бінарний WebP (RIFF/WEBPVP8L) або RGBA PNG.

import { deflateSync, inflateSync } from 'node:zlib';
import {
  normaliseerFocalPoint,
  normaliseerFotoBewerkingSpec,
  type FocalPoint,
  type FotoBewerkingSpec,
} from '../shared/sitebouwer-fotostudio-en-geo';

const MAX_BRON_DIM = 8192;
const MAX_BRON_PIXELS = 25_000_000;
const MAX_DOEL_DIM = 2400;

export interface AfbeeldingPixels {
  width: number;
  height: number;
  rgba: Uint8Array;
}

export interface BeeldBewerkingUitbreiding extends Partial<FotoBewerkingSpec> {
  sepia?: boolean;
  zwartWit?: boolean;
  vervaging?: number;
}

export interface BeeldVerwerkOpties {
  doelBreedte: number;
  doelHoogte: number;
  focusX?: number;
  focusY?: number;
  kwaliteit?: number;
  formaat?: 'webp' | 'png';
  lqip?: boolean;
  bewerkingen?: BeeldBewerkingUitbreiding | null;
}

export interface VerwerktBeeldResultaat {
  bytes: Buffer;
  mimeType: 'image/webp' | 'image/png';
  width: number;
  height: number;
}

const clampByte = (v: number): number => (v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v));
const clampInt = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);

function u16Be(b: Uint8Array, off: number): number {
  return (b[off] << 8) | b[off + 1];
}

function u32Be(b: Uint8Array, off: number): number {
  return ((b[off] << 24) | (b[off + 1] << 16) | (b[off + 2] << 8) | b[off + 3]) >>> 0;
}

function u16Le(b: Uint8Array, off: number): number {
  return b[off] | (b[off + 1] << 8);
}

function u32Le(b: Uint8Array, off: number): number {
  return (b[off] | (b[off + 1] << 8) | (b[off + 2] << 16) | (b[off + 3] << 24)) >>> 0;
}

function i32Le(b: Uint8Array, off: number): number {
  return b[off] | (b[off + 1] << 8) | (b[off + 2] << 16) | (b[off + 3] << 24);
}

// ---------------------------------------------------------------------------
// 1. Декодери: PNG, BMP, JPEG (SOF0/SOF1), WebP (VP8L)
// ---------------------------------------------------------------------------

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function unfilterPngSubimage(
  raw: Uint8Array,
  offset: number,
  w: number,
  h: number,
  bppBits: number,
): { nextOffset: number; pixels: Uint8Array } | null {
  const rowDataBytes = Math.ceil((w * bppBits) / 8);
  const filterStep = Math.max(1, Math.ceil(bppBits / 8));
  const out = new Uint8Array(h * rowDataBytes);
  let pos = offset;
  for (let y = 0; y < h; y += 1) {
    if (pos + 1 + rowDataBytes > raw.length) return null;
    const filterType = raw[pos];
    pos += 1;
    const rowOff = y * rowDataBytes;
    const prevOff = (y - 1) * rowDataBytes;
    for (let x = 0; x < rowDataBytes; x += 1) {
      const xVal = raw[pos + x];
      const a = x >= filterStep ? out[rowOff + x - filterStep] : 0;
      const b = y > 0 ? out[prevOff + x] : 0;
      const c = y > 0 && x >= filterStep ? out[prevOff + x - filterStep] : 0;
      let recon = xVal;
      if (filterType === 1) recon = (xVal + a) & 0xff;
      else if (filterType === 2) recon = (xVal + b) & 0xff;
      else if (filterType === 3) recon = (xVal + ((a + b) >> 1)) & 0xff;
      else if (filterType === 4) recon = (xVal + paethPredictor(a, b, c)) & 0xff;
      else if (filterType !== 0) return null;
      out[rowOff + x] = recon;
    }
    pos += rowDataBytes;
  }
  return { nextOffset: pos, pixels: out };
}

function decodePng(bytes: Uint8Array): AfbeeldingPixels | null {
  if (bytes.length < 33) return null;
  if (
    bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47
    || bytes[4] !== 0x0d || bytes[5] !== 0x0a || bytes[6] !== 0x1a || bytes[7] !== 0x0a
  ) {
    return null;
  }

  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let ihdrGezien = false;
  let plte: Uint8Array | null = null;
  let trns: Uint8Array | null = null;
  const idatChunks: Uint8Array[] = [];

  while (pos + 12 <= bytes.length) {
    const chunkLen = u32Be(bytes, pos);
    const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
    const dataStart = pos + 8;
    const dataEnd = dataStart + chunkLen;
    if (dataEnd + 4 > bytes.length) return null;

    if (type === 'IHDR') {
      if (chunkLen < 13) return null;
      width = u32Be(bytes, dataStart);
      height = u32Be(bytes, dataStart + 4);
      bitDepth = bytes[dataStart + 8];
      colorType = bytes[dataStart + 9];
      const compression = bytes[dataStart + 10];
      const filter = bytes[dataStart + 11];
      interlace = bytes[dataStart + 12];
      if (
        width <= 0 || height <= 0
        || width > MAX_BRON_DIM || height > MAX_BRON_DIM
        || width * height > MAX_BRON_PIXELS
        || compression !== 0 || filter !== 0 || (interlace !== 0 && interlace !== 1)
      ) {
        return null;
      }
      const validDepth =
        (colorType === 0 && [1, 2, 4, 8, 16].includes(bitDepth))
        || (colorType === 2 && [8, 16].includes(bitDepth))
        || (colorType === 3 && [1, 2, 4, 8].includes(bitDepth))
        || (colorType === 4 && [8, 16].includes(bitDepth))
        || (colorType === 6 && [8, 16].includes(bitDepth));
      if (!validDepth) return null;
      ihdrGezien = true;
    } else if (type === 'PLTE') {
      plte = bytes.subarray(dataStart, dataEnd);
    } else if (type === 'tRNS') {
      trns = bytes.subarray(dataStart, dataEnd);
    } else if (type === 'IDAT') {
      idatChunks.push(bytes.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    pos = dataEnd + 4;
  }

  if (!ihdrGezien || !idatChunks.length) return null;
  let raw: Uint8Array;
  try {
    raw = inflateSync(Buffer.concat(idatChunks));
  } catch {
    return null;
  }

  const channels = colorType === 0 || colorType === 3 ? 1 : colorType === 4 ? 2 : colorType === 2 ? 3 : 4;
  const bppBits = channels * bitDepth;
  const rgba = new Uint8Array(width * height * 4);

  const trnsGray = colorType === 0 && trns && trns.length >= 2 ? u16Be(trns, 0) : -1;
  const trnsRgbR = colorType === 2 && trns && trns.length >= 6 ? u16Be(trns, 0) : -1;
  const trnsRgbG = colorType === 2 && trns && trns.length >= 6 ? u16Be(trns, 2) : -1;
  const trnsRgbB = colorType === 2 && trns && trns.length >= 6 ? u16Be(trns, 4) : -1;
  const scaleMax = (1 << bitDepth) - 1;

  const sampleLezen = (buf: Uint8Array, rowByteOff: number, col: number, ch: number): number => {
    const bitOff = (col * channels + ch) * bitDepth;
    if (bitDepth === 8) return buf[rowByteOff + (bitOff >> 3)];
    if (bitDepth === 16) {
      const o = rowByteOff + (bitOff >> 3);
      return u16Be(buf, o);
    }
    const byteVal = buf[rowByteOff + (bitOff >> 3)];
    const shift = 8 - bitDepth - (bitOff & 7);
    return (byteVal >> shift) & scaleMax;
  };

  const schrijfPixel = (buf: Uint8Array, rowByteOff: number, col: number, dstIdx: number): void => {
    const o = dstIdx * 4;
    if (colorType === 6) {
      const div = bitDepth === 16 ? 257 : 1;
      rgba[o] = Math.round(sampleLezen(buf, rowByteOff, col, 0) / div);
      rgba[o + 1] = Math.round(sampleLezen(buf, rowByteOff, col, 1) / div);
      rgba[o + 2] = Math.round(sampleLezen(buf, rowByteOff, col, 2) / div);
      rgba[o + 3] = Math.round(sampleLezen(buf, rowByteOff, col, 3) / div);
    } else if (colorType === 2) {
      const rRaw = sampleLezen(buf, rowByteOff, col, 0);
      const gRaw = sampleLezen(buf, rowByteOff, col, 1);
      const bRaw = sampleLezen(buf, rowByteOff, col, 2);
      const div = bitDepth === 16 ? 257 : 1;
      rgba[o] = Math.round(rRaw / div);
      rgba[o + 1] = Math.round(gRaw / div);
      rgba[o + 2] = Math.round(bRaw / div);
      rgba[o + 3] = rRaw === trnsRgbR && gRaw === trnsRgbG && bRaw === trnsRgbB ? 0 : 255;
    } else if (colorType === 3) {
      const idx = sampleLezen(buf, rowByteOff, col, 0);
      if (plte && idx * 3 + 2 < plte.length) {
        rgba[o] = plte[idx * 3];
        rgba[o + 1] = plte[idx * 3 + 1];
        rgba[o + 2] = plte[idx * 3 + 2];
      }
      rgba[o + 3] = trns && idx < trns.length ? trns[idx] : 255;
    } else if (colorType === 0) {
      const vRaw = sampleLezen(buf, rowByteOff, col, 0);
      const g = bitDepth === 16 ? Math.round(vRaw / 257) : Math.round((vRaw * 255) / scaleMax);
      rgba[o] = g;
      rgba[o + 1] = g;
      rgba[o + 2] = g;
      rgba[o + 3] = vRaw === trnsGray ? 0 : 255;
    } else if (colorType === 4) {
      const div = bitDepth === 16 ? 257 : 1;
      const g = Math.round(sampleLezen(buf, rowByteOff, col, 0) / div);
      const a = Math.round(sampleLezen(buf, rowByteOff, col, 1) / div);
      rgba[o] = g;
      rgba[o + 1] = g;
      rgba[o + 2] = g;
      rgba[o + 3] = a;
    }
  };

  if (interlace === 0) {
    const res = unfilterPngSubimage(raw, 0, width, height, bppBits);
    if (!res) return null;
    const rowBytes = Math.ceil((width * bppBits) / 8);
    for (let y = 0; y < height; y += 1) {
      const rowOff = y * rowBytes;
      for (let x = 0; x < width; x += 1) {
        schrijfPixel(res.pixels, rowOff, x, y * width + x);
      }
    }
  } else {
    const startRow = [0, 0, 4, 0, 2, 0, 1];
    const stepRow = [8, 8, 8, 4, 4, 2, 2];
    const startCol = [0, 4, 0, 2, 0, 1, 0];
    const stepCol = [8, 8, 4, 4, 2, 2, 1];
    let offset = 0;
    for (let pass = 0; pass < 7; pass += 1) {
      const pw = Math.ceil((width - startCol[pass]) / stepCol[pass]);
      const ph = Math.ceil((height - startRow[pass]) / stepRow[pass]);
      if (pw <= 0 || ph <= 0) continue;
      const res = unfilterPngSubimage(raw, offset, pw, ph, bppBits);
      if (!res) return null;
      offset = res.nextOffset;
      const rowBytes = Math.ceil((pw * bppBits) / 8);
      for (let py = 0; py < ph; py += 1) {
        const dstY = startRow[pass] + py * stepRow[pass];
        const rowOff = py * rowBytes;
        for (let px = 0; px < pw; px += 1) {
          const dstX = startCol[pass] + px * stepCol[pass];
          schrijfPixel(res.pixels, rowOff, px, dstY * width + dstX);
        }
      }
    }
  }

  return { width, height, rgba };
}

function bitMaskShiftAndScale(mask: number): { shift: number; max: number } {
  if (!mask) return { shift: 0, max: 255 };
  let shift = 0;
  let m = mask >>> 0;
  while ((m & 1) === 0 && shift < 32) {
    m >>>= 1;
    shift += 1;
  }
  return { shift, max: m || 255 };
}

function decodeBmp(bytes: Uint8Array): AfbeeldingPixels | null {
  if (bytes.length < 54 || bytes[0] !== 0x42 || bytes[1] !== 0x4d) return null;
  const dataOff = u32Le(bytes, 10);
  const dibSize = u32Le(bytes, 14);
  if (dibSize < 40 || dataOff >= bytes.length) return null;
  const width = i32Le(bytes, 18);
  const rawHeight = i32Le(bytes, 22);
  const topDown = rawHeight < 0;
  const height = Math.abs(rawHeight);
  const planes = u16Le(bytes, 26);
  const bpp = u16Le(bytes, 28);
  const compression = u32Le(bytes, 30);
  if (
    width <= 0 || height <= 0
    || width > MAX_BRON_DIM || height > MAX_BRON_DIM
    || width * height > MAX_BRON_PIXELS
    || planes !== 1
    || (compression !== 0 && compression !== 3)
    || ![8, 24, 32].includes(bpp)
  ) {
    return null;
  }

  let rMask = 0x00ff0000;
  let gMask = 0x0000ff00;
  let bMask = 0x000000ff;
  let aMask = bpp === 32 && compression === 0 ? 0xff000000 : 0;
  if (compression === 3 && dibSize >= 52 && bytes.length >= 14 + 52) {
    rMask = u32Le(bytes, 54);
    gMask = u32Le(bytes, 58);
    bMask = u32Le(bytes, 62);
    aMask = dibSize >= 56 && bytes.length >= 70 ? u32Le(bytes, 66) : 0;
  }
  const rMs = bitMaskShiftAndScale(rMask);
  const gMs = bitMaskShiftAndScale(gMask);
  const bMs = bitMaskShiftAndScale(bMask);
  const aMs = bitMaskShiftAndScale(aMask);

  const rowStride = Math.floor((bpp * width + 31) / 32) * 4;
  if (dataOff + rowStride * height > bytes.length) return null;
  const palOff = 14 + dibSize;
  const rgba = new Uint8Array(width * height * 4);

  for (let y = 0; y < height; y += 1) {
    const srcY = topDown ? y : height - 1 - y;
    const rowPos = dataOff + srcY * rowStride;
    for (let x = 0; x < width; x += 1) {
      const dst = (y * width + x) * 4;
      if (bpp === 24) {
        const p = rowPos + x * 3;
        rgba[dst] = bytes[p + 2];
        rgba[dst + 1] = bytes[p + 1];
        rgba[dst + 2] = bytes[p];
        rgba[dst + 3] = 255;
      } else if (bpp === 32) {
        const px = u32Le(bytes, rowPos + x * 4);
        rgba[dst] = Math.round((((px & rMask) >>> rMs.shift) * 255) / rMs.max);
        rgba[dst + 1] = Math.round((((px & gMask) >>> gMs.shift) * 255) / gMs.max);
        rgba[dst + 2] = Math.round((((px & bMask) >>> bMs.shift) * 255) / bMs.max);
        rgba[dst + 3] = aMask ? Math.round((((px & aMask) >>> aMs.shift) * 255) / aMs.max) : 255;
      } else if (bpp === 8) {
        const idx = bytes[rowPos + x];
        const po = palOff + idx * 4;
        if (po + 3 < dataOff) {
          rgba[dst] = bytes[po + 2];
          rgba[dst + 1] = bytes[po + 1];
          rgba[dst + 2] = bytes[po];
        }
        rgba[dst + 3] = 255;
      }
    }
  }
  return { width, height, rgba };
}

// --- JPEG baseline/sequential (SOF0 / SOF1) ---
const JPEG_ZIGZAG = [
  0, 1, 8, 16, 9, 2, 3, 10,
  17, 24, 32, 25, 18, 11, 4, 5,
  12, 19, 26, 33, 40, 48, 41, 34,
  27, 20, 13, 6, 7, 14, 21, 28,
  35, 42, 49, 56, 57, 50, 43, 36,
  29, 22, 15, 23, 30, 37, 44, 51,
  58, 59, 52, 45, 38, 31, 39, 46,
  53, 60, 61, 54, 47, 55, 62, 63,
];

const IDCT_COS: Float64Array = (() => {
  const t = new Float64Array(64);
  for (let u = 0; u < 8; u += 1) {
    const cu = u === 0 ? 1 / Math.SQRT2 : 1;
    for (let x = 0; x < 8; x += 1) {
      t[u * 8 + x] = 0.5 * cu * Math.cos(((2 * x + 1) * u * Math.PI) / 16);
    }
  }
  return t;
})();

interface JpegHuffTable {
  minCode: Int32Array;
  maxCode: Int32Array;
  valPtr: Int32Array;
  vals: Uint8Array;
}

function buildJpegHuffTable(counts: Uint8Array, vals: Uint8Array): JpegHuffTable {
  const minCode = new Int32Array(17);
  const maxCode = new Int32Array(17).fill(-1);
  const valPtr = new Int32Array(17);
  let code = 0;
  let k = 0;
  for (let len = 1; len <= 16; len += 1) {
    const c = counts[len - 1];
    if (c > 0) {
      valPtr[len] = k;
      minCode[len] = code;
      code += c;
      maxCode[len] = code - 1;
      k += c;
    }
    code <<= 1;
  }
  return { minCode, maxCode, valPtr, vals };
}

function decodeJpeg(bytes: Uint8Array): AfbeeldingPixels | null {
  if (bytes.length < 16 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;

  let pos = 2;
  const qTables: (Uint16Array | null)[] = [null, null, null, null];
  const dcTables: (JpegHuffTable | null)[] = [null, null, null, null];
  const acTables: (JpegHuffTable | null)[] = [null, null, null, null];
  let restartInterval = 0;
  let adobeTransform = -1;
  let width = 0;
  let height = 0;
  let comps: Array<{ id: number; h: number; v: number; qId: number; dcId: number; acId: number }> = [];
  let maxH = 1;
  let maxV = 1;

  while (pos < bytes.length) {
    while (pos < bytes.length && bytes[pos] !== 0xff) pos += 1;
    while (pos < bytes.length && bytes[pos] === 0xff) pos += 1;
    if (pos >= bytes.length) break;
    const marker = bytes[pos];
    pos += 1;

    if (marker === 0xd9) break; // EOI
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
    if (pos + 2 > bytes.length) return null;
    const segLen = u16Be(bytes, pos);
    if (segLen < 2 || pos + segLen > bytes.length) return null;
    const segStart = pos + 2;
    const segEnd = pos + segLen;

    if (marker === 0xc2 || (marker >= 0xc3 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xcc)) {
      return null; // Progressive, arithmetic або lossless JPEG — безпечний fallback
    }
    if (marker === 0xcc) return null;

    if (marker === 0xc0 || marker === 0xc1) {
      if (segLen < 8) return null;
      const precision = bytes[segStart];
      height = u16Be(bytes, segStart + 1);
      width = u16Be(bytes, segStart + 3);
      const numComps = bytes[segStart + 5];
      if (
        precision !== 8 || width <= 0 || height <= 0
        || width > MAX_BRON_DIM || height > MAX_BRON_DIM
        || width * height > MAX_BRON_PIXELS
        || (numComps !== 1 && numComps !== 3)
        || segStart + 6 + numComps * 3 > segEnd
      ) {
        return null;
      }
      comps = [];
      maxH = 1;
      maxV = 1;
      for (let i = 0; i < numComps; i += 1) {
        const o = segStart + 6 + i * 3;
        const id = bytes[o];
        const hv = bytes[o + 1];
        const h = (hv >> 4) & 0x0f;
        const v = hv & 0x0f;
        const qId = bytes[o + 2] & 0x03;
        if (h <= 0 || v <= 0 || h > 4 || v > 4) return null;
        if (h > maxH) maxH = h;
        if (v > maxV) maxV = v;
        comps.push({ id, h, v, qId, dcId: 0, acId: 0 });
      }
    } else if (marker === 0xdb) {
      let p = segStart;
      while (p < segEnd) {
        const pqTq = bytes[p];
        p += 1;
        const pq = (pqTq >> 4) & 0x0f;
        const tq = pqTq & 0x0f;
        if (tq > 3 || pq > 1) return null;
        const elemBytes = pq === 0 ? 1 : 2;
        if (p + 64 * elemBytes > segEnd) return null;
        const tbl = new Uint16Array(64);
        for (let i = 0; i < 64; i += 1) {
          tbl[i] = pq === 0 ? bytes[p + i] : u16Be(bytes, p + i * 2);
        }
        qTables[tq] = tbl;
        p += 64 * elemBytes;
      }
    } else if (marker === 0xc4) {
      let p = segStart;
      while (p < segEnd) {
        if (p + 17 > segEnd) return null;
        const tcTh = bytes[p];
        p += 1;
        const tc = (tcTh >> 4) & 0x0f;
        const th = tcTh & 0x0f;
        if (th > 3 || tc > 1) return null;
        const counts = bytes.subarray(p, p + 16);
        p += 16;
        let tot = 0;
        for (let i = 0; i < 16; i += 1) tot += counts[i];
        if (p + tot > segEnd) return null;
        const vals = bytes.subarray(p, p + tot);
        p += tot;
        const tbl = buildJpegHuffTable(counts, vals);
        if (tc === 0) dcTables[th] = tbl;
        else acTables[th] = tbl;
      }
    } else if (marker === 0xdd) {
      if (segLen >= 4) restartInterval = u16Be(bytes, segStart);
    } else if (marker === 0xee) {
      if (
        segLen >= 14
        && bytes[segStart] === 0x41 && bytes[segStart + 1] === 0x64
        && bytes[segStart + 2] === 0x6f && bytes[segStart + 3] === 0x62
        && bytes[segStart + 4] === 0x65
      ) {
        adobeTransform = bytes[segStart + 11];
      }
    } else if (marker === 0xda) {
      if (!width || !height || !comps.length || segLen < 6) return null;
      const scanComps = bytes[segStart];
      if (scanComps !== comps.length || segStart + 1 + scanComps * 2 + 3 > segEnd) return null;
      for (let i = 0; i < scanComps; i += 1) {
        const cid = bytes[segStart + 1 + i * 2];
        const tdTa = bytes[segStart + 2 + i * 2];
        const comp = comps.find((c) => c.id === cid);
        if (!comp) return null;
        comp.dcId = (tdTa >> 4) & 0x03;
        comp.acId = tdTa & 0x03;
      }
      pos = segEnd;
      break;
    }
    pos = segEnd;
  }

  if (!width || !height || !comps.length) return null;
  for (const c of comps) {
    if (!qTables[c.qId] || !dcTables[c.dcId] || !acTables[c.acId]) return null;
  }

  let bitBuf = 0;
  let bitCount = 0;
  let scanPos = pos;
  let eoiBereikt = false;

  const leesScanByte = (): number => {
    if (eoiBereikt || scanPos >= bytes.length) return 0;
    const b = bytes[scanPos];
    scanPos += 1;
    if (b === 0xff && scanPos < bytes.length) {
      const next = bytes[scanPos];
      if (next === 0x00) {
        scanPos += 1;
        return 0xff;
      }
      if (next >= 0xd0 && next <= 0xd7) {
        scanPos += 1;
        return leesScanByte();
      }
      eoiBereikt = true;
      return 0;
    }
    return b;
  };

  const leesBit = (): number => {
    if (bitCount === 0) {
      bitBuf = leesScanByte();
      bitCount = 8;
    }
    bitCount -= 1;
    return (bitBuf >> bitCount) & 1;
  };

  const leesBits = (n: number): number => {
    let v = 0;
    for (let i = 0; i < n; i += 1) v = (v << 1) | leesBit();
    return v;
  };

  const huffDecode = (t: JpegHuffTable): number => {
    let code = 0;
    for (let len = 1; len <= 16; len += 1) {
      code = (code << 1) | leesBit();
      if (t.maxCode[len] >= 0 && code <= t.maxCode[len]) {
        const idx = t.valPtr[len] + (code - t.minCode[len]);
        return idx < t.vals.length ? t.vals[idx] : 0;
      }
    }
    return 0;
  };

  const receiveExtend = (len: number): number => {
    if (len === 0) return 0;
    const v = leesBits(len);
    const thresh = 1 << (len - 1);
    return v < thresh ? v - (1 << len) + 1 : v;
  };

  const mcuW = maxH * 8;
  const mcuH = maxV * 8;
  const mcuCols = Math.ceil(width / mcuW);
  const mcuRows = Math.ceil(height / mcuH);
  const dcPred = new Int32Array(comps.length);
  const zzCoeffs = new Float64Array(64);
  const tmpIdct = new Float64Array(64);
  const rgba = new Uint8Array(width * height * 4);
  const compPlanes = comps.map((c) => new Uint8Array(c.h * 8 * c.v * 8));
  let mcuTeller = 0;

  const decodeBlock = (cIdx: number, outBlock: Uint8Array, blockCol: number, blockRow: number, strideW: number): void => {
    const comp = comps[cIdx];
    const dcT = dcTables[comp.dcId]!;
    const acT = acTables[comp.acId]!;
    const qt = qTables[comp.qId]!;
    zzCoeffs.fill(0);

    const s = huffDecode(dcT);
    const diff = receiveExtend(s & 0x0f);
    dcPred[cIdx] += diff;
    zzCoeffs[0] = dcPred[cIdx] * qt[0];

    let k = 1;
    while (k < 64) {
      const rs = huffDecode(acT);
      if (rs === 0) break;
      const run = (rs >> 4) & 0x0f;
      const size = rs & 0x0f;
      if (size === 0) {
        if (run !== 15) break;
        k += 16;
        continue;
      }
      k += run;
      if (k >= 64) break;
      zzCoeffs[JPEG_ZIGZAG[k]] = receiveExtend(size) * qt[k];
      k += 1;
    }

    // Роздільний 2D IDCT: спочатку рядки, потім стовпці
    for (let y = 0; y < 8; y += 1) {
      const row = y * 8;
      for (let x = 0; x < 8; x += 1) {
        let sum = 0;
        for (let u = 0; u < 8; u += 1) {
          sum += zzCoeffs[row + u] * IDCT_COS[u * 8 + x];
        }
        tmpIdct[row + x] = sum;
      }
    }
    const baseX = blockCol * 8;
    const baseY = blockRow * 8;
    for (let y = 0; y < 8; y += 1) {
      const dstOff = (baseY + y) * strideW + baseX;
      for (let x = 0; x < 8; x += 1) {
        let sum = 0;
        for (let v = 0; v < 8; v += 1) {
          sum += tmpIdct[v * 8 + x] * IDCT_COS[v * 8 + y];
        }
        outBlock[dstOff + x] = clampByte(sum + 128);
      }
    }
  };

  for (let mr = 0; mr < mcuRows; mr += 1) {
    for (let mc = 0; mc < mcuCols; mc += 1) {
      if (restartInterval > 0 && mcuTeller > 0 && mcuTeller % restartInterval === 0) {
        dcPred.fill(0);
        bitCount = 0;
        bitBuf = 0;
      }
      mcuTeller += 1;

      for (let cIdx = 0; cIdx < comps.length; cIdx += 1) {
        const comp = comps[cIdx];
        const plane = compPlanes[cIdx];
        const stride = comp.h * 8;
        for (let bv = 0; bv < comp.v; bv += 1) {
          for (let bh = 0; bh < comp.h; bh += 1) {
            decodeBlock(cIdx, plane, bh, bv, stride);
          }
        }
      }

      const mcuX0 = mc * mcuW;
      const mcuY0 = mr * mcuH;
      const limX = Math.min(mcuW, width - mcuX0);
      const limY = Math.min(mcuH, height - mcuY0);
      const isGray = comps.length === 1;
      const isRgb = comps.length === 3 && adobeTransform === 0;

      for (let ly = 0; ly < limY; ly += 1) {
        const dstRow = (mcuY0 + ly) * width + mcuX0;
        for (let lx = 0; lx < limX; lx += 1) {
          const outIdx = (dstRow + lx) * 4;
          const c0 = comps[0];
          const p0 = compPlanes[0][Math.floor((ly * c0.v) / maxV) * (c0.h * 8) + Math.floor((lx * c0.h) / maxH)];
          if (isGray) {
            rgba[outIdx] = p0;
            rgba[outIdx + 1] = p0;
            rgba[outIdx + 2] = p0;
          } else {
            const c1 = comps[1];
            const c2 = comps[2];
            const p1 = compPlanes[1][Math.floor((ly * c1.v) / maxV) * (c1.h * 8) + Math.floor((lx * c1.h) / maxH)];
            const p2 = compPlanes[2][Math.floor((ly * c2.v) / maxV) * (c2.h * 8) + Math.floor((lx * c2.h) / maxH)];
            if (isRgb) {
              rgba[outIdx] = p0;
              rgba[outIdx + 1] = p1;
              rgba[outIdx + 2] = p2;
            } else {
              const cb = p1 - 128;
              const cr = p2 - 128;
              rgba[outIdx] = clampByte(p0 + 1.402 * cr);
              rgba[outIdx + 1] = clampByte(p0 - 0.344136 * cb - 0.714136 * cr);
              rgba[outIdx + 2] = clampByte(p0 + 1.772 * cb);
            }
          }
          rgba[outIdx + 3] = 255;
        }
      }
    }
  }

  return { width, height, rgba };
}

// --- WebP VP8L (Lossless) декодер та кодувальник за RFC 9649 ---
const VP8L_CL_ORDER = [17, 18, 0, 1, 2, 3, 4, 5, 16, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
const VP8L_DIST_MAP: ReadonlyArray<[number, number]> = [
  [0, 1], [1, 0], [1, 1], [-1, 1], [0, 2], [2, 0], [1, 2], [-1, 2],
  [2, 1], [-2, 1], [2, 2], [-2, 2], [0, 3], [3, 0], [1, 3], [-1, 3],
  [3, 1], [-3, 1], [2, 3], [-2, 3], [3, 2], [-3, 2], [0, 4], [4, 0],
  [1, 4], [-1, 4], [4, 1], [-4, 1], [3, 3], [-3, 3], [2, 4], [-2, 4],
  [4, 2], [-4, 2], [0, 5], [5, 0], [1, 5], [-1, 5], [5, 1], [-5, 1],
  [3, 4], [-3, 4], [4, 3], [-4, 3], [5, 2], [-5, 2], [2, 5], [-2, 5],
  [4, 4], [-4, 4], [0, 6], [6, 0], [1, 6], [-1, 6], [6, 1], [-6, 1],
  [3, 5], [-3, 5], [5, 3], [-5, 3], [2, 6], [-2, 6], [6, 2], [-6, 2],
  [0, 7], [7, 0], [1, 7], [-1, 7], [5, 4], [-5, 4], [4, 5], [-4, 5],
  [7, 1], [-7, 1], [6, 3], [-6, 3], [3, 6], [-3, 6], [7, 2], [-7, 2],
  [2, 7], [-2, 7], [5, 5], [-5, 5], [6, 4], [-6, 4], [4, 6], [-4, 6],
  [7, 3], [-7, 3], [3, 7], [-3, 7], [0, 8], [8, 0], [1, 8], [-1, 8],
  [8, 1], [-8, 1], [7, 4], [-7, 4], [4, 7], [-4, 7], [6, 5], [-6, 5],
  [5, 6], [-5, 6], [8, 2], [-8, 2], [2, 8], [-2, 8], [7, 5], [-7, 5],
  [5, 7], [-5, 7], [8, 3], [-8, 3], [3, 8], [-3, 8], [6, 6], [-6, 6],
];

class Vp8lBitReader {
  private bitPos = 0;
  constructor(private readonly data: Uint8Array) {}

  readBits(n: number): number {
    let val = 0;
    for (let i = 0; i < n; i += 1) {
      const byteIdx = this.bitPos >> 3;
      if (byteIdx >= this.data.length) return val;
      const bit = (this.data[byteIdx] >> (this.bitPos & 7)) & 1;
      val |= bit << i;
      this.bitPos += 1;
    }
    return val >>> 0;
  }

  hasMore(): boolean {
    return (this.bitPos >> 3) < this.data.length;
  }
}

interface HuffNode {
  sym: number; // >= 0 для листка, -1 для внутрішнього вузла
  left: HuffNode | null;
  right: HuffNode | null;
}

function buildHuffTreeFromLengths(lengths: Int32Array): HuffNode | null {
  let maxLen = 0;
  const nonZero: number[] = [];
  for (let s = 0; s < lengths.length; s += 1) {
    if (lengths[s] > 0) {
      if (lengths[s] > maxLen) maxLen = lengths[s];
      nonZero.push(s);
    }
  }
  if (nonZero.length === 0) return null;
  if (nonZero.length === 1) return { sym: nonZero[0], left: null, right: null };

  const blCount = new Int32Array(maxLen + 1);
  for (const s of nonZero) blCount[lengths[s]] += 1;
  const nextCode = new Int32Array(maxLen + 1);
  let code = 0;
  for (let bits = 1; bits <= maxLen; bits += 1) {
    code = (code + blCount[bits - 1]) << 1;
    nextCode[bits] = code;
  }

  const root: HuffNode = { sym: -1, left: null, right: null };
  for (const s of nonZero) {
    const len = lengths[s];
    const c = nextCode[len];
    nextCode[len] += 1;
    let cur = root;
    for (let b = len - 1; b >= 0; b -= 1) {
      const bit = (c >> b) & 1;
      if (bit === 0) {
        if (!cur.left) cur.left = { sym: -1, left: null, right: null };
        cur = cur.left;
      } else {
        if (!cur.right) cur.right = { sym: -1, left: null, right: null };
        cur = cur.right;
      }
    }
    cur.sym = s;
  }
  return root;
}

function readVp8lSymbol(br: Vp8lBitReader, tree: HuffNode): number {
  let cur: HuffNode | null = tree;
  while (cur && cur.sym < 0) {
    const bit = br.readBits(1);
    cur = bit === 0 ? cur.left : cur.right;
  }
  return cur ? cur.sym : 0;
}

function readVp8lPrefixCode(br: Vp8lBitReader, alphabetSize: number): HuffNode | null {
  const isSimple = br.readBits(1);
  if (isSimple === 1) {
    const numMinus1 = br.readBits(1);
    const is8Bit = br.readBits(1);
    const sym0 = br.readBits(is8Bit ? 8 : 1);
    if (numMinus1 === 0) return { sym: sym0, left: null, right: null };
    const sym1 = br.readBits(8);
    return {
      sym: -1,
      left: { sym: sym0, left: null, right: null },
      right: { sym: sym1, left: null, right: null },
    };
  }

  const numCodeLengths = 4 + br.readBits(4);
  if (numCodeLengths > 19) return null;
  const clLengths = new Int32Array(19);
  for (let i = 0; i < numCodeLengths; i += 1) {
    clLengths[VP8L_CL_ORDER[i]] = br.readBits(3);
  }
  const clTree = buildHuffTreeFromLengths(clLengths);
  if (!clTree) return null;

  let maxSymbol = alphabetSize;
  if (br.readBits(1) === 1) {
    const lengthNBits = 2 + 2 * br.readBits(3);
    maxSymbol = 2 + br.readBits(lengthNBits);
    if (maxSymbol > alphabetSize) return null;
  }

  const codeLengths = new Int32Array(alphabetSize);
  let prevLen = 8;
  let sym = 0;
  let remaining = maxSymbol;
  while (sym < alphabetSize && remaining > 0) {
    const code = readVp8lSymbol(br, clTree);
    remaining -= 1;
    if (code < 16) {
      codeLengths[sym] = code;
      sym += 1;
      if (code !== 0) prevLen = code;
    } else if (code === 16) {
      const rep = 3 + br.readBits(2);
      for (let j = 0; j < rep && sym < alphabetSize; j += 1) {
        codeLengths[sym] = prevLen;
        sym += 1;
      }
    } else if (code === 17) {
      const rep = 3 + br.readBits(3);
      sym += rep;
    } else if (code === 18) {
      const rep = 11 + br.readBits(7);
      sym += rep;
    }
  }
  return buildHuffTreeFromLengths(codeLengths);
}

function readVp8lPrefixCodeLength(br: Vp8lBitReader, sym: number): number {
  if (sym < 4) return sym + 1;
  const extraBits = (sym - 2) >> 1;
  const offset = (2 + (sym & 1)) << extraBits;
  return offset + br.readBits(extraBits) + 1;
}

function vp8lClampAddHalf(a: number, b: number): number {
  const c = a + ((a - b) >> 1);
  return c < 0 ? 0 : c > 255 ? 255 : c;
}

function vp8lSelect(a: number, b: number, c: number): number {
  const pA = b - c;
  const pB = a - c;
  const pAB = pA + pB;
  const distA = Math.abs(pA);
  const distB = Math.abs(pB);
  const distC = Math.abs(pAB);
  return distA <= distB && distA <= distC ? a : distB <= distC ? b : c;
}

function decodeVp8lImageData(
  br: Vp8lBitReader,
  w: number,
  h: number,
  topLevel: boolean,
): Uint32Array | null {
  interface Vp8lTransform {
    type: number;
    bits: number;
    w: number;
    h: number;
    data: Uint32Array;
  }

  const transforms: Vp8lTransform[] = [];
  let curW = w;
  if (topLevel) {
    while (br.readBits(1) === 1) {
      const type = br.readBits(2);
      if (type === 0 || type === 1) {
        const sizeBits = br.readBits(3) + 2;
        const tw = Math.ceil(curW / (1 << sizeBits));
        const th = Math.ceil(h / (1 << sizeBits));
        const data = decodeVp8lImageData(br, tw, th, false);
        if (!data) return null;
        transforms.push({ type, bits: sizeBits, w: tw, h: th, data });
      } else if (type === 2) {
        transforms.push({ type, bits: 0, w: 0, h: 0, data: new Uint32Array(0) });
      } else if (type === 3) {
        const numColors = br.readBits(8) + 1;
        const pal = decodeVp8lImageData(br, numColors, 1, false);
        if (!pal) return null;
        // Перетворення кольорової палітри зберігається як дельти
        for (let i = 1; i < pal.length; i += 1) {
          const prev = pal[i - 1];
          const cur = pal[i];
          const a = ((prev >>> 24) + (cur >>> 24)) & 0xff;
          const r = (((prev >>> 16) & 0xff) + ((cur >>> 16) & 0xff)) & 0xff;
          const g = (((prev >>> 8) & 0xff) + ((cur >>> 8) & 0xff)) & 0xff;
          const b = ((prev & 0xff) + (cur & 0xff)) & 0xff;
          pal[i] = ((a << 24) | (r << 16) | (g << 8) | b) >>> 0;
        }
        const bits = numColors <= 2 ? 3 : numColors <= 4 ? 2 : numColors <= 16 ? 1 : 0;
        curW = Math.ceil(curW / (1 << bits));
        transforms.push({ type, bits, w: numColors, h: 1, data: pal });
      }
    }
  }

  const hasColorCache = br.readBits(1);
  let colorCacheBits = 0;
  let colorCache: Uint32Array | null = null;
  if (hasColorCache === 1) {
    colorCacheBits = br.readBits(4);
    if (colorCacheBits < 1 || colorCacheBits > 11) return null;
    colorCache = new Uint32Array(1 << colorCacheBits);
  }

  let huffBits = 0;
  let huffMap: Uint32Array | null = null;
  let numGroups = 1;
  if (topLevel && br.readBits(1) === 1) {
    huffBits = br.readBits(3) + 2;
    const hw = Math.ceil(curW / (1 << huffBits));
    const hh = Math.ceil(h / (1 << huffBits));
    huffMap = decodeVp8lImageData(br, hw, hh, false);
    if (!huffMap) return null;
    for (let i = 0; i < huffMap.length; i += 1) {
      const idx = (huffMap[i] >>> 8) & 0xffff;
      if (idx + 1 > numGroups) numGroups = idx + 1;
    }
  }

  const cacheSize = colorCacheBits > 0 ? 1 << colorCacheBits : 0;
  const groups: Array<{ g: HuffNode; r: HuffNode; b: HuffNode; a: HuffNode; d: HuffNode }> = [];
  for (let i = 0; i < numGroups; i += 1) {
    const g = readVp8lPrefixCode(br, 256 + 24 + cacheSize);
    const r = readVp8lPrefixCode(br, 256);
    const b = readVp8lPrefixCode(br, 256);
    const a = readVp8lPrefixCode(br, 256);
    const d = readVp8lPrefixCode(br, 40);
    if (!g || !r || !b || !a || !d) return null;
    groups.push({ g, r, b, a, d });
  }

  const pixels = new Uint32Array(curW * h);
  const hw = huffBits > 0 ? Math.ceil(curW / (1 << huffBits)) : 1;
  let pos = 0;
  const total = curW * h;

  while (pos < total && br.hasMore()) {
    const x = pos % curW;
    const y = Math.floor(pos / curW);
    const groupIdx = huffMap ? (huffMap[(y >> huffBits) * hw + (x >> huffBits)] >>> 8) & 0xffff : 0;
    const grp = groups[groupIdx] ?? groups[0];
    const gSym = readVp8lSymbol(br, grp.g);

    if (gSym < 256) {
      const rSym = readVp8lSymbol(br, grp.r);
      const bSym = readVp8lSymbol(br, grp.b);
      const aSym = readVp8lSymbol(br, grp.a);
      const argb = ((aSym << 24) | (rSym << 16) | (gSym << 8) | bSym) >>> 0;
      pixels[pos] = argb;
      if (colorCache) {
        colorCache[((argb * 0x1e35a7bd) >>> (32 - colorCacheBits)) & ((1 << colorCacheBits) - 1)] = argb;
      }
      pos += 1;
    } else if (gSym < 256 + 24) {
      const len = readVp8lPrefixCodeLength(br, gSym - 256);
      const dSym = readVp8lSymbol(br, grp.d);
      const distCode = readVp8lPrefixCodeLength(br, dSym);
      let dist = 1;
      if (distCode > 120) {
        dist = distCode - 120;
      } else {
        const [dx, dy] = VP8L_DIST_MAP[distCode - 1];
        dist = Math.max(1, dx + dy * curW);
      }
      for (let j = 0; j < len && pos < total; j += 1) {
        const argb = pos >= dist ? pixels[pos - dist] : 0;
        pixels[pos] = argb;
        if (colorCache) {
          colorCache[((argb * 0x1e35a7bd) >>> (32 - colorCacheBits)) & ((1 << colorCacheBits) - 1)] = argb;
        }
        pos += 1;
      }
    } else if (colorCache) {
      const cIdx = gSym - (256 + 24);
      const argb = cIdx < colorCache.length ? colorCache[cIdx] : 0;
      pixels[pos] = argb;
      pos += 1;
    }
  }

  let outPixels = pixels;
  let outW = curW;
  for (let ti = transforms.length - 1; ti >= 0; ti -= 1) {
    const tr = transforms[ti];
    if (tr.type === 2) {
      for (let i = 0; i < outPixels.length; i += 1) {
        const p = outPixels[i];
        const a = p & 0xff000000;
        const g = (p >>> 8) & 0xff;
        const r = (((p >>> 16) & 0xff) + g) & 0xff;
        const b = ((p & 0xff) + g) & 0xff;
        outPixels[i] = (a | (r << 16) | (g << 8) | b) >>> 0;
      }
    } else if (tr.type === 3) {
      const next = new Uint32Array(w * h);
      const ppb = 1 << tr.bits;
      const mask = (1 << (8 >> tr.bits)) - 1;
      const bitsPerPx = 8 >> tr.bits;
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const packIdx = y * outW + (x >> tr.bits);
          const sub = x & (ppb - 1);
          const pIdx = ((outPixels[packIdx] >>> 8) >> (sub * bitsPerPx)) & mask;
          next[y * w + x] = pIdx < tr.data.length ? tr.data[pIdx] : 0;
        }
      }
      outPixels = next;
      outW = w;
    } else if (tr.type === 1) {
      const s2f = (v: number) => (v >= 128 ? v - 256 : v);
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < outW; x += 1) {
          const i = y * outW + x;
          const m = tr.data[(y >> tr.bits) * tr.w + (x >> tr.bits)];
          const g2r = s2f(m & 0xff);
          const g2b = s2f((m >>> 8) & 0xff);
          const r2b = s2f((m >>> 16) & 0xff);
          const p = outPixels[i];
          const a = p & 0xff000000;
          const g = (p >>> 8) & 0xff;
          let r = ((p >>> 16) & 0xff) + ((g2r * g) >> 5);
          let b = (p & 0xff) + ((g2b * g) >> 5);
          r &= 0xff;
          b = (b + ((r2b * r) >> 5)) & 0xff;
          outPixels[i] = (a | (r << 16) | (g << 8) | b) >>> 0;
        }
      }
    } else if (tr.type === 0) {
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < outW; x += 1) {
          const i = y * outW + x;
          let pred = 0xff000000;
          if (y === 0 && x === 0) pred = 0xff000000;
          else if (y === 0) pred = outPixels[i - 1];
          else if (x === 0) pred = outPixels[i - outW];
          else {
            const mode = (tr.data[(y >> tr.bits) * tr.w + (x >> tr.bits)] >>> 8) & 0x0f;
            const tl = outPixels[i - outW - 1];
            const top = outPixels[i - outW];
            const left = outPixels[i - 1];
            const trPix = x + 1 < outW ? outPixels[i - outW + 1] : outPixels[y * outW];
            const chPred = (shift: number): number => {
              const l = (left >>> shift) & 0xff;
              const t = (top >>> shift) & 0xff;
              const c = (tl >>> shift) & 0xff;
              const r = (trPix >>> shift) & 0xff;
              switch (mode) {
                case 0: return shift === 24 ? 255 : 0;
                case 1: return l;
                case 2: return t;
                case 3: return r;
                case 4: return c;
                case 5: return (((l + r) >> 1) + t) >> 1;
                case 6: return (l + c) >> 1;
                case 7: return (l + t) >> 1;
                case 8: return (c + t) >> 1;
                case 9: return (t + r) >> 1;
                case 10: return (((l + c) >> 1) + ((t + r) >> 1)) >> 1;
                case 11: return vp8lSelect(l, t, c);
                case 12: {
                  const s = l + t - c;
                  return s < 0 ? 0 : s > 255 ? 255 : s;
                }
                case 13: return vp8lClampAddHalf((l + t) >> 1, c);
                default: return l;
              }
            };
            pred = ((chPred(24) << 24) | (chPred(16) << 16) | (chPred(8) << 8) | chPred(0)) >>> 0;
          }
          const cur = outPixels[i];
          const a = ((cur >>> 24) + (pred >>> 24)) & 0xff;
          const r = (((cur >>> 16) & 0xff) + ((pred >>> 16) & 0xff)) & 0xff;
          const g = (((cur >>> 8) & 0xff) + ((pred >>> 8) & 0xff)) & 0xff;
          const b = ((cur & 0xff) + (pred & 0xff)) & 0xff;
          outPixels[i] = ((a << 24) | (r << 16) | (g << 8) | b) >>> 0;
        }
      }
    }
  }

  return outPixels;
}

function decodeWebp(bytes: Uint8Array): AfbeeldingPixels | null {
  if (
    bytes.length < 21
    || bytes[0] !== 0x52 || bytes[1] !== 0x49 || bytes[2] !== 0x46 || bytes[3] !== 0x46
    || bytes[8] !== 0x57 || bytes[9] !== 0x45 || bytes[10] !== 0x42 || bytes[11] !== 0x50
  ) {
    return null;
  }

  let off = 12;
  let vp8lChunk: Uint8Array | null = null;
  while (off + 8 <= bytes.length) {
    const fourCc = String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
    const len = u32Le(bytes, off + 4);
    const start = off + 8;
    const end = start + len;
    if (end > bytes.length) break;
    if (fourCc === 'VP8L') {
      vp8lChunk = bytes.subarray(start, end);
      break;
    }
    if (fourCc === 'VP8 ') {
      return null; // Lossy VP8: безпечний fallback без спотворення байтів
    }
    off = end + (len & 1);
  }

  if (!vp8lChunk || vp8lChunk.length < 5 || vp8lChunk[0] !== 0x2f) return null;
  const header = u32Le(vp8lChunk, 1);
  const width = (header & 0x3fff) + 1;
  const height = ((header >>> 14) & 0x3fff) + 1;
  const version = (header >>> 29) & 0x07;
  if (version !== 0 || width > MAX_BRON_DIM || height > MAX_BRON_DIM || width * height > MAX_BRON_PIXELS) {
    return null;
  }

  const br = new Vp8lBitReader(vp8lChunk.subarray(5));
  const argb = decodeVp8lImageData(br, width, height, true);
  if (!argb || argb.length < width * height) return null;

  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const p = argb[i];
    const o = i * 4;
    rgba[o] = (p >>> 16) & 0xff;
    rgba[o + 1] = (p >>> 8) & 0xff;
    rgba[o + 2] = p & 0xff;
    rgba[o + 3] = (p >>> 24) & 0xff;
  }
  return { width, height, rgba };
}

export function decodeerAfbeelding(bytes: Uint8Array): AfbeeldingPixels | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return decodePng(bytes);
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return decodeJpeg(bytes);
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) return decodeWebp(bytes);
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) return decodeBmp(bytes);
  return null;
}

// ---------------------------------------------------------------------------
// 2. Обрізка за Фотостудією/фокусом, ресайз (area-averaging / bilinear), фільтри та LQIP
// ---------------------------------------------------------------------------

function pasCropRectEnOrientatieToe(
  src: AfbeeldingPixels,
  spec: FotoBewerkingSpec,
): AfbeeldingPixels {
  let { width: curW, height: curH, rgba: cur } = src;

  const { x: cxPct, y: cyPct, w: cwPct, h: chPct } = spec.cropRect;
  if (cxPct > 0 || cyPct > 0 || cwPct < 100 || chPct < 100) {
    const sx = clampInt(Math.round((cxPct / 100) * curW), 0, Math.max(0, curW - 1));
    const sy = clampInt(Math.round((cyPct / 100) * curH), 0, Math.max(0, curH - 1));
    const sw = clampInt(Math.round((cwPct / 100) * curW), 1, curW - sx);
    const sh = clampInt(Math.round((chPct / 100) * curH), 1, curH - sy);
    const next = new Uint8Array(sw * sh * 4);
    for (let y = 0; y < sh; y += 1) {
      const srcOff = ((sy + y) * curW + sx) * 4;
      next.set(cur.subarray(srcOff, srcOff + sw * 4), y * sw * 4);
    }
    curW = sw;
    curH = sh;
    cur = next;
  }

  const deg = ((spec.rotatieGraden % 360) + 360) % 360;
  if (deg === 90 || deg === 180 || deg === 270) {
    const rotW = deg === 180 ? curW : curH;
    const rotH = deg === 180 ? curH : curW;
    const rot = new Uint8Array(rotW * rotH * 4);
    for (let y = 0; y < curH; y += 1) {
      for (let x = 0; x < curW; x += 1) {
        const dx = deg === 90 ? curH - 1 - y : deg === 180 ? curW - 1 - x : y;
        const dy = deg === 90 ? x : deg === 180 ? curH - 1 - y : curW - 1 - x;
        const sOff = (y * curW + x) * 4;
        const dOff = (dy * rotW + dx) * 4;
        rot[dOff] = cur[sOff];
        rot[dOff + 1] = cur[sOff + 1];
        rot[dOff + 2] = cur[sOff + 2];
        rot[dOff + 3] = cur[sOff + 3];
      }
    }
    curW = rotW;
    curH = rotH;
    cur = rot;
  } else if (deg !== 0) {
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const rot = new Uint8Array(curW * curH * 4);
    const halfX = (curW - 1) / 2;
    const halfY = (curH - 1) / 2;
    for (let y = 0; y < curH; y += 1) {
      for (let x = 0; x < curW; x += 1) {
        const dx = x - halfX;
        const dy = y - halfY;
        const sx = Math.round(dx * cos + dy * sin + halfX);
        const sy = Math.round(-dx * sin + dy * cos + halfY);
        const dOff = (y * curW + x) * 4;
        if (sx >= 0 && sx < curW && sy >= 0 && sy < curH) {
          const sOff = (sy * curW + sx) * 4;
          rot[dOff] = cur[sOff];
          rot[dOff + 1] = cur[sOff + 1];
          rot[dOff + 2] = cur[sOff + 2];
          rot[dOff + 3] = cur[sOff + 3];
        }
      }
    }
    cur = rot;
  }

  if (spec.spiegelX || spec.spiegelY) {
    const fl = new Uint8Array(curW * curH * 4);
    for (let y = 0; y < curH; y += 1) {
      const sy = spec.spiegelY ? curH - 1 - y : y;
      for (let x = 0; x < curW; x += 1) {
        const sx = spec.spiegelX ? curW - 1 - x : x;
        const sOff = (sy * curW + sx) * 4;
        const dOff = (y * curW + x) * 4;
        fl[dOff] = cur[sOff];
        fl[dOff + 1] = cur[sOff + 1];
        fl[dOff + 2] = cur[sOff + 2];
        fl[dOff + 3] = cur[sOff + 3];
      }
    }
    cur = fl;
  }

  return { width: curW, height: curH, rgba: cur };
}

function focusSmartCrop(
  src: AfbeeldingPixels,
  doelW: number,
  doelH: number,
  focus: FocalPoint,
): AfbeeldingPixels {
  const { width: srcW, height: srcH, rgba } = src;
  const srcRatio = srcW / srcH;
  const dstRatio = Math.max(1, doelW) / Math.max(1, doelH);
  if (Math.abs(srcRatio - dstRatio) < 1e-4) return src;

  let cropX = 0;
  let cropY = 0;
  let cropW = srcW;
  let cropH = srcH;
  if (srcRatio > dstRatio) {
    cropW = clampInt(Math.round(srcH * dstRatio), 1, srcW);
    const fx = (focus.x / 100) * srcW;
    cropX = clampInt(Math.round(fx - cropW / 2), 0, srcW - cropW);
  } else {
    cropH = clampInt(Math.round(srcW / dstRatio), 1, srcH);
    const fy = (focus.y / 100) * srcH;
    cropY = clampInt(Math.round(fy - cropH / 2), 0, srcH - cropH);
  }
  if (cropX === 0 && cropY === 0 && cropW === srcW && cropH === srcH) return src;

  const out = new Uint8Array(cropW * cropH * 4);
  for (let y = 0; y < cropH; y += 1) {
    const sOff = ((cropY + y) * srcW + cropX) * 4;
    out.set(rgba.subarray(sOff, sOff + cropW * 4), y * cropW * 4);
  }
  return { width: cropW, height: cropH, rgba: out };
}

function resampleHorizontal(src: AfbeeldingPixels, dstW: number): AfbeeldingPixels {
  if (src.width === dstW) return src;
  const { width: srcW, height: h, rgba } = src;
  const out = new Uint8Array(dstW * h * 4);
  const scale = srcW / dstW;

  if (dstW < srcW) {
    // Area-averaging (premultiplied alpha) при зменшенні
    for (let dx = 0; dx < dstW; dx += 1) {
      const sx0 = dx * scale;
      const sx1 = (dx + 1) * scale;
      const ix0 = Math.floor(sx0);
      const ix1 = Math.min(srcW - 1, Math.floor(sx1 - 1e-9));
      for (let y = 0; y < h; y += 1) {
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let sumA = 0;
        let sumW = 0;
        const rowOff = y * srcW * 4;
        for (let sx = ix0; sx <= ix1; sx += 1) {
          const w = Math.min(sx + 1, sx1) - Math.max(sx, sx0);
          if (w <= 0) continue;
          const o = rowOff + sx * 4;
          const a = rgba[o + 3] / 255;
          sumR += rgba[o] * a * w;
          sumG += rgba[o + 1] * a * w;
          sumB += rgba[o + 2] * a * w;
          sumA += rgba[o + 3] * w;
          sumW += w;
        }
        const dOff = (y * dstW + dx) * 4;
        const outA = sumW > 0 ? sumA / sumW : 0;
        out[dOff + 3] = clampByte(outA);
        if (outA > 0.5) {
          const aNorm = sumA / 255;
          out[dOff] = clampByte(sumR / aNorm);
          out[dOff + 1] = clampByte(sumG / aNorm);
          out[dOff + 2] = clampByte(sumB / aNorm);
        }
      }
    }
  } else {
    // Bilinear при збільшенні
    for (let dx = 0; dx < dstW; dx += 1) {
      const srcPos = ((dx + 0.5) * srcW) / dstW - 0.5;
      const x0 = clampInt(Math.floor(srcPos), 0, srcW - 1);
      const x1 = clampInt(x0 + 1, 0, srcW - 1);
      const t = Math.max(0, Math.min(1, srcPos - x0));
      const invT = 1 - t;
      for (let y = 0; y < h; y += 1) {
        const o0 = (y * srcW + x0) * 4;
        const o1 = (y * srcW + x1) * 4;
        const a0 = rgba[o0 + 3] / 255;
        const a1 = rgba[o1 + 3] / 255;
        const outA = rgba[o0 + 3] * invT + rgba[o1 + 3] * t;
        const dOff = (y * dstW + dx) * 4;
        out[dOff + 3] = clampByte(outA);
        if (outA > 0.5) {
          const aNorm = outA / 255;
          out[dOff] = clampByte((rgba[o0] * a0 * invT + rgba[o1] * a1 * t) / aNorm);
          out[dOff + 1] = clampByte((rgba[o0 + 1] * a0 * invT + rgba[o1 + 1] * a1 * t) / aNorm);
          out[dOff + 2] = clampByte((rgba[o0 + 2] * a0 * invT + rgba[o1 + 2] * a1 * t) / aNorm);
        }
      }
    }
  }
  return { width: dstW, height: h, rgba: out };
}

function resampleVertical(src: AfbeeldingPixels, dstH: number): AfbeeldingPixels {
  if (src.height === dstH) return src;
  const { width: w, height: srcH, rgba } = src;
  const out = new Uint8Array(w * dstH * 4);
  const scale = srcH / dstH;

  if (dstH < srcH) {
    for (let dy = 0; dy < dstH; dy += 1) {
      const sy0 = dy * scale;
      const sy1 = (dy + 1) * scale;
      const iy0 = Math.floor(sy0);
      const iy1 = Math.min(srcH - 1, Math.floor(sy1 - 1e-9));
      for (let x = 0; x < w; x += 1) {
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let sumA = 0;
        let sumW = 0;
        for (let sy = iy0; sy <= iy1; sy += 1) {
          const weight = Math.min(sy + 1, sy1) - Math.max(sy, sy0);
          if (weight <= 0) continue;
          const o = (sy * w + x) * 4;
          const a = rgba[o + 3] / 255;
          sumR += rgba[o] * a * weight;
          sumG += rgba[o + 1] * a * weight;
          sumB += rgba[o + 2] * a * weight;
          sumA += rgba[o + 3] * weight;
          sumW += weight;
        }
        const dOff = (dy * w + x) * 4;
        const outA = sumW > 0 ? sumA / sumW : 0;
        out[dOff + 3] = clampByte(outA);
        if (outA > 0.5) {
          const aNorm = sumA / 255;
          out[dOff] = clampByte(sumR / aNorm);
          out[dOff + 1] = clampByte(sumG / aNorm);
          out[dOff + 2] = clampByte(sumB / aNorm);
        }
      }
    }
  } else {
    for (let dy = 0; dy < dstH; dy += 1) {
      const srcPos = ((dy + 0.5) * srcH) / dstH - 0.5;
      const y0 = clampInt(Math.floor(srcPos), 0, srcH - 1);
      const y1 = clampInt(y0 + 1, 0, srcH - 1);
      const t = Math.max(0, Math.min(1, srcPos - y0));
      const invT = 1 - t;
      for (let x = 0; x < w; x += 1) {
        const o0 = (y0 * w + x) * 4;
        const o1 = (y1 * w + x) * 4;
        const a0 = rgba[o0 + 3] / 255;
        const a1 = rgba[o1 + 3] / 255;
        const outA = rgba[o0 + 3] * invT + rgba[o1 + 3] * t;
        const dOff = (dy * w + x) * 4;
        out[dOff + 3] = clampByte(outA);
        if (outA > 0.5) {
          const aNorm = outA / 255;
          out[dOff] = clampByte((rgba[o0] * a0 * invT + rgba[o1] * a1 * t) / aNorm);
          out[dOff + 1] = clampByte((rgba[o0 + 1] * a0 * invT + rgba[o1 + 1] * a1 * t) / aNorm);
          out[dOff + 2] = clampByte((rgba[o0 + 2] * a0 * invT + rgba[o1 + 2] * a1 * t) / aNorm);
        }
      }
    }
  }
  return { width: w, height: dstH, rgba: out };
}

function schaalRgba(src: AfbeeldingPixels, dstW: number, dstH: number): AfbeeldingPixels {
  const hRes = resampleHorizontal(src, dstW);
  return resampleVertical(hRes, dstH);
}

function driePassBoxBlur(img: AfbeeldingPixels, radius: number): AfbeeldingPixels {
  const r = clampInt(Math.round(radius), 1, 10);
  const { width: w, height: h } = img;
  let cur: Uint8Array = new Uint8Array(img.rgba);
  let tmp = new Uint8Array(cur.length);
  const diam = r * 2 + 1;

  for (let pass = 0; pass < 3; pass += 1) {
    // Горизонтальний прохід
    for (let y = 0; y < h; y += 1) {
      const rowOff = y * w * 4;
      for (let x = 0; x < w; x += 1) {
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let sa = 0;
        for (let k = -r; k <= r; k += 1) {
          const sx = clampInt(x + k, 0, w - 1);
          const o = rowOff + sx * 4;
          sr += cur[o];
          sg += cur[o + 1];
          sb += cur[o + 2];
          sa += cur[o + 3];
        }
        const dOff = rowOff + x * 4;
        tmp[dOff] = Math.round(sr / diam);
        tmp[dOff + 1] = Math.round(sg / diam);
        tmp[dOff + 2] = Math.round(sb / diam);
        tmp[dOff + 3] = Math.round(sa / diam);
      }
    }
    // Вертикальний прохід
    const next = new Uint8Array(cur.length);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let sa = 0;
        for (let k = -r; k <= r; k += 1) {
          const sy = clampInt(y + k, 0, h - 1);
          const o = (sy * w + x) * 4;
          sr += tmp[o];
          sg += tmp[o + 1];
          sb += tmp[o + 2];
          sa += tmp[o + 3];
        }
        const dOff = (y * w + x) * 4;
        next[dOff] = Math.round(sr / diam);
        next[dOff + 1] = Math.round(sg / diam);
        next[dOff + 2] = Math.round(sb / diam);
        next[dOff + 3] = Math.round(sa / diam);
      }
    }
    cur = next;
  }
  return { width: w, height: h, rgba: cur };
}

function pasKleurenToe(
  img: AfbeeldingPixels,
  spec: FotoBewerkingSpec,
  extra?: BeeldBewerkingUitbreiding | null,
): AfbeeldingPixels {
  let helder = spec.helderheid;
  let contr = spec.contrast;
  let verz = spec.verzadiging;
  let sepiaFrac = extra?.sepia ? 0.65 : spec.warmte > 0 ? Math.min(0.6, (spec.warmte * 0.45) / 100) : 0;
  let coolShift = spec.warmte < 0 ? Math.min(25, Math.abs(spec.warmte) * 0.25) : 0;
  let grayFrac = extra?.zwartWit ? 1 : 0;

  if (spec.filterNaam === 'natuurlijk') {
    helder = Math.round(helder * 1.03);
    contr = Math.round(contr * 1.04);
    verz = Math.round(verz * 1.08);
  } else if (spec.filterNaam === 'warm') {
    sepiaFrac = Math.max(sepiaFrac, 0.22);
    verz = Math.round(verz * 1.08);
  } else if (spec.filterNaam === 'koel') {
    coolShift = Math.max(coolShift, 14);
    contr = Math.round(contr * 1.05);
  } else if (spec.filterNaam === 'contrast') {
    contr = Math.round(contr * 1.24);
    verz = Math.round(verz * 1.06);
  } else if (spec.filterNaam === 'zwartwit') {
    grayFrac = 1;
    contr = Math.round(contr * 1.12);
  } else if (spec.filterNaam === 'sepia') {
    sepiaFrac = Math.max(sepiaFrac, 0.65);
    contr = Math.round(contr * 1.06);
  } else if (spec.filterNaam === 'cinematisch') {
    contr = Math.round(contr * 1.16);
    verz = Math.round(verz * 0.88);
    sepiaFrac = Math.max(sepiaFrac, 0.14);
  }

  if (
    helder === 100 && contr === 100 && verz === 100
    && sepiaFrac === 0 && grayFrac === 0 && coolShift === 0
  ) {
    return img;
  }

  const hMul = helder / 100;
  const cMul = contr / 100;
  const vMul = verz / 100;
  const out = new Uint8Array(img.rgba.length);
  const rgba = img.rgba;

  for (let i = 0; i < rgba.length; i += 4) {
    let r = rgba[i] * hMul;
    let g = rgba[i + 1] * hMul;
    let b = rgba[i + 2] * hMul;

    if (cMul !== 1) {
      r = (r - 128) * cMul + 128;
      g = (g - 128) * cMul + 128;
      b = (b - 128) * cMul + 128;
    }

    if (vMul !== 1) {
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = luma + (r - luma) * vMul;
      g = luma + (g - luma) * vMul;
      b = luma + (b - luma) * vMul;
    }

    if (grayFrac > 0) {
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = r * (1 - grayFrac) + luma * grayFrac;
      g = g * (1 - grayFrac) + luma * grayFrac;
      b = b * (1 - grayFrac) + luma * grayFrac;
    }

    if (sepiaFrac > 0) {
      const sr = 0.393 * r + 0.769 * g + 0.189 * b;
      const sg = 0.349 * r + 0.686 * g + 0.168 * b;
      const sb = 0.272 * r + 0.534 * g + 0.131 * b;
      r = r * (1 - sepiaFrac) + sr * sepiaFrac;
      g = g * (1 - sepiaFrac) + sg * sepiaFrac;
      b = b * (1 - sepiaFrac) + sb * sepiaFrac;
    }

    if (coolShift > 0) {
      r -= coolShift * 0.4;
      b += coolShift * 0.8;
    }

    out[i] = clampByte(r);
    out[i + 1] = clampByte(g);
    out[i + 2] = clampByte(b);
    out[i + 3] = rgba[i + 3];
  }
  return { width: img.width, height: img.height, rgba: out };
}

// ---------------------------------------------------------------------------
// 3. Кодувальники: бінарний WebP (RIFF/WEBPVP8L) і RGBA PNG
// ---------------------------------------------------------------------------

class Vp8lBitWriter {
  private readonly out: number[] = [];
  private cur = 0;
  private bitPos = 0;

  writeBits(val: number, n: number): void {
    let v = val >>> 0;
    let rem = n;
    while (rem > 0) {
      const take = Math.min(8, rem);
      this.cur |= (v & ((1 << take) - 1)) << this.bitPos;
      this.bitPos += take;
      while (this.bitPos >= 8) {
        this.out.push(this.cur & 0xff);
        this.cur >>>= 8;
        this.bitPos -= 8;
      }
      v >>>= take;
      rem -= take;
    }
  }

  finish(): Uint8Array {
    if (this.bitPos > 0) {
      this.out.push(this.cur & 0xff);
      this.cur = 0;
      this.bitPos = 0;
    }
    return Uint8Array.from(this.out);
  }
}

function reverseBits(code: number, len: number): number {
  let rev = 0;
  let v = code;
  for (let i = 0; i < len; i += 1) {
    rev = (rev << 1) | (v & 1);
    v >>>= 1;
  }
  return rev >>> 0;
}

function computeBoundedHuffmanLengths(freqs: Uint32Array, maxBits: number): Int32Array {
  const n = freqs.length;
  const lengths = new Int32Array(n);
  interface HNode {
    freq: number;
    sym: number;
    left: HNode | null;
    right: HNode | null;
  }
  const nodes: HNode[] = [];
  for (let i = 0; i < n; i += 1) {
    if (freqs[i] > 0) nodes.push({ freq: freqs[i], sym: i, left: null, right: null });
  }
  if (nodes.length === 0) return lengths;
  if (nodes.length === 1) {
    lengths[nodes[0].sym] = 1;
    return lengths;
  }

  while (nodes.length > 1) {
    nodes.sort((a, b) => a.freq - b.freq);
    const left = nodes.shift()!;
    const right = nodes.shift()!;
    nodes.push({ freq: left.freq + right.freq, sym: -1, left, right });
  }

  const dfs = (node: HNode, depth: number): void => {
    if (node.sym >= 0) {
      lengths[node.sym] = Math.max(1, depth);
      return;
    }
    if (node.left) dfs(node.left, depth + 1);
    if (node.right) dfs(node.right, depth + 1);
  };
  dfs(nodes[0], 0);

  // Обмеження глибини до maxBits зі збереженням точної рівності Крафта sum(2^(maxBits - len)) == 2^maxBits
  const targetKraft = 1 << maxBits;
  let changed = false;
  for (let i = 0; i < n; i += 1) {
    if (lengths[i] > maxBits) {
      lengths[i] = maxBits;
      changed = true;
    }
  }
  if (changed) {
    let kraft = 0;
    for (let i = 0; i < n; i += 1) {
      if (lengths[i] > 0) kraft += 1 << (maxBits - lengths[i]);
    }
    const used = [];
    for (let i = 0; i < n; i += 1) {
      if (lengths[i] > 0) used.push(i);
    }
    used.sort((a, b) => freqs[a] - freqs[b]); // рідкісніші символи спочатку
    while (kraft > targetKraft) {
      let adjusted = false;
      for (const sym of used) {
        if (lengths[sym] < maxBits) {
          const oldW = 1 << (maxBits - lengths[sym]);
          lengths[sym] += 1;
          kraft -= oldW - (1 << (maxBits - lengths[sym]));
          adjusted = true;
          break;
        }
      }
      if (!adjusted) break;
    }
    used.reverse(); // частіші символи першими для скорочення коду
    while (kraft < targetKraft) {
      let adjusted = false;
      for (const sym of used) {
        if (lengths[sym] > 1) {
          const delta = (1 << (maxBits - (lengths[sym] - 1))) - (1 << (maxBits - lengths[sym]));
          if (kraft + delta <= targetKraft) {
            lengths[sym] -= 1;
            kraft += delta;
            adjusted = true;
            break;
          }
        }
      }
      if (!adjusted) break;
    }
  }
  return lengths;
}

function buildVp8lEncTable(lengths: Int32Array): { codes: Uint32Array; lens: Uint8Array } {
  const n = lengths.length;
  let maxLen = 0;
  for (let i = 0; i < n; i += 1) {
    if (lengths[i] > maxLen) maxLen = lengths[i];
  }
  const blCount = new Int32Array(maxLen + 1);
  for (let i = 0; i < n; i += 1) {
    if (lengths[i] > 0) blCount[lengths[i]] += 1;
  }
  const nextCode = new Int32Array(maxLen + 1);
  let code = 0;
  for (let bits = 1; bits <= maxLen; bits += 1) {
    code = (code + blCount[bits - 1]) << 1;
    nextCode[bits] = code;
  }
  const codes = new Uint32Array(n);
  const lens = new Uint8Array(n);
  for (let sym = 0; sym < n; sym += 1) {
    const len = lengths[sym];
    if (len > 0) {
      const msb = nextCode[len];
      nextCode[len] += 1;
      codes[sym] = reverseBits(msb, len);
      lens[sym] = len;
    }
  }
  return { codes, lens };
}

function writeVp8lPrefixTree(
  bw: Vp8lBitWriter,
  freqs: Uint32Array,
): { codes: Uint32Array; lens: Uint8Array } {
  const alphabetSize = freqs.length;
  const used: number[] = [];
  for (let i = 0; i < alphabetSize; i += 1) {
    if (freqs[i] > 0) used.push(i);
  }
  if (used.length === 0) used.push(0);

  if (used.length === 1) {
    const s0 = used[0];
    bw.writeBits(1, 1); // simple code
    bw.writeBits(0, 1); // num_symbols - 1 = 0
    if (s0 <= 1) {
      bw.writeBits(0, 1);
      bw.writeBits(s0, 1);
    } else {
      bw.writeBits(1, 1);
      bw.writeBits(s0, 8);
    }
    return { codes: new Uint32Array(alphabetSize), lens: new Uint8Array(alphabetSize) };
  }

  if (used.length === 2 && used[0] < 256 && used[1] < 256) {
    const [s0, s1] = used;
    bw.writeBits(1, 1); // simple code
    bw.writeBits(1, 1); // num_symbols - 1 = 1
    if (s0 <= 1) {
      bw.writeBits(0, 1);
      bw.writeBits(s0, 1);
    } else {
      bw.writeBits(1, 1);
      bw.writeBits(s0, 8);
    }
    bw.writeBits(s1, 8);
    const codes = new Uint32Array(alphabetSize);
    const lens = new Uint8Array(alphabetSize);
    codes[s0] = 0;
    lens[s0] = 1;
    codes[s1] = 1;
    lens[s1] = 1;
    return { codes, lens };
  }

  const lengths = computeBoundedHuffmanLengths(freqs, 15);
  bw.writeBits(0, 1); // normal code

  // RLE-кодування довжин алфавіту за RFC 9649
  const rleSyms: number[] = [];
  const rleExtraBits: number[] = [];
  const rleExtraLen: number[] = [];
  let prevNonZero = 8;
  let i = 0;
  while (i < alphabetSize) {
    const len = lengths[i];
    if (len === 0) {
      let run = 1;
      while (i + run < alphabetSize && lengths[i + run] === 0 && run < 138) run += 1;
      if (run >= 11) {
        rleSyms.push(18);
        rleExtraBits.push(run - 11);
        rleExtraLen.push(7);
        i += run;
      } else if (run >= 3) {
        rleSyms.push(17);
        rleExtraBits.push(run - 3);
        rleExtraLen.push(3);
        i += run;
      } else {
        for (let k = 0; k < run; k += 1) {
          rleSyms.push(0);
          rleExtraBits.push(0);
          rleExtraLen.push(0);
        }
        i += run;
      }
    } else {
      rleSyms.push(len);
      rleExtraBits.push(0);
      rleExtraLen.push(0);
      prevNonZero = len;
      i += 1;
      let run = 0;
      while (i + run < alphabetSize && lengths[i + run] === prevNonZero && run < 6) run += 1;
      if (run >= 3) {
        rleSyms.push(16);
        rleExtraBits.push(run - 3);
        rleExtraLen.push(2);
        i += run;
      }
    }
  }

  const clFreqs = new Uint32Array(19);
  for (const s of rleSyms) clFreqs[s] += 1;
  let distinctCl = 0;
  for (let c = 0; c < 19; c += 1) if (clFreqs[c] > 0) distinctCl += 1;
  if (distinctCl < 2) {
    clFreqs[clFreqs[17] === 0 ? 17 : 0] = 1;
  }
  const clLengths = computeBoundedHuffmanLengths(clFreqs, 7);
  const clEnc = buildVp8lEncTable(clLengths);

  let numCl = 4;
  for (let k = VP8L_CL_ORDER.length - 1; k >= 4; k -= 1) {
    if (clLengths[VP8L_CL_ORDER[k]] > 0) {
      numCl = k + 1;
      break;
    }
  }
  bw.writeBits(numCl - 4, 4);
  for (let k = 0; k < numCl; k += 1) {
    bw.writeBits(clLengths[VP8L_CL_ORDER[k]], 3);
  }
  bw.writeBits(0, 1); // max_symbol = alphabetSize

  for (let k = 0; k < rleSyms.length; k += 1) {
    const s = rleSyms[k];
    bw.writeBits(clEnc.codes[s], clEnc.lens[s]);
    if (rleExtraLen[k] > 0) {
      bw.writeBits(rleExtraBits[k], rleExtraLen[k]);
    }
  }

  return buildVp8lEncTable(lengths);
}

export function encodeerWebpVp8l(rgba: Uint8Array, width: number, height: number): Buffer {
  const n = width * height;
  let hasAlpha = 0;
  for (let i = 3; i < rgba.length; i += 4) {
    if (rgba[i] < 255) {
      hasAlpha = 1;
      break;
    }
  }

  const bw = new Vp8lBitWriter();
  bw.writeBits(0x2f, 8);
  bw.writeBits(width - 1, 14);
  bw.writeBits(height - 1, 14);
  bw.writeBits(hasAlpha, 1);
  bw.writeBits(0, 3); // version

  // Перетворення SubtractGreen (type = 2) для кращої декореляції R-G і B-G
  bw.writeBits(1, 1); // transform present
  bw.writeBits(2, 2); // SUBTRACT_GREEN
  bw.writeBits(0, 1); // no more transforms
  bw.writeBits(0, 1); // no color cache
  bw.writeBits(0, 1); // single prefix group

  const sgRgba = new Uint8Array(n * 4);
  const histG = new Uint32Array(280);
  const histR = new Uint32Array(256);
  const histB = new Uint32Array(256);
  const histA = new Uint32Array(256);
  const histD = new Uint32Array(40);
  histD[0] = 1;

  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    const g = rgba[o + 1];
    const r = (rgba[o] - g) & 0xff;
    const b = (rgba[o + 2] - g) & 0xff;
    const a = rgba[o + 3];
    sgRgba[o] = r;
    sgRgba[o + 1] = g;
    sgRgba[o + 2] = b;
    sgRgba[o + 3] = a;
    histG[g] += 1;
    histR[r] += 1;
    histB[b] += 1;
    histA[a] += 1;
  }

  const encG = writeVp8lPrefixTree(bw, histG);
  const encR = writeVp8lPrefixTree(bw, histR);
  const encB = writeVp8lPrefixTree(bw, histB);
  const encA = writeVp8lPrefixTree(bw, histA);
  writeVp8lPrefixTree(bw, histD);

  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    const r = sgRgba[o];
    const g = sgRgba[o + 1];
    const b = sgRgba[o + 2];
    const a = sgRgba[o + 3];
    if (encG.lens[g] > 0) bw.writeBits(encG.codes[g], encG.lens[g]);
    if (encR.lens[r] > 0) bw.writeBits(encR.codes[r], encR.lens[r]);
    if (encB.lens[b] > 0) bw.writeBits(encB.codes[b], encB.lens[b]);
    if (encA.lens[a] > 0) bw.writeBits(encA.codes[a], encA.lens[a]);
  }

  const vp8l = bw.finish();
  const pad = vp8l.length & 1;
  const riffSize = 4 + 8 + vp8l.length + pad;
  const out = Buffer.alloc(8 + riffSize);
  out.write('RIFF', 0, 4, 'ascii');
  out.writeUInt32LE(riffSize, 4);
  out.write('WEBP', 8, 4, 'ascii');
  out.write('VP8L', 12, 4, 'ascii');
  out.writeUInt32LE(vp8l.length, 16);
  Buffer.from(vp8l).copy(out, 20);
  if (pad) out[20 + vp8l.length] = 0;
  return out;
}

const CRC32_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function maakPngChunk(type: string, data: Uint8Array): Buffer {
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(type, 4, 4, 'ascii');
  Buffer.from(data).copy(chunk, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  chunk.writeUInt32BE(crc, 8 + data.length);
  return chunk;
}

export function encodeerPngRgba(rgba: Uint8Array, width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // non-interlaced

  const rowStride = width * 4;
  const raw = Buffer.alloc((rowStride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const dstOff = y * (rowStride + 1);
    const srcOff = y * rowStride;
    raw[dstOff] = 1; // Sub-фільтр для меншого IDAT
    for (let x = 0; x < rowStride; x += 1) {
      const cur = rgba[srcOff + x];
      const left = x >= 4 ? rgba[srcOff + x - 4] : 0;
      raw[dstOff + 1 + x] = (cur - left) & 0xff;
    }
  }
  const idat = deflateSync(raw, { level: 6 });

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    maakPngChunk('IHDR', ihdr),
    maakPngChunk('IDAT', idat),
    maakPngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// 4. Публічний конвеєр обробки зображення для Image-Proxy
// ---------------------------------------------------------------------------

/**
 * Декодує вхідне зображення, застосовує правки Фотостудії, фокусне кадрування,
 * точне масштабування до (doelBreedte, doelHoogte) або LQIP (<= 24px + 3-прохідне розмиття),
 * та кодує у валідний WebP (VP8L) або RGBA PNG. Повертає null, якщо формат екзотичний або вхід пошкоджений.
 */
export function verwerkAfbeeldingBytes(
  bronBytes: Uint8Array,
  opties: BeeldVerwerkOpties,
): VerwerktBeeldResultaat | null {
  const gedecodeerd = decodeerAfbeelding(bronBytes);
  if (!gedecodeerd) return null;

  const doelW = clampInt(Math.round(opties.doelBreedte), 1, MAX_DOEL_DIM);
  const doelH = clampInt(Math.round(opties.doelHoogte), 1, MAX_DOEL_DIM);
  const focus = normaliseerFocalPoint({ x: opties.focusX, y: opties.focusY });
  const spec = normaliseerFotoBewerkingSpec(opties.bewerkingen);

  let cur = pasCropRectEnOrientatieToe(gedecodeerd, spec);
  cur = focusSmartCrop(cur, doelW, doelH, focus);

  const uitW = opties.lqip ? Math.min(24, Math.max(1, doelW)) : doelW;
  const uitH = opties.lqip
    ? Math.max(1, Math.round((uitW * doelH) / Math.max(1, doelW)))
    : doelH;

  cur = schaalRgba(cur, uitW, uitH);
  cur = pasKleurenToe(cur, spec, opties.bewerkingen);

  const vervagingRadius = opties.lqip
    ? 1
    : typeof opties.bewerkingen?.vervaging === 'number' && opties.bewerkingen.vervaging > 0
      ? opties.bewerkingen.vervaging
      : 0;
  if (vervagingRadius > 0) {
    cur = driePassBoxBlur(cur, vervagingRadius);
  }

  const formaat = opties.formaat === 'png' ? 'png' : 'webp';
  const encoded = formaat === 'png'
    ? encodeerPngRgba(cur.rgba, cur.width, cur.height)
    : encodeerWebpVp8l(cur.rgba, cur.width, cur.height);

  return {
    bytes: encoded,
    mimeType: formaat === 'png' ? 'image/png' : 'image/webp',
    width: cur.width,
    height: cur.height,
  };
}

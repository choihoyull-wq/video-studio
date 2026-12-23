/**
 * 피크 니들 웨이브 (이래도 지랄 원곡 스타일) — Canvas 2D Drop-in Renderer
 * Time-domain PCM peak needles: crisp pure-white rounded vertical bars reacting sharply to beats & vocals.
 * 100% deterministic for a given (audioSamples, sampleRate, tSec) — identical in live preview & MP4 export.
 */

export const PEAK_WAVE_CONFIG = {
  W: 360,
  H: 84,
  CY: 42.0,
  NB: 48,
  X0: 16.0,
  X1: 344.0,
  MAXH: 34.0,
  BW: 2.6,
  WIN_SEC: 0.28,
  PEAK_REF: 0.85,
  GAMMA: 1.75,
  MIN_RATIO: 0.045,
};

/**
 * Extract NB true peak amplitudes from mono PCM samples centered around tSec.
 * Zero FFT overhead, zero state drift across seek/pause/export.
 */
export function extractWaveformPeaks(samples, sampleRate, tSec, cfg = PEAK_WAVE_CONFIG) {
  const { NB, WIN_SEC, PEAK_REF, GAMMA } = cfg;
  const out = new Float32Array(NB);
  if (!samples || !samples.length || !sampleRate) return out;

  const halfWin = Math.floor((WIN_SEC * sampleRate) / 2);
  const center = Math.floor(tSec * sampleRate);
  const start = center - halfWin;
  const total = halfWin * 2;
  const len = samples.length;

  for (let b = 0; b < NB; b++) {
    const s0 = start + Math.floor((b * total) / NB);
    const s1 = start + Math.floor(((b + 1) * total) / NB);
    const a = Math.max(0, s0);
    const z = Math.min(len, s1);
    let peak = 0;
    for (let i = a; i < z; i++) {
      const v = Math.abs(samples[i]);
      if (v > peak) peak = v;
    }
    const norm = Math.max(0, Math.min(1, peak / PEAK_REF));
    out[b] = Math.pow(norm, GAMMA);
  }
  return out;
}

/**
 * Draw crisp pure-white rounded capsule bars centered in (x, y, width, height).
 * Works identically on live preview Canvas and offscreen MP4 export Canvas.
 */
export function renderPeakNeedleWave(ctx, spikyPeaks, opts = {}) {
  const cfg = { ...PEAK_WAVE_CONFIG, ...(opts.cfg || {}) };
  const { W, H, CY, NB, X0, X1, MAXH, BW, MIN_RATIO } = cfg;

  const targetW = opts.width ?? W;
  const targetH = opts.height ?? H;
  const targetX = opts.x ?? 0;
  const targetY = opts.y ?? 0;

  const sx = targetW / W;
  const sy = targetH / H;
  const pitch = (X1 - X0) / NB;
  const bwPx = Math.max(1.0, BW * sx);
  const radius = bwPx / 2;

  ctx.save();
  ctx.translate(targetX, targetY);

  // Subtle shadow only for legibility on bright frames (no blurry glow)
  if (opts.shadow !== false) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
    ctx.shadowBlur = 2.0 * sy;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 1.0 * sy;
  }

  ctx.fillStyle = opts.color ?? "#FFFFFF";

  for (let b = 0; b < NB; b++) {
    const cx = (X0 + (b + 0.5) * pitch) * sx;
    const v = Math.max(0, Math.min(1, spikyPeaks[b] || 0));
    const half = (MIN_RATIO + (1 - MIN_RATIO) * v) * MAXH * sy;
    const xL = cx - bwPx / 2;
    const yT = CY * sy - half;
    const barH = Math.max(bwPx, half * 2);

    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(xL, yT, bwPx, barH, radius);
    } else {
      const r = Math.min(radius, barH / 2);
      ctx.moveTo(xL + r, yT);
      ctx.lineTo(xL + bwPx - r, yT);
      ctx.quadraticCurveTo(xL + bwPx, yT, xL + bwPx, yT + r);
      ctx.lineTo(xL + bwPx, yT + barH - r);
      ctx.quadraticCurveTo(xL + bwPx, yT + barH, xL + bwPx - r, yT + barH);
      ctx.lineTo(xL + r, yT + barH);
      ctx.quadraticCurveTo(xL, yT + barH, xL, yT + barH - r);
      ctx.lineTo(xL, yT + r);
      ctx.quadraticCurveTo(xL, yT, xL + r, yT);
    }
    ctx.fill();
  }

  ctx.restore();
}

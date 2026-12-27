const NB = 44;
const MAX_DOTS = 8;
const FFT_SIZE = 2048;
const FPS = 30;
const clamp = value => Math.min(1, Math.max(0, value));

// Produce one immutable spectrum per video frame, independent of playback order.
export function analyzeDotSpectrum(samples, sampleRate) {
  const count = Math.ceil(samples.length * FPS / sampleRate);
  const frames = new Float32Array(count * NB);
  const real = new Float64Array(FFT_SIZE);
  const imag = new Float64Array(FFT_SIZE);
  const window = Float64Array.from(real, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / (FFT_SIZE - 1)));
  const cos = Float64Array.from(real, (_, i) => Math.cos(-2 * Math.PI * i / FFT_SIZE));
  const sin = Float64Array.from(real, (_, i) => Math.sin(-2 * Math.PI * i / FFT_SIZE));
  const reversed = new Uint16Array(FFT_SIZE);
  for (let i = 1; i < FFT_SIZE; i++) {
    reversed[i] = (reversed[i >> 1] >> 1) | ((i & 1) * FFT_SIZE / 2);
  }
  const edges = Array.from({length: NB + 1}, (_, i) => 60 * (10000 / 60) ** (i / NB) * FFT_SIZE / sampleRate);
  const bands = edges.slice(0, -1).map((edge, b) => {
    const first = Math.ceil(edge), end = Math.ceil(edges[b + 1]);
    const nearest = Math.round((edge + edges[b + 1]) / 2);
    return {
      from: end > first ? first : nearest, to: end > first ? end : nearest + 1,
      boost: 1 + b / NB * 1.4,
      arch: .55 + .45 * Math.sin(Math.PI * (b + .5) / NB) ** .8
    };
  });
  const gain = 2 / window.reduce((sum, value) => sum + value, 0);
  for (let frame = 0; frame < count; frame++) {
    const start = Math.round(frame * sampleRate / FPS) - FFT_SIZE / 2;
    for (let i = 0; i < FFT_SIZE; i++) real[reversed[i]] = (samples[start + i] ?? 0) * window[i];
    imag.fill(0);
    for (let span = 2; span <= FFT_SIZE; span *= 2) {
      const half = span / 2, step = FFT_SIZE / span;
      for (let offset = 0; offset < FFT_SIZE; offset += span) {
        for (let j = 0; j < half; j++) {
          const i = offset + j, k = i + half;
          const c = cos[j * step], s = sin[j * step];
          const re = real[k] * c - imag[k] * s, im = real[k] * s + imag[k] * c;
          real[k] = real[i] - re;
          imag[k] = imag[i] - im;
          real[i] += re;
          imag[i] += im;
        }
      }
    }
    for (let b = 0; b < NB; b++) {
      const {from, to, boost, arch} = bands[b];
      let peak = 0;
      for (let k = from; k < to; k++) peak = Math.max(peak, real[k] ** 2 + imag[k] ** 2);
      const val = Math.sqrt(peak) * gain;
      const norm = clamp((20 * Math.log10(Math.max(val * boost, 1e-5)) + 48) / 36) * arch;
      const target = norm ** 1.15;
      const previous = frame ? frames[(frame - 1) * NB + b] : 0;
      frames[frame * NB + b] = previous + (target - previous) * (target > previous ? .35 : .14);
    }
  }
  return frames;
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = ({data}) => {
    const frames = analyzeDotSpectrum(data.samples, data.sampleRate);
    self.postMessage(frames, [frames.buffer]);
  };
}

export function prepareDotSpectrum(pcm) {
  const samples = new Float32Array(pcm.length);
  for (let channel = 0; channel < pcm.numberOfChannels; channel++) {
    const data = pcm.getChannelData(channel);
    for (let i = 0; i < samples.length; i++) samples[i] += data[i] / pcm.numberOfChannels;
  }
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), {type:'module'});
    worker.onmessage = ({data}) => { worker.terminate(); resolve(data); };
    worker.onerror = event => { worker.terminate(); reject(new Error(event.message)); };
    worker.postMessage({samples, sampleRate:pcm.sampleRate}, [samples.buffer]);
  });
}

export function renderDotSpectrum(ctx, frames, time, {palette, color, size, power, position}) {
  const {width, height} = ctx.canvas;
  const scale = Math.min(width / 1280, height / 720);
  const unit = scale * size / 44;
  const cy = height - 48 * scale + height * (position - 97) / 100;
  const frame = Math.max(0, Math.min(frames.length / NB - 1, Math.floor(time * FPS + 1e-7)));
  const customRgb = palette === 'custom'
    ? [1, 3, 5].map(start => parseInt(color.slice(start, start + 2), 16)).join(',')
    : null;
  ctx.save();
  for (let b = 0; b < NB; b++) {
    const u = b / (NB - 1);
    const x = width / 2 + (b - (NB - 1) / 2) * 9 * unit;
    const level = clamp((frames[frame * NB + b] || 0) * power);
    const count = 1 + Math.round(level * (MAX_DOTS - 1));
    for (let row = 0; row < count; row++) {
      const offset = row - (count - 1) / 2;
      const d = Math.abs(offset) * 2;
      const alpha = 1 - .25 * d / MAX_DOTS;
      const y = cy + offset * 4.6 * unit;
      ctx.beginPath();
      ctx.arc(x, y + scale, 1.8 * unit, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.33)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, 1.8 * unit, 0, Math.PI * 2);
      if (palette === 'gold') ctx.fillStyle = `hsla(${42 + 10*u},92%,${62 + 22*(1-d/MAX_DOTS)}%,${alpha})`;
      else if (palette === 'rainbow') ctx.fillStyle = `hsla(${18+300*u},90%,68%,${alpha})`;
      else if (palette === 'custom') ctx.fillStyle = `rgba(${customRgb},${alpha})`;
      else ctx.fillStyle = `rgba(255,255,255,${alpha})`;
      ctx.fill();
    }
  }
  ctx.restore();
}

// Build the export timestamps from decoded PCM sample indices.
// The renderer consumes sourceTime; the muxer consumes timestamp and duration.
export function createLyricTimeline({sampleRate, sampleLength, start = 0, end = sampleLength / sampleRate, fps = 30}) {
  const firstSample = Math.round(start * sampleRate);
  const endSample = Math.min(sampleLength, Math.round(end * sampleRate));
  if (!Number.isInteger(sampleRate) || sampleRate <= 0 ||
      !Number.isInteger(sampleLength) || sampleLength <= 0 ||
      !Number.isFinite(start) || !Number.isFinite(end) || start < 0 ||
      !Number.isInteger(fps) || fps <= 0 || endSample <= firstSample) {
    throw new RangeError('Invalid lyric export time range');
  }
  const sampleCount = endSample - firstSample;
  const duration = sampleCount / sampleRate;
  const frameCount = Math.ceil(sampleCount * fps / sampleRate);
  function* frames() {
    for (let index = 0; index < frameCount; index++) {
      const timestamp = index / fps;
      const nextTimestamp = index + 1 === frameCount ? duration : (index + 1) / fps;
      yield {timestamp, duration: nextTimestamp - timestamp, sourceTime: firstSample / sampleRate + timestamp};
    }
  }
  return {firstSample, endSample, sampleCount, duration, frameCount, frames};
}

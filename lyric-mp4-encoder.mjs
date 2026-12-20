import { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output } from './package/dist/bundles/mediabunny.min.mjs';
import { createLyricTimeline } from './lyric-mp4-timeline.mjs';

// AAC is the production default for MP4. Opus-in-MP4 is only used when the
// browser cannot encode AAC (some Linux Chromium builds lack it).
const AUDIO_CODECS = [
  {name: 'aac', codec: 'mp4a.40.2', bitrate: 128000},
  {name: 'opus', codec: 'opus', bitrate: 128000},
];

export async function chooseAudioCodec({sampleRate, numberOfChannels, preferred = 'aac'}) {
  const order = preferred === 'opus' ? [AUDIO_CODECS[1], AUDIO_CODECS[0]] : AUDIO_CODECS;
  for (const option of order) {
    if (typeof AudioEncoder === 'undefined') continue;
    try {
      const result = await AudioEncoder.isConfigSupported({codec: option.codec, sampleRate, numberOfChannels, bitrate: option.bitrate});
      if (result.supported) return option;
    } catch { /* try the next codec */ }
  }
  return null;
}

export async function encodeLyricMp4({canvas, pcm, start, end, bitrate, signal, drawFrame}) {
  const timeline = createLyricTimeline({
    sampleRate: pcm.sampleRate, sampleLength: pcm.length, start, end
  });
  const numberOfChannels = Math.min(2, pcm.numberOfChannels);
  const audioOption = await chooseAudioCodec({sampleRate: pcm.sampleRate, numberOfChannels});
  if (!audioOption) throw new Error('이 브라우저에서는 MP4 음원(AAC/Opus) 인코딩을 지원하지 않습니다. WebM을 선택하거나 최신 Edge/Chrome을 사용하세요.');
  const target = new BufferTarget();
  const output = new Output({format:new Mp4OutputFormat(), target});
  const video = new CanvasSource(canvas, {codec:'avc', bitrate});
  const audio = new AudioBufferSource({codec:audioOption.name, bitrate:audioOption.bitrate});
  // No frameRate metadata: keeps the MP4 video timescale fine (57600) so the
  // last frame's sub-frame duration survives instead of rounding to 1/30 s.
  output.addVideoTrack(video);
  output.addAudioTrack(audio);
  await output.start();
  try {
    for (let first = timeline.firstSample; first < timeline.endSample; first += pcm.sampleRate) {
      signal.throwIfAborted();
      const length = Math.min(pcm.sampleRate, timeline.endSample - first);
      const slice = new AudioBuffer({length, sampleRate:pcm.sampleRate, numberOfChannels});
      for(let ch=0; ch<numberOfChannels; ch++) {
        slice.copyToChannel(pcm.getChannelData(ch).subarray(first, first + length), ch);
      }
      await audio.add(slice);
    }
    audio.close();
    for (const frame of timeline.frames()) {
      signal.throwIfAborted();
      await drawFrame(frame.sourceTime);
      await video.add(frame.timestamp, frame.duration);
    }
    video.close();
    await output.finalize();
    return {blob:new Blob([target.buffer], {type:'video/mp4'}), audioCodec:audioOption.name, timeline};
  } catch (error) {
    await output.cancel().catch(()=>{});
    throw error;
  }
}

export function createTimedWave(pcm) {
  const size = 2048, real = new Float64Array(size), imag = new Float64Array(size);
  const time = new Float64Array(size), previous = new Float64Array(size / 2);
  const channels = Array.from({length:pcm.numberOfChannels}, (_,i) => pcm.getChannelData(i));
  return {
    fftSize: size,
    frequencyBinCount: size / 2,
    smoothingTimeConstant: 0.18,
    minDecibels: -85,
    maxDecibels: -15,
    setTime(seconds) {
      const end = Math.round(seconds * pcm.sampleRate);
      for (let i=0; i<size; i++) {
        const index = end - size + i;
        time[i] = channels.reduce((sum,ch)=>sum+(ch[index] ?? 0),0)/channels.length;
        real[i] = time[i] * (.42 - .5 * Math.cos(2*Math.PI*i/size) + .08 * Math.cos(4*Math.PI*i/size));
        imag[i] = 0;
      }
      for (let i=1,j=0; i<size; i++) {
        let bit=size>>1;
        while (j & bit) {j^=bit; bit>>=1;}
        j^=bit;
        if(i<j) [real[i],real[j]]=[real[j],real[i]];
      }
      for(let span=2;span<=size;span*=2) {
        const half=span/2;
        for(let j=0;j<half;j++) {
          const c=Math.cos(-2*Math.PI*j/span),s=Math.sin(-2*Math.PI*j/span);
          for(let i=j;i<size;i+=span) {
            const k=i+half, r=real[k]*c-imag[k]*s, m=real[k]*s+imag[k]*c;
            real[k]=real[i]-r;imag[k]=imag[i]-m;real[i]+=r;imag[i]+=m;
          }
        }
      }
      for(let i=0;i<previous.length;i++) previous[i]=.8*previous[i]+.2*Math.hypot(real[i],imag[i])/size;
    },
    getByteFrequencyData(out) {
      for(let i=0;i<out.length;i++) out[i]=Math.max(0,Math.min(255,255*(20*Math.log10(previous[i])+100)/70));
    },
    getByteTimeDomainData(out) {
      for(let i=0;i<out.length;i++) out[i]=Math.max(0,Math.min(255,128*(time[i]+1)));
    }
  };
}

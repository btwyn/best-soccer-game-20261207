// Every sound is synthesised with WebAudio: whistles, boot on ball, post ping,
// crowd swell and the goal horn. No audio files, no network.
export function createAudio() {
  let ctx = null;
  let master = null;
  let crowdGain = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    startCrowd();
    return true;
  }

  function noiseBuffer(seconds) {
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  function startCrowd() {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(3);
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 700;
    filter.Q.value = 0.4;
    crowdGain = ctx.createGain();
    crowdGain.gain.value = 0.015;
    src.connect(filter).connect(crowdGain).connect(master);
    src.start();
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (!ensure()) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function burst(dur, freq, vol, type = 'lowpass') {
    if (!ensure()) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(dur);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(gain).connect(master);
    src.start(t);
  }

  return {
    unlock: ensure,
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    get muted() { return muted; },
    /** Crowd bed level 0..1, driven by momentum and big moments. */
    setCrowd(level) {
      if (crowdGain) crowdGain.gain.setTargetAtTime(0.012 + level * 0.05, ctx.currentTime, 0.4);
    },
    whistle(long = false) {
      if (!ensure()) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = 2350;
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 38;
      lfoGain.gain.value = 260;
      lfo.connect(lfoGain).connect(osc.frequency);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.06, t + 0.02);
      gain.gain.setValueAtTime(0.06, t + (long ? 0.55 : 0.16));
      gain.gain.exponentialRampToValueAtTime(0.0001, t + (long ? 0.7 : 0.24));
      osc.connect(gain).connect(master);
      osc.start(t); lfo.start(t);
      osc.stop(t + 0.8); lfo.stop(t + 0.8);
    },
    kick(power = 0.5) { burst(0.09, 320 + power * 500, 0.12 + power * 0.2); },
    bounce() { burst(0.06, 500, 0.05); },
    post() { tone(1180, 0.5, 'sine', 0.14, 900); tone(1760, 0.35, 'sine', 0.06, 1400); },
    tackle() { burst(0.14, 260, 0.16); },
    cheer(big = false) {
      burst(big ? 2.4 : 1.1, 1100, big ? 0.34 : 0.16, 'bandpass');
      if (big) { tone(392, 0.5, 'triangle', 0.12); setTimeout(() => tone(523, 0.6, 'triangle', 0.12), 130); setTimeout(() => tone(659, 0.9, 'triangle', 0.14), 260); }
    },
    groan() { burst(1.2, 420, 0.18, 'bandpass'); tone(220, 0.7, 'sine', 0.05, 165); },
    click() { tone(660, 0.06, 'triangle', 0.07); },
    card() { tone(880, 0.12, 'square', 0.05); },
  };
}

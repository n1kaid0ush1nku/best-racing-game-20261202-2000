// Every sound is synthesized with WebAudio: no audio files, nothing loaded. The context
// is created on the first user gesture (browsers block audio before one). The engine is
// one sawtooth that stays alive and follows the player's speed; everything else is a
// short oscillator or filtered-noise envelope, built and thrown away.

export function createAudio() {
  let context = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let engineFilter = null;
  let skidSource = null;
  let skidGain = null;
  let muted = false;

  /** Call from any user gesture; creating the context earlier is refused by the browser. */
  function ensure() {
    if (context !== null) {
      if (context.state === 'suspended') context.resume();
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = 0.4;
    master.connect(context.destination);
    // The engine: a sawtooth through a lowpass, quiet at idle and louder with speed.
    engineOsc = context.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    engineFilter = context.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = context.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
    // The skid: looped white noise through a bandpass, silent until a drift starts.
    const length = context.sampleRate;
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < length; index += 1) data[index] = Math.random() * 2 - 1;
    skidSource = context.createBufferSource();
    skidSource.buffer = buffer;
    skidSource.loop = true;
    const skidFilter = context.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 900;
    skidFilter.Q.value = 1.2;
    skidGain = context.createGain();
    skidGain.gain.value = 0;
    skidSource.connect(skidFilter);
    skidFilter.connect(skidGain);
    skidGain.connect(master);
    skidSource.start();
  }

  function tone({ type, from, to, duration, volume, delay = 0 }) {
    if (context === null || muted) return;
    const start = context.currentTime + delay;
    const osc = context.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + duration);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  function noise({ duration, volume, frequency, delay = 0 }) {
    if (context === null || muted) return;
    const start = context.currentTime + delay;
    const length = Math.max(1, Math.floor(context.sampleRate * duration));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < length; index += 1) {
      data[index] = (Math.random() * 2 - 1) * (1 - index / length);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = frequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(start);
  }

  return {
    ensure,
    /** The engine follows speed: pitch and loudness rise together, and it drops an octave at idle. */
    setEngine(speedFraction, racing) {
      if (context === null || engineOsc === null) return;
      const target = racing && !muted ? 0.05 + speedFraction * 0.075 : 0;
      engineGain.gain.setTargetAtTime(target, context.currentTime, 0.08);
      engineOsc.frequency.setTargetAtTime(55 + speedFraction * 165, context.currentTime, 0.08);
      engineFilter.frequency.setTargetAtTime(420 + speedFraction * 1400, context.currentTime, 0.1);
    },
    /** The skid loop fades in while the player drifts, out the moment it stops. */
    setSkid(on) {
      if (context === null || skidGain === null) return;
      skidGain.gain.setTargetAtTime(on && !muted ? 0.06 : 0, context.currentTime, 0.05);
    },
    /** Countdown beep: low for the red lights, high for green. */
    beep(green) {
      tone({ type: 'square', from: green ? 880 : 440, to: green ? 880 : 440, duration: green ? 0.35 : 0.14, volume: 0.3 });
    },
    /** Boost: a rising filtered whoosh. */
    boost() {
      noise({ duration: 0.5, volume: 0.35, frequency: 2600 });
      tone({ type: 'sawtooth', from: 220, to: 660, duration: 0.4, volume: 0.12 });
    },
    /** A bump: a low thump when two cars touch. */
    bump() {
      tone({ type: 'sine', from: 140, to: 60, duration: 0.16, volume: 0.4 });
      noise({ duration: 0.12, volume: 0.2, frequency: 500 });
    },
    /** Finish: a rising four-note fanfare. */
    fanfare() {
      const notes = [523, 659, 784, 1047];
      notes.forEach((note, index) => {
        tone({ type: 'triangle', from: note, to: note, duration: 0.28, volume: 0.4, delay: index * 0.13 });
      });
    },
    toggleMute() {
      muted = !muted;
      if (master !== null) master.gain.value = muted ? 0 : 0.4;
      return muted;
    },
  };
}

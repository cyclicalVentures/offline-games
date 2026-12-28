/** The microphone and speaker of one test phone. sound-air.ts loads this into the page and passes the sound on. */
(() => {
  if (window.soundAir || !window.MediaDevices) return;
  const state = { permission: 'granted', noise: 0, echo: 0, delayMs: 10, ...window.soundAirStart };
  const kept = 'sound-air';
  try {
    // What the test changed later outlives a reload of the page.
    Object.assign(state, JSON.parse(sessionStorage.getItem(kept) ?? '{}'));
  } catch {
    /* A page without storage. */
  }
  const statuses = new Set();
  const microphones = new Set();
  const passedOn = new WeakSet();
  const note = (what) => void window.airNote?.(what).catch(() => {});
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));

  const query = window.Permissions?.prototype.query;
  if (query) Permissions.prototype.query = function (wanted) {
    if (wanted?.name !== 'microphone') return query.call(this, wanted);
    const status = new EventTarget();
    status.onchange = null;
    Object.defineProperty(status, 'state', { get: () => state.permission });
    status.addEventListener('change', (event) => status.onchange?.(event));
    statuses.add(status);
    return Promise.resolve(status);
  };

  // Feed the capture worklet from the clock of the receiving page. A second audio
  // context in between would drop samples, which no real microphone does.
  class Track extends EventTarget {
    kind = 'audio';
    readyState = 'live';
    muted = false;
    enabled = true;
    getSettings = () => ({});
    stop() {
      if (this.readyState === 'ended') return;
      this.readyState = 'ended';
      note('closed');
    }
  }
  const tracks = new WeakMap();
  const capture = MediaDevices.prototype.getUserMedia;
  Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
    configurable: true,
    value: async (constraints) => {
      // Only the microphone is simulated. A WebKit test camera opens up
      // actual local ICE candidates on each fresh document.
      if (constraints?.video && !constraints.audio) return capture.call(navigator.mediaDevices, constraints);
      // Counted before anything else: the app wanted the microphone, whatever comes of it.
      await window.airNote(navigator.userActivation?.isActive === false ? 'asked without a tap' : 'asked');
      const { permission } = state;
      await wait(permission === 'prompt' ? 400 : 60);
      if (permission === 'denied') throw new DOMException('Permission denied', 'NotAllowedError');
      await window.airNote('opened');
      const stream = new MediaStream();
      const track = new Track();
      tracks.set(stream, track);
      stream.getTracks = stream.getAudioTracks = () => [track];
      return stream;
    },
  });
  const nativeSource = AudioContext.prototype.createMediaStreamSource;
  AudioContext.prototype.createMediaStreamSource = function (stream) {
    const track = tracks.get(stream);
    if (!track) return nativeSource.call(this, stream);
    const input = this.createGain();
    // Something has to play all the time or the worklet gets no blocks.
    const hiss = this.createBuffer(1, 2 * this.sampleRate, this.sampleRate);
    const samples = hiss.getChannelData(0);
    for (let i = 0; i < samples.length; i++)
      samples[i] = Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
    const source = this.createBufferSource();
    source.buffer = hiss;
    source.loop = true;
    const level = this.createGain();
    level.gain.value = state.noise;
    source.connect(level).connect(input);
    passedOn.add(source);
    source.start();
    for (const old of microphones) if (old.track.readyState === 'ended') microphones.delete(old);
    microphones.add({ context: this, input, track, level });
    return input;
  };

  const playing = new Map();
  const play = ({ id, rate, pcm }, gain) => {
    const samples = new Float32Array(Uint8Array.from(atob(pcm), (c) => c.charCodeAt(0)).buffer);
    let heard = 0;
    for (const { context, input, track } of microphones) {
      if (track.readyState === 'ended' || context.state !== 'running') continue;
      const buffer = context.createBuffer(1, samples.length, rate);
      buffer.copyToChannel(samples, 0);
      const source = context.createBufferSource();
      passedOn.add(source);
      source.buffer = buffer;
      const level = context.createGain();
      level.gain.value = gain;
      source.connect(level).connect(input);
      const sources = playing.get(id) ?? playing.set(id, new Set()).get(id);
      sources.add(source);
      source.onended = () => {
        source.disconnect();
        level.disconnect();
        sources.delete(source);
        if (!sources.size) playing.delete(id);
      };
      source.start(context.currentTime + state.delayMs / 1000);
      heard++;
    }
    return heard;
  };
  window.soundAir = {
    set(change) {
      const before = state.permission;
      Object.assign(state, change);
      sessionStorage.setItem(kept, JSON.stringify(state));
      for (const { level } of microphones) level.gain.value = state.noise;
      if (state.permission !== before) for (const status of statuses) status.dispatchEvent(new Event('change'));
    },
    play,
    cut(id) {
      for (const source of playing.get(id) ?? []) source.stop();
    },
    /** Microphones that are open in this page right now. */
    get open() {
      return [...microphones].filter((m) => m.track.readyState === 'live').length;
    },
  };

  // Take the sound after the app's own volume, and keep the computer that runs this silent.
  const outputs = new WeakMap();
  const connect = AudioBufferSourceNode.prototype.connect;
  AudioBufferSourceNode.prototype.connect = function (node, ...rest) {
    if (node instanceof GainNode) outputs.set(this, node);
    return connect.call(this, node, ...rest);
  };
  const sent = new WeakMap();
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...when) {
    // Game sounds play through here as well. They count too: a real room does not sort them out.
    if (this.buffer && !passedOn.has(this) && !this.loop) {
      const volume = outputs.get(this)?.gain.value ?? 1;
      const samples = this.buffer.getChannelData(0).map((sample) => sample * volume);
      const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
      let text = '';
      for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
      const id = Math.random().toString(36).slice(2);
      sent.set(this, id);
      const sound = { id, rate: this.buffer.sampleRate, pcm: btoa(text), volume };
      void window.airPlay(sound).catch(() => {});
      if (state.echo) play(sound, state.echo);
      this.disconnect();
    }
    start.apply(this, when);
  };
  // Someone may leave in the middle of a message.
  const stop = AudioScheduledSourceNode.prototype.stop;
  AudioScheduledSourceNode.prototype.stop = function (...when) {
    const id = sent.get(this);
    if (id) {
      void window.airCut(id).catch(() => {});
      window.soundAir.cut(id);
    }
    stop.apply(this, when);
  };
})();

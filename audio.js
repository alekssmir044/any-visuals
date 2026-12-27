// Short windows track percussion. A longer window resolves individual bass notes.
const FAST_FFT = 1024, BASS_FFT = 4096;

// One reusable media source per element. A new analysis graph clears FFT history
// when switching sources, without requiring an AudioWorklet or a local server.
window.AudioInput = class AudioInput {
  constructor(mediaElement) {
    this.media = mediaElement;
    this.volume = 1;
    this.revision = 0;
    this.otherChannel = new Float32Array(BASS_FFT / 2);
    this.frame = {
      db: new Float32Array(FAST_FFT / 2).fill(-Infinity),
      detail: new Float32Array(BASS_FFT / 2).fill(-Infinity),
      left: new Float32Array(FAST_FFT),
      right: new Float32Array(FAST_FFT),
      sampleRate: 0
    };
  }

  async resume() {
    this.context ??= new (window.AudioContext || window.webkitAudioContext)();
    this.frame.sampleRate = this.context.sampleRate;
    await this.context.resume();
  }

  #check(revision) {
    if (revision !== this.revision) throw new DOMException('Источник изменился', 'AbortError');
  }

  cancelPending() {
    ++this.revision;
    if (!this.graph) this.context?.suspend();
  }

  async useFile(file) {
    const revision = ++this.revision;
    await this.resume();
    this.#check(revision);
    this.fileSource ??= this.context.createMediaElementSource(this.media);
    const url = URL.createObjectURL(file);
    this.#disconnect();
    this.url = url;
    this.media.src = url;
    this.#connect(this.fileSource);
  }

  async capture(kind) {
    const devices = navigator.mediaDevices;
    const system = kind === 'system';
    if (!(system ? devices?.getDisplayMedia : devices?.getUserMedia)) {
      throw new DOMException('Источник недоступен', 'NotSupportedError');
    }
    const revision = ++this.revision;
    const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 } };
    // Both calls must start inside the button's activation, before any await.
    const ready = this.resume().catch(error => error);
    let stream;
    try {
      let controller;
      if (system && window.CaptureController?.prototype.setFocusBehavior) {
        controller = new CaptureController();
        controller.setFocusBehavior('focus-capturing-application');
      }
      stream = system ? await devices.getDisplayMedia({
        controller,
        audio: { ...audio, suppressLocalAudioPlayback: false },
        video: { displaySurface: 'monitor', frameRate: { ideal: 1 } },
        systemAudio: 'include', windowAudio: 'system',
        selfBrowserSurface: 'exclude', surfaceSwitching: 'exclude'
      }) : await devices.getUserMedia({ audio });
      // The chooser requires video. Discard it without ever reading a frame.
      const surface = stream.getVideoTracks()[0]?.getSettings().displaySurface;
      for (const track of stream.getVideoTracks()) track.stop();
      const failure = await ready;
      if (failure) throw failure;
      this.#check(revision);
      const track = stream.getAudioTracks().find(track => track.readyState === 'live');
      if (!track) throw new DOMException('Нет аудиодорожки', 'NoAudioError');
      const source = this.context.createMediaStreamSource(stream);
      this.#disconnect();
      this.stream = stream;
      this.#connect(source);
      track.onended = () => {
        if (this.stream !== stream) return;
        this.stop();
        this.onended?.(kind);
      };
      return surface;
    } catch (error) {
      stream?.getTracks().forEach(track => track.stop());
      this.#check(revision);
      if (stream && this.stream === stream) this.#disconnect();
      if (!this.graph) this.context?.suspend();
      throw error;
    }
  }

  #connect(source) {
    const ctx = this.context;
    const analyser = size => {
      const node = ctx.createAnalyser();
      node.fftSize = size;
      node.smoothingTimeConstant = 0; // Envelope applies time-based smoothing once.
      return node;
    };
    // Explicit stereo with speaker mixing duplicates a mono input before splitting.
    const stereo = ctx.createGain();
    stereo.channelCountMode = 'explicit';
    stereo.channelCount = 2;
    const split = ctx.createChannelSplitter(2);
    const dbL = analyser(FAST_FFT), dbR = analyser(FAST_FFT);
    const detailL = analyser(BASS_FFT), detailR = analyser(BASS_FFT);
    source.connect(stereo);
    stereo.connect(split);
    for (const node of [dbL, detailL]) split.connect(node, 0);
    for (const node of [dbR, detailR]) split.connect(node, 1);
    this.graph = { source, stereo, split, dbL, dbR, detailL, detailR };

    // Only the file has an output path. Volume never affects the analysis.
    if (source === this.fileSource) {
      const output = this.graph.output = ctx.createGain();
      output.gain.value = this.volume;
      stereo.connect(output).connect(ctx.destination);
    }
  }

  setVolume(value) {
    this.volume = Math.min(1, Math.max(0, value));
    this.graph?.output?.gain.setTargetAtTime(this.volume, this.context.currentTime, 0.008);
  }

  // Use the louder channel at each frequency so opposite phases don't cancel.
  #spectrum(left, right, result) {
    left.getFloatFrequencyData(result);
    right.getFloatFrequencyData(this.otherChannel);
    for (let i = 0; i < result.length; i++) result[i] = Math.max(result[i], this.otherChannel[i]);
  }

  read() {
    const graph = this.graph, frame = this.frame;
    if (graph) {
      this.#spectrum(graph.dbL, graph.dbR, frame.db);
      this.#spectrum(graph.detailL, graph.detailR, frame.detail);
      graph.dbL.getFloatTimeDomainData(frame.left);
      graph.dbR.getFloatTimeDomainData(frame.right);
    }
    return frame;
  }

  clearFrame() {
    this.frame.db.fill(-Infinity);
    this.frame.detail.fill(-Infinity);
    this.frame.left.fill(0);
    this.frame.right.fill(0);
    return this.frame;
  }

  #disconnect() {
    if (this.graph) {
      Object.values(this.graph).forEach(node => node.disconnect());
      this.graph = null;
      this.clearFrame();
    }
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
    if (this.url) {
      this.media.pause();
      this.media.removeAttribute('src');
      this.media.load();
      URL.revokeObjectURL(this.url);
      this.url = null;
    }
  }

  stop() {
    ++this.revision;
    this.#disconnect();
    this.context?.suspend();
  }
};

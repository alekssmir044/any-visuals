(() => {
  'use strict';
  const { sin, cos, exp, log, max, min, pow, sqrt } = Math;
  const unit = x => max(0, min(1, x));
  const mix = (a, b, t) => a + (b - a) * t;
  const follow = (a, b, dt, rise, fall) => mix(a, b, 1 - exp(-dt * (b > a ? rise : fall)));
  const N = 300;
  const position = hz => log(hz / 20) / log(1000);
  const edges = Float32Array.from({ length: N + 1 }, (_, i) => 20 * pow(1000, i / N));

  // Measure the loudest frequency inside each log-spaced bar. Interpolate
  // narrow bass bars between FFT samples instead of showing empty bins.
  function sample(data, start, end) {
    const first = Math.floor(start);
    if (first < 0 || first >= data.length - 1) return -140;
    if (end - start < 1) {
      return mix(max(-140, data[first]), max(-140, data[first + 1]), start - first);
    }
    let peak = -140;
    for (let i = first; i < min(data.length, end); i++) peak = max(peak, data[i]);
    return peak;
  }

  function analyse(frame, signal) {
    const { db, detail, sampleRate, left, right } = frame;
    const bin = sampleRate / (2 * detail.length);
    const ratio = db.length / detail.length;
    let strongest = -Infinity, index = 0;
    for (let i = Math.ceil(20 / bin); i < detail.length && i * bin <= 20000; i++) {
      if (detail[i] > strongest) { strongest = detail[i]; index = i; }
    }
    const a = detail[index - 1], b = detail[index], c = detail[index + 1];
    const offset = .5 * (a - c) / (a - 2 * b + c);
    signal.hz = strongest > -96 ? (index + (Number.isFinite(offset) ? max(-.5, min(offset, .5)) : 0)) * bin : 0;
    for (let i = 0; i < N; i++) {
      const start = edges[i] / bin, end = edges[i + 1] / bin;
      const fast = sample(db, start * ratio, end * ratio);
      const value = edges[i] < 850 ? mix(sample(detail, start, end), fast, unit((edges[i] - 330) / 520)) : fast;
      signal.db[i] = value + 13.55;
    }
    let sum = 0;
    for (let i = 0; i < left.length; i++) sum += left[i] * left[i] + right[i] * right[i];
    signal.rms = sqrt(sum / (left.length * 2));
  }

  // Silent demo: a changing harmonic floor and short bursts, no audio source.
  const accents = [1, .2, .46, .21, .94, .24, .65, .12, 1, .21, .58, .38, .85, .42, .25, .6];
  function preview(t, signal) {
    const phase = t * 4.1, step = Math.floor(phase), f = phase - step;
    const kick = accents[step % 16] * exp(-3.9 * f);
    const hat = exp(-7 * f) * (step % 2 ? .77 : .2);
    const swell = .5 + .5 * sin(t * 2.5);
    const root = 48 + 55 * kick + 5 * sin(.89 * t);
    signal.hz = root;
    signal.rms = .024 + .22 * kick + .055 * swell + .08 * hat;
    const bass = position(root), voice = .42 + .08 * sin(t * 1.8);
    for (let i = 0; i < N; i++) {
      const u = i / N;
      const wave = 6 * sin(36 * u - 2 * t) + 6 * sin(67 * u + 2.8 * t) + 4 * sin(102 * u + t);
      const grain = 8 * sin(i * 5.67 + 2.7 * t) + 6 * sin(i * 12.21 - t * 5.4) + 4 * cos(i * 119.5 + t * 13);
      const low = (29 + 17 * kick) * exp(-((u - bass) ** 2) * 950);
      const mid = (18 + 13 * swell) * exp(-((u - voice) ** 2) * 192);
      const high = (15 + 23 * hat) * exp(-((u - .79 - .055 * cos(t)) ** 2) * 165);
      const edge = .35 + .65 * unit(u * 11) * unit((1 - u) * 9);
      const floor = -61 + 8 * swell + 9 * kick - 7 * u;
      const body = floor + wave + grain + mid + high;
      const drum = -74 + low * 1.24 + 6 * kick + grain * .3;
      signal.db[i] = mix(-78 + grain * .35, min(-13, max(body, drum)), edge);
    }
  }

  class Envelope {
    constructor() {
      this.bands = new Float32Array(N);
      this.peaks = new Float32Array(N);
      this.time = 0;
    }
    update(dt, signal, gain, reset = false) {
      let bass = 0, mid = 0, high = 0, onset = 0, maxBass = 0, maxMid = 0, maxHigh = 0;
      // Take most of a transient in one frame, then clear space for the next hit.
      const rise = 1 - exp(-dt * 108), fall = 1 - exp(-dt * 16);
      for (let i = 0; i < N; i++) {
        const target = unit((signal.db[i] + gain + 82) / 82);
        const delta = target - this.bands[i];
        const v = this.bands[i] = reset ? target : this.bands[i] + delta * (delta > 0 ? rise : fall);
        this.peaks[i] = reset ? v : max(v, this.peaks[i] - dt * .95);
        // Weight upward spectral changes by energy so the noise floor stays quiet.
        onset += max(0, delta - .04) * target * (i < 100 ? .087 : .027);
        if (i < 100) { bass += v * v; maxBass = max(maxBass, v); }
        else if (i < 200) { mid += v * v; maxMid = max(maxMid, v); }
        else { high += v * v; maxHigh = max(maxHigh, v); }
      }
      const level = unit(sqrt(signal.rms * pow(10, gain / 20) * 2.7));
      const hit = unit(onset + 3.2 * (level - (this.level || 0)));
      this.hit = reset ? 0 : max(hit, this.hit * exp(-dt * 11));
      this.level = reset ? level : follow(this.level, level, dt, 50, 16);
      this.bass = unit(.104 * sqrt(bass) + .42 * maxBass);
      this.mid = unit(.108 * sqrt(mid) + .38 * maxMid);
      this.high = unit(.12 * sqrt(high) + .4 * maxHigh);
      this.time += dt;
    }
  }

  // The gradient follows frequency, so the same note keeps its colour as
  // it changes level. The small peak markers fall more slowly than the bars.
  function palette(ctx, w) {
    const ink = ctx.createLinearGradient(0, 0, w, 0);
    for (const [at, color] of [[0,'#f6c177'],[.16,'#ebbcba'],[.32,'#eb6f92'],
        [.55,'#c4a7e7'],[.74,'#9ccfd8'],[.9,'#94bfeb'],[1,'#c4a7e7']]) ink.addColorStop(at, color);
    return ink;
  }

  class View {
    heights = new Float32Array(N);
    constructor(doc, model) {
      this.doc = doc;
      this.node = doc.getElementById('spectrum');
      this.ctx = this.node.querySelector('canvas').getContext('2d', {alpha:false});
      this.changed = () => {
        if (!doc.defaultView || doc.defaultView.closed) return;
        this.resize();
        model.draw();
      };
      this.checkDensity = () => {
        if (this.densityChanged) this.changed();
      };
      doc.defaultView.addEventListener('focus', this.checkDensity);
      this.observer = new doc.defaultView.ResizeObserver(this.changed);
      this.observer.observe(this.node);
      this.resize();
    }
    dispose() {
      this.observer.disconnect();
      this.doc.defaultView?.removeEventListener('focus', this.checkDensity);
      this.densityQuery?.removeEventListener('change', this.changed);
    }
    get densityChanged() {
      const view = this.doc.defaultView;
      return view && !view.closed && this.density !== (view.devicePixelRatio || 1);
    }
    resize() {
      // Moving a paused window between monitors can change its pixel density
      // without changing its CSS size or firing a ResizeObserver callback.
      const view = this.doc.defaultView;
      const density = view.devicePixelRatio || 1;
      if (density !== this.density) {
        this.density = density;
        this.densityQuery?.removeEventListener('change', this.changed);
        this.densityQuery = view.matchMedia('(resolution: ' + density + 'dppx)');
        this.densityQuery.addEventListener('change', this.changed);
      }
      const w = this.w = max(1, this.node.clientWidth), h = this.h = max(1, this.node.clientHeight);
      const dpr = min(density, 3, 5120 / w, 5120 / h, sqrt(10_000_000 / (w*h)));
      const ctx = this.ctx;
      ctx.canvas.width = Math.round(w * dpr);
      ctx.canvas.height = Math.round(h * dpr);
      ctx.setTransform(ctx.canvas.width / w, 0, 0, ctx.canvas.height / h, 0, 0);
      this.fadeScale = null;
      this.ink = palette(ctx, w);
      const sky = this.sky = ctx.createRadialGradient(w / 2, h * .48, 0, w / 2, h * .45, max(w, h) * .68);
      sky.addColorStop(0, '#302940');
      sky.addColorStop(.55, '#191724');
      sky.addColorStop(1, '#100f1b');
    }
    spectrum(m, floor, show) {
      const {ctx, w, h, ink} = this;
      const count = max(1, min(N, Math.floor(w / 4))), step = w / count;
      // Lift quieter bars and leave headroom for peaks and the frequency label.
      // The display curve never feeds back into the logo or the audio graph.
      const scale = max(1, min(floor * (w < h ? .84 : .94), floor - (show ? 8 : 50)));
      const heightAt = level => scale * level * (1 + .22 * (1 - level));
      const bw = max(1, step * .69);
      ctx.save();
      ctx.fillStyle = ink;
      ctx.globalAlpha = .68;
      // Separate rectangles keep the gradient on the fast Canvas path.
      // Clipping it to a 300-part path can stall the entire frame on WebKit.
      for (let i = 0; i < count; i++) {
        const left = Math.floor(i * N / count), end = Math.floor((i + 1) * N / count);
        let db = 0, peak = 0;
        for (let j = left; j < end; j++) {
          db = max(db, m.bands[j]);
          peak = max(peak, m.peaks[j]);
        }
        const x = step * (i + .5) - bw * .5;
        this.heights[i] = max(1, heightAt(db));
        if (peak > .025) ctx.fillRect(x, floor - heightAt(peak) - 3, bw, max(1, bw * .38));
      }
      if (this.fadeScale !== scale || this.fadeFloor !== floor) {
        this.fadeScale = scale;
        this.fadeFloor = floor;
        const fade = this.fade = ctx.createLinearGradient(0, floor - scale, 0, floor);
        fade.addColorStop(0, '#19172400');
        fade.addColorStop(.60, '#1917240f');
        fade.addColorStop(1, '#100f1bc8');
      }
      for (let pass = 0; pass < 2; pass++) {
        ctx.globalAlpha = pass ? 1 : .92;
        ctx.fillStyle = pass ? this.fade : ink;
        for (let i = 0; i < count; i++) {
          const height = this.heights[i];
          ctx.fillRect(step * (i + .5) - bw * .5, floor - height, bw, height);
        }
      }
      ctx.restore();
      if (show) return;
      ctx.fillStyle = '#e0def42a';
      ctx.fillRect(0, floor, w, 1);
      const ticks = w < 590 ? [20,100,500,2000,6000,20000] :
        [20,30,50,80,125,200,315,500,800,1250,2000,3150,5000,8000,12500,20000];
      ctx.font = (w < 700 ? '10px' : '11px') + ' Menlo, Consolas, monospace';
      ctx.textBaseline = 'middle';
      for (const hz of ticks) {
        const x = position(hz) * w;
        ctx.fillStyle = '#908caa9c';
        ctx.fillRect(x, floor, 1, 5);
        ctx.fillStyle = '#b7b2c9';
        ctx.textAlign = hz === 20 ? 'left' : hz === 20000 ? 'right' : 'center';
        const text = hz >= 1000 ? (hz / 1000) + 'k' : hz;
        ctx.fillText(text, max(8, min(w - 8, x)), (h + floor) * .5 + 2);
      }
    }
    get floor() {
      return this.h - (this.doc.body.classList.contains('show') ? 0 : this.h < 360 ? 26 : 36);
    }
    get logoPixels() {
      return Logo.scale(this.w, this.floor) * 520 * this.ctx.canvas.width / this.w;
    }
    draw(model) {
      const {ctx,w,h} = this;
      const m = model.motion, show = this.doc.body.classList.contains('show');
      ctx.fillStyle = this.sky;
      ctx.fillRect(0, 0, w, h);
      const floor = this.floor;
      this.spectrum(m, floor, show);
      model.logo.draw(ctx, w, floor, m);
      model.winter.draw(ctx, w, floor, m.time, m);
    }
  }

  window.Visuals = class Visuals {
    constructor() {
      this.logo = new Logo(() => this.draw());
      this.winter = new WinterStage(() => this.draw());
      this.motion = new Envelope();
      this.signal = { db: new Float32Array(N) };
      this.gain = 0;
      this.main = new View(document, this);
      this.hz = document.getElementById('hz');
      this.reset(null);
    }
    project(doc) {
      this.output?.dispose();
      this.output = doc ? new View(doc, this) : null;
      this.draw();
    }
    resize() {
      this.main.resize();
      this.output?.resize();
      this.draw();
    }
    setGain(gain) {
      this.gain = gain;
      this.motion.update(0, this.signal, gain, true);
      this.draw();
    }
    reset(frame) {
      this.tick(0, frame, true);
    }
    tick(dt, frame, reset = false) {
      if (frame) analyse(frame, this.signal);
      else preview(this.motion.time, this.signal);
      this.motion.update(dt, this.signal, this.gain, reset);
      this.logo.update(dt, this.motion);
      this.draw(reset);
    }
    draw(force = true) {
      const now = performance.now();
      const output = this.output && !this.output.doc.hidden ? this.output : null;
      // Some browser/display combinations report a new DPR before delivering
      // either a resize or media query event. Update before choosing the target.
      if (!document.hidden && this.main.densityChanged) this.main.resize();
      if (output?.densityChanged) output.resize();
      // Render once for the larger view, even on frames that skip the preview.
      this.logo.pixelBudget = max(document.hidden ? 0 : this.main.logoPixels, output?.logoPixels || 0);
      if (output) output.draw(this);
      if (document.hidden) return;
      if (force || !output || now >= this.nextPreview) {
        this.main.draw(this);
        this.nextPreview = now + 33;
      }
      if (!force && now < this.nextReadout) return;
      this.nextReadout = now + 110;
      const hz = this.signal.hz;
      this.hz.textContent = !hz ? '— Гц' : hz < 1000 ? hz.toFixed(1) + ' Гц' : (hz / 1000).toFixed(2) + ' кГц';
    }
  };
})();

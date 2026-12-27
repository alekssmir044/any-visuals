(() => {
  'use strict';
  const W = 1536, H = 720, WH = 256;
  const bg = '#191724', muted = '#b5afcb', grid = '#e0def420';
  const foam = '#9ccfd8', love = '#eb6f92', iris = '#c4a7e7', gold = '#f6c177';
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const mix = (a, b, t) => a + (b - a) * t;
  const scaleY = hz => Math.log10(20000 / hz) / 3;
  const frequency = t => 20000 * 0.001 ** t;
  const bins = Float32Array.from({ length: H }, (_, i) => frequency(i / (H - 1)));
  const byId = id => document.getElementById(id);
  const decibels = x => 20 * Math.log10(x);
  const asHz = hz => hz < 1000 ? Math.round(hz * 10) / 10 + ' Гц' : (hz / 1000).toFixed(2) + ' кГц';
  const stops = ['#191724', '#251e3b', '#49356f', '#835097', '#c2589e', '#eb6f92', '#ef9182', '#f6c177', '#ffdaa0', '#fff4d8'];
  document.querySelector('.legend i').style.background = 'linear-gradient(90deg, ' + stops.join(',') + ')';

  function palette(colors) {
    const bytes = colors.map(color => color.slice(1).match(/../g).map(c => parseInt(c, 16)));
    const rgba = new Uint8ClampedArray(256 * 4);
    for (let i = 0; i < 256; i++) {
      const t = (colors.length - 1) * i / 255, j = Math.min(colors.length - 2, Math.floor(t));
      for (let k = 0; k < 3; k++) rgba[i * 4 + k] = mix(bytes[j][k], bytes[j + 1][k], t - j);
      rgba[i * 4 + 3] = 255;
    }
    return new Uint32Array(rgba.buffer);
  }
  const heat = palette(stops);
  const timbre = palette([foam, '#82c6dc', iris, '#d18cc7', love, '#f58c89', gold]);
  const paper = palette([bg, bg])[0];

  // A silent, procedural preview. These are pixel envelopes, never audio samples.
  // Broad bursts and narrow, bending ridges emulate two different FFT time scales.
  let seed = 375;
  function noise() {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  }
  function ridge(levels, hz, db, width) {
    const center = scaleY(hz) * H;
    const end = Math.min(H, Math.ceil(center + 3 * width));
    for (let i = Math.max(0, Math.floor(center - 3 * width)); i < end; i++) {
      const x = (i - center) / width;
      levels[i] = Math.max(levels[i], db - 8 * x * x + 7 * noise());
    }
  }
  const grain = new Float32Array(H);
  const bursts = [1, .34, .68, .18, .83, .4, .26, .62, 1, .32, .52, .12, .89, .22, .45, .73];
  function preview(t, s) {
    const step = t * 4.1, n = Math.floor(step), age = step - n, k = n & 15;
    const swell = .5 + .5 * Math.sin(t * 2.67 + .8 * Math.cos(t * 4.1));
    const hit = bursts[k] * Math.exp(-age * (k % 4 === 0 ? 2.7 : 4.6));
    const wash = Math.exp(-((age - .56) ** 2) * 55) * (.44 + .48 * Math.sin(n * 6.7));
    const beat = (k % 4 + age) / 4;
    const air = .5 + .5 * Math.cos(t * 9.6 + Math.sin(t * 6.8));
    const energy = 14 * swell + 22 * Math.sqrt(hit) + 20 * wash + 8 * air - 5;
    const band = .16 + .045 * Math.cos(t * 4.5);
    let streak = 0;
    for (let y = 0; y < H; y++) {
      const v = y / H;
      grain[y] = grain[y] * .88 + (noise() - .5) * 8;
      streak = streak * .5 + (noise() - .5) * 12;
      const shape = (20 + 10 * air) * Math.max(0, 1 - 5.2 * Math.abs(v - band)) - 40 * Math.max(0, .08 - v) * 8;
      const floor = -86 + shape - 50 * Math.max(v - .42, 0) - 100 * Math.max(v - .7, 0);
      s.levels[y] = floor + energy + (noise() - .5) * 32 + grain[y] + streak;
    }
    const root = 46 + 90 * Math.exp(-beat * 25) + 1.5 * Math.sin(t * 4) + (k > 7 ? 8 : 0);
    for (let j = 1; j <= 13; j++) {
      const drop = Math.max(0, beat - .8) * (k === 3 || k === 15 ? 270 : 35);
      ridge(s.levels, root * j, -16 - 21 * Math.log(j) - 18 * beat - drop, 1.3 + 1.1 / j);
    }
    const bend = 158 + 30 * Math.sin(4.2 * t) + 18 * Math.sin(t * 7.3) + 58 * bursts[k] * Math.exp(-age * 7);
    for (let j = 1; j < 42; j++) {
      const waver = 1 + .011 * Math.sin(t * 36 + j * 2) + .005 * Math.cos(t * 84 + j) + noise() * .012;
      const db = -64 + 23 * swell + 20 * hit + 13 * Math.sin(j * 7.35 + t * 3.4) - j * .71 - 13 * noise();
      ridge(s.levels, bend * j * waver, db, .87 + noise() * 1.33);
    }
    const amp = clamp(.075 + .35 * swell + 1.1 * hit + .29 * wash + .21 * noise(), 0, .99);
    s.positive = amp * (.62 + .38 * noise());
    s.negative = amp * (.63 + .37 * noise());
    s.tint = clamp(.43 + .35 * Math.sin(t * 2.9) + .17 * Math.cos(t * 6.1) + hit * .44 + noise() * .1);
    s.peakL = amp;
    s.peakR = amp * (.86 + .13 * Math.sin(12 * t));
    s.hz = root;
    s.corr = .65 + .22 * Math.cos(t * 2.34);
  }

  // Blend a long FFT for low-frequency separation into a faster one for transients.
  function analyse(frame, s) {
    const { db, detail, sampleRate, left, right } = frame;
    const binWidth = sampleRate / (2 * detail.length);
    let strongest = -Infinity, index = 0;
    for (let i = Math.ceil(20 / binWidth); i < detail.length && i * binWidth <= 20000; i++) {
      if (detail[i] > strongest) { strongest = detail[i]; index = i; }
    }
    const a = detail[index - 1], b = detail[index], c = detail[index + 1];
    const offset = .5 * (a - c) / (a - 2 * b + c);
    s.hz = strongest > -96 ? (index + (Number.isFinite(offset) ? clamp(offset, -.5, .5) : 0)) * binWidth : 0;
    function sample(data, pos, end) {
      const j = Math.floor(pos);
      if (j >= data.length - 1) return -140;
      if (end - pos < 1) return mix(Math.max(-140, data[j]), Math.max(-140, data[j + 1]), pos - j);
      let value = -140;
      for (let bin = j; bin < end && bin < data.length; bin++) value = Math.max(value, data[bin]);
      return value;
    }
    let low = -120, high = -120;
    for (let i = 0; i < H; i++) {
      const hz = bins[i], pos = hz / binWidth, end = pos * 1.00965;
      const short = sample(db, pos / 4, end / 4);
      const value = (hz < 600 ? mix(sample(detail, pos, end), short, clamp((hz - 270) / 330)) : short) + 13.55;
      s.levels[i] = value;
      if (hz < 250) low = Math.max(low, value);
      if (hz > 2000) high = Math.max(high, value);
    }
    s.tint = clamp(.64 + (high - low) / 45);
    let l = 0, r = 0, ll = 0, rr = 0, lr = 0;
    for (let i = 0; i < left.length; i++) {
      const x = left[i], y = right[i];
      l = Math.max(l, Math.abs(x)); r = Math.max(r, Math.abs(y));
      ll += x * x; rr += y * y; lr += x * y;
    }
    s.corr = ll * rr > 1e-12 ? lr / Math.sqrt(ll * rr) : null;
    s.peakL = l;
    s.peakR = r;
  }

  // Circular buffers keep scrolling work proportional to the new columns only.
  class Strip {
    constructor(height) {
      this.canvas = document.createElement('canvas');
      this.canvas.width = W;
      this.canvas.height = height;
      this.ctx = this.canvas.getContext('2d', {alpha: false});
      this.image = this.ctx.createImageData(W, height);
      this.pixels = new Uint32Array(this.image.data.buffer);
    }
    flush(start, count) {
      const h = this.image.height;
      this.ctx.putImageData(this.image, 0, 0, start, 0, Math.min(count, W - start), h);
      if (start + count > W) this.ctx.putImageData(this.image, 0, 0, 0, 0, start + count - W, h);
    }
    draw(plot, cursor, left, h) {
      const width = plot.w - left, cut = Math.round(width * (W - cursor) / W);
      const ctx = plot.ctx, src = this.canvas;
      if (cut) ctx.drawImage(src, cursor, 0, W - cursor, src.height, left, 0, cut, h);
      if (width > cut) ctx.drawImage(src, 0, 0, cursor, src.height, left + cut, 0, width - cut, h);
    }
  }

  function plot(doc, id) {
    const node = doc.getElementById(id), layer = node.querySelector('.grid');
    return { node, ctx: node.firstElementChild.getContext('2d'), grid: layer?.getContext('2d') };
  }
  function resize(p) {

    p.w = Math.max(1, p.node.clientWidth); p.h = Math.max(1, p.node.clientHeight);
    const limit = p.node.id === 'stage' ? Math.min(1920 / p.w, 1200 / p.h) : 2;
    const ratio = Math.min(limit, 2, p.node.ownerDocument.defaultView.devicePixelRatio || 1);
    for (const ctx of [p.ctx, p.grid]) {
      if (!ctx) continue;
      ctx.canvas.width = Math.round(p.w * ratio);
      ctx.canvas.height = Math.round(p.h * ratio);
      ctx.setTransform(ctx.canvas.width / p.w, 0, 0, ctx.canvas.height / p.h, 0, 0);
    }
  }
  function line(ctx, x1, y1, x2, y2, color = grid, width = 1) {
    ctx.strokeStyle = color; ctx.lineWidth = width;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  function text(ctx, label, x, y, align = 'center', color = muted, size = 10) {
    ctx.fillStyle = color; ctx.font = '500 ' + size + 'px "SFMono-Regular", Consolas, Menlo, monospace';
    ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(label, x, y);
  }
  function piano(ctx, x, width, height) {
    const noteHeight = height * Math.log10(2) / 36;
    const y = n => height * scaleY(440) + (69 - n - .5) * noteHeight;
    ctx.fillStyle = '#aaa6bf'; ctx.fillRect(x, 0, width, height);
    for (let n = 14; n <= 135; n++) {
      if ([1, 3, 6, 8, 10].includes(n % 12)) {
        ctx.fillStyle = bg;
        ctx.fillRect(x, y(n), width * .58, Math.max(1, noteHeight * .93));
        line(ctx, x + width * .58, y(n - .5), x + width, y(n - .5), '#19172494', .7);
      } else if (n % 12 === 4 || n % 12 === 11) {
        line(ctx, x, y(n), x + width, y(n), '#191724c9', .7);
      }
    }
  }
  function axes(view, { duration, keyboard }) {
    const { history, spectrum, wave, left } = view;
    const h = history.h - view.axis, sh = spectrum.h - view.axis;
    const side = history.w < 550 ? 9 : 11;
    const { grid: ctx, w } = history;
    const keys = keyboard && h > 180;
    if (keys) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, left, h);
      ctx.clip();
      piano(ctx, 7, left - (side === 9 ? 37 : 46) - 7, h);
      ctx.restore();
    }
    const labels = h < 190 ? [10000, 1000, 100] : h < 340 ?
      [10000, 5000, 2000, 1000, 500, 200, 100, 50] :
      [16000, 10000, 5000, 3000, 2000, 1000, 500, 300, 200, 100, 50, 30];
    for (const hz of labels) {
      const y = Math.round(scaleY(hz) * h) + .5;
      line(ctx, left - 6, y, w, y);
      line(ctx, left - 6, y, left, y, '#a7a2c2');
      const label = hz >= 1000 ? hz / 1000 + 'k' : hz;
      text(ctx, label, left - 10, y, 'right', muted, side);
      const sy = Math.round(scaleY(hz) * sh) + .5;
      line(spectrum.grid, 0, sy, spectrum.w, sy, '#e0def429');
      if ([10000, 1000, 100].includes(hz)) {
        spectrum.grid.fillStyle = '#191724ce';
        spectrum.grid.fillRect(spectrum.w - 24, sy - 6, 24, 12);
        text(spectrum.grid, label, spectrum.w - 4, sy, 'right', '#e0def4', 9);
      }
    }
    const timeStep = duration / (w > 560 ? 6 : 3);
    const steps = Math.round(duration / timeStep);
    for (let i = 1; i <= steps; i++) {
      const x = Math.round(w - i / steps * (w - left)) + .5;
      line(ctx, x, 0, x, h, grid);
      line(ctx, x, h, x, h + 5, '#a7a2c2');
      const wx = Math.round(wave.w - i / steps * (wave.w - left)) + .5;
      line(wave.grid, wx, 0, wx, wave.h);
      text(ctx, '−' + i * timeStep + ' с', x, h + view.axis * .56, 'center', muted, side);
    }
    text(ctx, '0 с', w - 9, h + view.axis * .56, 'right', muted, side);
    line(ctx, 0, h + .5, w, h + .5, '#e0def42b');
    const divs = spectrum.w < 240 ? 3 : 6;
    for (let i = 0; i <= divs; i++) {
      const x = Math.round(spectrum.w * i / divs) + .5;
      line(spectrum.grid, x, 0, x, sh);
      line(spectrum.grid, x, sh, x, sh + 5, '#a7a2c2');
      text(spectrum.grid, i === divs ? '0 дБ' : '−' + (90 - 90 * i / divs),
        clamp(x, 7, spectrum.w - 8), sh + view.axis * .56, i === 0 ? 'left' : i === divs ? 'right' : 'center', muted, side);
    }
    line(spectrum.grid, 0, sh + .5, spectrum.w, sh + .5, '#e0def42b');
    for (const pct of [.1, .3, .5, .7, .9]) {
      if (wave.h < 95 && (pct === .3 || pct === .7)) continue;
      const y = Math.round(wave.h * pct) + .5;
      line(wave.grid, left - 6, y, w, y, pct === .5 ? '#e0def44a' : grid);
      text(wave.grid, pct === .5 ? '0' : (pct > .5 ? '−' : '+') + (Math.abs(.5 - pct) / .4).toFixed(1), left - 11, y, 'right', muted, side);
    }
  }

  function drawSpectrum(view, model) {
    const { ctx, w, h } = view.spectrum;
    const height = h - view.axis;
    ctx.clearRect(0, 0, w, h);
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    [foam, iris, '#d287bf', love, '#f48a85', gold].forEach((c, i) => gradient.addColorStop(i / 5, c));
    function shape(values, fill, stroke) {
      ctx.beginPath();
      for (let i = 0; i < H; i++) {
        const x = w * clamp(1 + (values[i] + model.gain) / 90);
        const y = i / (H - 1) * height;
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle = stroke; ctx.lineWidth = 1.1; ctx.stroke();
      ctx.lineTo(0, height); ctx.lineTo(0, 0); ctx.closePath();
      ctx.fillStyle = fill; ctx.fill();
    }
    ctx.globalAlpha = .38;
    shape(model.hold, gradient, '#e0def4');
    ctx.globalAlpha = .86;
    shape(model.signal.levels, gradient, '#fffaf3');
    ctx.globalAlpha = 1;
  }

  function drawStereo(view, model) {
    const { ctx, w, h } = view.stereo;
    const { peakL, peakR, corr } = model.signal;
    const compact = w < 220 || h < 115;
    const strip = compact ? 46 : 72;
    const r = Math.max(10, Math.min(h * .44, (w - strip) * .43)), cx = (w - strip) / 2, cy = h / 2;
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = '#e0def440'; ctx.lineWidth = 1;
    for (let j = 1; j <= 4; j++) {
      const d = j / 4 * r;
      ctx.beginPath(); ctx.moveTo(cx, cy - d); ctx.lineTo(cx + d, cy);
      ctx.lineTo(cx, cy + d); ctx.lineTo(cx - d, cy); ctx.closePath(); ctx.stroke();
    }
    line(ctx, cx - r, cy, cx + r, cy, '#e0def44a'); line(ctx, cx, cy - r, cx, cy + r, '#e0def44a');
    for (const sign of [-1, 1]) {
      line(ctx, cx + sign * r * .55, cy - r * .55, cx - sign * r * .55, cy + r * .55, '#e0def44a');
      text(ctx, sign < 0 ? 'L' : 'R', cx + sign * r * .66, cy - r * .66);
    }
    const size = r > 78 ? 1.6 : 1.15;
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = '#94dce776';
    if (model.frame) {
      const { left, right } = model.frame;
      for (let i = 0; i < left.length; i++) {
        const x = (right[i] - left[i]) * r * .5, y = (right[i] + left[i]) * r * .5;
        ctx.fillRect(cx + x, cy - y, size, size);
      }
    } else {
      const spread = Math.sqrt((1 - corr) / (1 + corr));
      for (let i = 0; i < 1450; i++) {
        const a = noise() + noise() + noise() - 1.5;
        const b = noise() + noise() + noise() - 1.5;
        const y = a * (.32 + .4 * peakL), x = b * spread * (.26 + .45 * peakR);
        if (Math.abs(x) + Math.abs(y) < 1) ctx.fillRect(cx + x * r, cy - y * r, size, size);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    const meterWidth = compact ? 6 : 10, x = w - strip + (compact ? 0 : 4);
    const bottom = h - (h < 100 ? 14 : 22), top = h < 100 ? 5 : 12;
    const count = Math.max(8, Math.floor((bottom - top) / 4)), step = (bottom - top) / count;
    for (let j = 0; j < 2; j++) {
      const left = x + j * (meterWidth + 4);
      const db = decibels(model.meters[j]);
      for (let i = 0; i < count; i++) {
        const level = -48 * (i + .5) / count;
        ctx.fillStyle = level > db ? '#39354c' : level > -6 ? love : level > -12 ? gold : foam;
        ctx.fillRect(left, top + i * step, meterWidth, step - 1);
      }
      text(ctx, j ? 'R' : 'L', left + meterWidth / 2, bottom + (h < 100 ? 7 : 11), 'center', muted, compact ? 8 : 10);
    }
    for (const db of h < 128 ? [0, 24, 48] : [0, 6, 12, 24, 36, 48]) {
      text(ctx, db === 0 ? '0' : '−' + db, x + meterWidth * 2 + (compact ? 7 : 11),
        top + (bottom - top) * db / 48, 'left', muted, compact ? 8 : 10);
    }
  }

  // Every display has its own canvas sizes and static axes. Both sample one history.
  class GraphView {
    constructor(doc, model) {
      this.doc = doc;
      this.stage = plot(doc, 'stage');
      this.history = plot(doc, 'history');
      this.spectrum = plot(doc, 'spectrum');
      this.wave = plot(doc, 'wave');
      this.stereo = plot(doc, 'stereo');
      this.logo = plot(doc, 'logo');
      this.plots = [this.stage, this.history, this.spectrum, this.wave, this.stereo, this.logo];
      this.observer = new doc.defaultView.ResizeObserver(() => {
        if (!doc.defaultView || doc.defaultView.closed) return;
        this.resize(model);
        model.draw();
      });
      for (const p of this.plots) this.observer.observe(p.node);
    }
    resize(model) {
      for (const p of this.plots) resize(p);
      const small = this.history.w < 550;
      this.axis = this.history.h < 200 ? 18 : small ? 20 : 26;
      this.left = (small ? 37 : 46) + (model.keyboard && this.history.h - this.axis > 180 ? (small ? 19 : 26) : 0);
      if (this.history.h > this.axis && this.history.w > this.left) axes(this, model);
    }
    draw(model) {
      if (this.history.w <= this.left || this.history.h <= this.axis) return;
      model.waterfall.draw(this.history, model.cursor, this.left, this.history.h - this.axis);
      model.envelope.draw(this.wave, model.cursor, this.left, this.wave.h);
      drawSpectrum(this, model);
      drawStereo(this, model);
      model.logo.draw(this.logo);
    }
  }

  window.Visuals = class Visuals {
    constructor() {
      this.stage = new Stage();
      this.logo = new Logo();
      this.stage.onchange = () => this.draw();
      this.main = new GraphView(document, this);
      this.waterfall = new Strip(H);
      this.envelope = new Strip(WH);
      this.samples = new Float32Array(W * H);
      this.hold = new Float32Array(H);
      this.signal = { levels: new Float32Array(H) };
      this.duration = Number(byId('duration').value);
      this.gain = 0;
      this.meters = [0, 0];
      this.keyboard = true;
      this.clock = 16.4;
      this.probe = this.main.history.node.querySelector('.probe');
      this.main.history.node.addEventListener('pointermove', e => this.inspect(e));
      for (const event of ['pointerleave', 'pointercancel', 'pointerdown']) {
        this.main.history.node.addEventListener(event, () => { this.probe.hidden = true; });
      }
      this.reset(null);
      this.resize();
    }
    project(doc) {
      this.output?.observer.disconnect();
      this.output = doc ? new GraphView(doc, this) : null;
      this.resize();
    }
    resize() {
      this.probe.hidden = true;
      this.main.resize(this);
      this.output?.resize(this);
      this.draw();
    }
    reset(frame) {
      this.frame = frame;
      this.probe.hidden = true;
      this.cursor = 0;
      this.carry = 0;
      this.hold.fill(-140);
      this.meters.fill(0);
      this.nextReadout = 0;
      if (frame) {
        this.samples.fill(-140);
        this.waterfall.pixels.fill(paper);
        this.envelope.pixels.fill(paper);
        analyse(frame, this.signal);
      } else {
        for (let x = 0; x < W; x++) {
          preview(this.clock - (W - x - 1) * this.duration / W, this.signal);
          this.write(x);
          this.follow(this.duration / W);
        }
      }
      this.stage.motion.reset();
      this.stage.motion.update(.08, this.signal, this.gain);
      this.waterfall.flush(0, W);
      this.envelope.flush(0, W);
      if (this.main.history.w) this.draw();
    }
    setGain(gain) {
      this.gain = gain;
      for (let i = 0; i < this.samples.length; i++) this.waterfall.pixels[i] = this.color(this.samples[i]);
      this.waterfall.flush(0, W);
      this.draw();
    }
    color(db) { return heat[clamp((90 + db + this.gain) * 255 / 90, 0, 255) | 0]; }
    write(x) {
      const s = this.signal;
      for (let y = 0, p = x; y < H; y++, p += W) {
        const value = s.levels[y];
        this.samples[p] = value;
        this.waterfall.pixels[p] = this.color(value);
      }
      const top = WH * (.5 - .4 * s.positive), bottom = WH * (.5 + .4 * s.negative);
      const tint = timbre[(255 * s.tint) | 0];
      for (let y = 0, p = x; y < WH; y++, p += W) {
        this.envelope.pixels[p] = y >= top && y < bottom ? tint : paper;
      }
    }
    follow(dt) {
      const s = this.signal;
      for (let i = 0; i < H; i++) this.hold[i] = Math.max(s.levels[i], this.hold[i] - dt * 30);
      const release = Math.exp(-dt * 3);
      this.meters[0] = Math.max(s.peakL, this.meters[0] * release);
      this.meters[1] = Math.max(s.peakR, this.meters[1] * release);
    }
    tick(dt, frame) {
      this.frame = frame;
      this.clock += dt;
      this.carry += dt * W / this.duration;
      const count = Math.min(W, Math.floor(this.carry));
      this.carry -= count;
      const start = this.cursor;
      if (frame) analyse(frame, this.signal);
      for (let i = 0; i < count; i++) {
        if (frame) {
          const { left, right, sampleRate } = frame;
          const span = Math.min(left.length, Math.ceil(count * sampleRate * this.duration / W));
          const from = left.length - Math.ceil((count - i) * span / count);
          const to = left.length - Math.ceil((count - i - 1) * span / count);
          let pos = 0, neg = 0;
          for (let j = from; j < to; j++) {
            pos = Math.max(pos, left[j], right[j]);
            neg = Math.max(neg, -left[j], -right[j]);
          }
          this.signal.positive = pos; this.signal.negative = neg;
        } else {
          preview(this.clock - (count - i - 1 + this.carry) * this.duration / W, this.signal);
        }
        this.write(this.cursor);
        this.cursor = (this.cursor + 1) % W;
      }
      this.follow(dt);
      if (count) {
        this.waterfall.flush(start, count);
        this.envelope.flush(start, count);
      }
      this.stage.update(dt, this.signal, this.gain);
      this.logo.update(dt, this.stage.motion);
      this.draw(false);
    }
    draw(force = true) {
      const output = this.output && !this.output.doc.hidden ? this.output : null;
      this.stage.draw(document.hidden ? null : this.main.stage, output?.stage, force);
      if (output) output.draw(this);
      if (document.hidden) return;
      const now = performance.now();
      if (force || !output || now >= this.nextPreview) {
        this.main.draw(this);
        this.nextPreview = now + 48;
      }
      if (now < this.nextReadout) return;
      this.nextReadout = now + 140;
      const s = this.signal, level = decibels(Math.max(...this.meters));
      byId('peak').textContent = (level < -90 ? '−∞' : (Math.round(level * 10) / 10).toFixed(1).replace('-', '−')) + ' dBFS';
      byId('hz').textContent = s.hz ? asHz(s.hz) : '— Гц';
      byId('correlation').textContent = s.corr == null ? '—' : (s.corr >= 0 ? '+' : '') + s.corr.toFixed(2);
      if (!this.probe.hidden) this.updateProbe();
    }
    inspect(e) {
      if (e.pointerType === 'touch') return;
      const { offsetX: x, offsetY: y } = e;
      const w = this.main.history.w, h = this.main.history.h - this.main.axis;
      this.probe.hidden = x < this.main.left || y >= h || x >= w;
      if (this.probe.hidden) return;
      this.probeX = (x - this.main.left) / (w - this.main.left);
      this.probeY = y / h;
      this.probe.style.left = x + 'px';
      this.probe.style.top = y + 'px';
      const label = this.probe.firstElementChild;
      label.style.left = x > w - 136 ? '-124px' : '12px';
      label.style.top = y > h - 68 ? '-68px' : '12px';
      this.updateProbe();
    }
    updateProbe() {
      const hz = frequency(this.probeY), note = Math.round(69 + 12 * Math.log2(hz / 440));
      const name = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][note % 12] + (Math.floor(note / 12) - 1);
      const i = Math.floor(H * this.probeY) * W + (this.cursor + Math.floor(W * this.probeX)) % W;
      const value = this.samples[i];
      this.probe.firstElementChild.textContent = asHz(hz) + '  ' + name + '\n' +
        (value < -120 ? '−∞' : value.toFixed(1)) + ' дБ\n−' + ((1 - this.probeX) * this.duration).toFixed(2) + ' с';
    }
  };
})();

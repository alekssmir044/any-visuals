(() => {
  'use strict';
  const unit = v => Math.max(0, Math.min(1, v));
  const ease = v => v * v * (3 - 2 * v);

  // One set of audio envelopes for every renderer and every display.
  class Motion {
    constructor() {
      this.time = 0;
      this.phase = 0;
      this.bands = new Float32Array(48);
      this.reset();
    }
    reset() {
      this.bands.fill(0);
      this.level = this.bass = this.mid = this.high = this.pulse = 0;
    }
    update(dt, signal, gain) {
      const attack = 1 - Math.exp(-dt * 19), release = 1 - Math.exp(-dt * 4.2);
      let bass = 0, mid = 0, high = 0, peak = 0, onset = 0;
      const { levels, peakL, peakR } = signal;
      // The spectrum is logarithmic from 20 kHz to 20 Hz. Group into 48 bands
      // and compensate gently for the typical fall-off at higher frequencies.
      const stride = levels.length / this.bands.length;
      for (let i = 0; i < this.bands.length; i++) {
        let db = -140;
        const end = levels.length - i * stride;
        for (let j = end - stride; j < end; j++) db = Math.max(db, levels[j]);
        const target = unit((db + gain + 68 + .23 * i) / 66);
        const delta = target - this.bands[i];
        const value = this.bands[i] += delta * (delta > 0 ? attack : release);
        onset += Math.max(0, delta) * (i < 16 ? .095 : .027);
        if (i < 14) bass += value * value;
        else if (i < 33) mid += value * value;
        else high += value * value;
        peak = Math.max(peak, value);
      }
      this.bass = unit(Math.sqrt(bass / 14) * 1.6);
      this.mid = unit(Math.sqrt(mid / 19) * 1.45);
      this.high = unit(Math.sqrt(high / 15) * 1.28);
      const volume = unit(Math.max(peakL, peakR) * Math.pow(10, gain / 20));
      const level = peak * .36 + Math.sqrt(volume) * .64;
      this.pulse = Math.max(unit(onset * 1.55 + Math.max(0, level - this.level)), this.pulse * Math.exp(-dt * 5));
      this.level += (level - this.level) * (level > this.level ? attack : release);
      this.time += dt;
      this.phase += dt * (.41 + .83 * this.bass + .55 * this.level + .5 * this.pulse);
    }
  }

  window.Stage = class Stage {
    constructor() {
      this.motion = new Motion();
      this.scenes = [new CrystalScene(), new ParticleScene(), new OpticsScene()];
      this.active = 0;
      this.fade = 1;
      this.elapsed = 0;
      this.buttons = [...document.querySelectorAll('.modes button')];
      this.interval = document.getElementById('interval');
      this.interval.onchange = () => { this.elapsed = 0; };
      this.buttons.forEach((b, i) => { b.onclick = () => this.select(i); });
      this.layers = [0, 1].map(() => document.createElement('canvas').getContext('2d', { alpha: false }));
    }
    select(i) {
      this.elapsed = 0;
      if (this.active === i) return;
      this.previous = this.active;
      this.active = i;
      this.fade = document.body.classList.contains('paused') || matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0;
      this.buttons.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
      this.onchange?.();
    }
    update(dt, signal, gain) {
      this.motion.update(dt, signal, gain);
      this.elapsed += dt;
      if (this.fade < 1) this.fade = Math.min(1, this.fade + dt / 1.3);
      if (+this.interval.value && this.elapsed >= +this.interval.value) this.select((this.active + 1) % 3);
    }
    draw(main, output, force) {
      const target = output || main;
      if (!target || target.w < 1 || target.h < 1) return;
      const now = performance.now();
      if (!force && now < this.nextFrame) return;
      this.nextFrame = now + 1000 / 30 - 2;
      const { width: w, height: h } = target.ctx.canvas;
      const paint = (ctx, index) => {
        if (ctx.canvas.width !== w || ctx.canvas.height !== h) {
          ctx.canvas.width = w;
          ctx.canvas.height = h;
        }
        ctx.save();
        this.scenes[index].draw(ctx, w, h, this.motion);
        ctx.restore();
      };
      // Render once even when both the booth and the audience can see the scene.
      const [front, back] = this.layers;
      if (this.fade < 1) {
        paint(front, this.previous);
        paint(back, this.active);
        front.globalAlpha = ease(this.fade);
        front.drawImage(back.canvas, 0, 0);
        front.globalAlpha = 1;
      } else paint(front, this.active);
      for (const plot of [output, main]) {
        if (!plot) continue;
        const canvas = plot.ctx.canvas;
        const scale = Math.max(canvas.width / w, canvas.height / h);
        const x = (canvas.width - w * scale) / 2, y = (canvas.height - h * scale) / 2;
        plot.ctx.drawImage(front.canvas, x, y, w * scale, h * scale);
      }
    }
  };
})();

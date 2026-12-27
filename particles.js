(() => {
  const { sin, cos, PI, max, min } = Math;
  const colors = ['#31748f', '#9ccfd8', '#c4a7e7', '#eb6f92', '#ebbcba', '#f6c177', '#e0def4'];
  const horizon = .806;

  // Small point, defocused droplet and diffuse light. Reuse the same atlas for all strands.
  function lights() {
    const atlas = document.createElement('canvas');
    atlas.width = colors.length * 64;
    atlas.height = 192;
    const c = atlas.getContext('2d');
    colors.forEach((color, i) => {
      for (let t = 0; t < 3; t++) {
        const x = i * 64 + 32, y = t * 64 + 32;
        const g = c.createRadialGradient(x, y, 0, x, y, 31);
        g.addColorStop(0, color);
        if (!t) {
          g.addColorStop(.24, color + 'e8');
          g.addColorStop(.38, color + '39');
        } else if (t === 1) {
          g.addColorStop(.52, color + 'ca');
          g.addColorStop(.71, color + '24');
        } else {
          g.addColorStop(.27, color + '82');
          g.addColorStop(.58, color + '23');
        }
        g.addColorStop(1, color + '00');
        c.fillStyle = g;
        c.fillRect(x - 32, y - 32, 64, 64);
      }
    });
    return atlas;
  }

  window.ParticleScene = class ParticleScene {
    constructor() {
      this.atlas = lights();
      let seed = 12078;
      const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
      this.strands = [];
      [23, 16, 14, 10].forEach((count, stream) => {
        for (let i = 0; i < count; i++) {
          const s = i / (count - 1);
          this.strands.push({
            stream, s, speed: .042 + .023 * random(),
            phase: random(), size: .67 + .68 * random(),
            tint: random(), seed: (random() * 1e5) | 0,
            band: (s * 47) | 0
          });
        }
      });
      this.grain = Float32Array.from({ length: 8192 }, random);
    }

    draw(ctx, w, h, a) {
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      const { phase, time, bass, mid, high, pulse, level, bands } = a;
      const px = max(.56, min(h / 680, w / 910));
      const dot = (x, y, sx, sy, color, type, alpha) => {
        ctx.globalAlpha = min(1, alpha);
        ctx.drawImage(this.atlas, color * 64, type * 64, 64, 64, x - sx / 2, y - sy / 2, sx, sy);
      };
      const ground = horizon * h;
      const background = ctx.createLinearGradient(0, 0, 0, h);
      background.addColorStop(0, '#100f19');
      background.addColorStop(.55, '#191724');
      background.addColorStop(horizon, '#110f1b');
      background.addColorStop(.84, '#191724');
      background.addColorStop(1, '#0f0d17');
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      const gradient = ctx.createLinearGradient(0, 0, w, 0);
      colors.slice(0, 6).forEach((c, i) => gradient.addColorStop(i * .2, c));
      ctx.strokeStyle = gradient;
      const sway = .028 * sin(.39 * phase);
      const left = .115 + sway, right = .89 + .018 * sin(phase * .32);
      for (const [x, c] of [[left, 1], [right, 5]]) {
        const light = (c === 5 ? .45 : .24) + .09 * level;
        dot(x * w, ground - .25 * h, .84 * w, 1.36 * h, c === 5 ? 3 : 0, 2, light * .61);
        dot(x * w, ground, .47 * w, .46 * h, c, 2, light * .7);
        dot(x * w, ground, .46 * w, .066 * h, c, 2, light);
        dot(x * w, ground, .2 * w, .01 * h, c, 2, light);
        dot(x * w, ground, .12 * w, .16 * h, c, 2, light);
        dot(x * w, ground, .15 * w, .024 * h, c, 2, light);
      }

      // Each stream has a distinct spine. Twist the ribbons about the spine's
      // tangent before perspective projection, then advect points along them.
      const grain = this.grain, t = .69 * phase, t2 = .33 * time;
      const lift = .041 * bass + .016 * pulse + .023 * sin(t2);
      const twist = t * .67 + .14 * mid;
      const count = min(205, max(95, Math.round((w + h) * .098)));
      const strength = [1, .77, .63, .61];
      for (const strand of this.strands) {
        const { stream, speed, s, seed, tint, band } = strand;
        const offset = 2 * s - 1;
        const spread = offset * (.3 + .7 * offset * offset);
        const force = bands[band];
        const radius = (.057 + .029 * bass + .018 * force) * (stream < 2 ? 1 : 1.46);
        const speedPhase = (phase * speed + strand.phase) % 1;
        const start = Math.floor(speedPhase * count);
        const skip = speedPhase * count - start;
        const opacity = (.63 + .28 * force + .1 * level) * strength[stream];
        const size = px * strand.size;
        let lastColor = -1;
        ctx.beginPath();
        for (let i = 0; i < count; i++) {
          const u = (i + skip) / count;
          const q = PI * u, arch = sin(q), angle = q * .5;
          const k = (seed + (i - start + count) % count * 7) & 8191;
          const f = grain[k], g = grain[(k + 1) & 8191], b = grain[(k + 2) & 8191];
          let x, height, normal;
          if (stream === 0) {
            x = left + (right - left) * (.5 - .5 * cos(q));
            height = (.414 + lift) * arch;
            normal = q;
          } else if (stream < 3) {
            x = -.16 + (right + .16) * sin(angle);
            height = stream === 1
              ? .29 * (1 - u ** 3) + (.195 + lift) * arch
              : .595 * (1 - u ** 4) + (.085 + lift) * arch;
            normal = 1.22 + 1.92 * u;
          } else {
            x = right + .095 * sin(q + .2 * sin(t)) * u - .155 * u + .187 * u * u;
            height = u * 1.03;
            normal = .18 * sin(q);
          }
          const wave = q * 5 - t + stream * 2;
          const r = radius * (.26 + .98 * Math.sqrt(max(0, height))) * (1 + .31 * sin(wave));
          const spin = 3.2 * q + twist + 1.96 * stream + 2.82 * spread;
          const radial = r * (sin(spin) + .59 * spread);
          const z = (.15 * sin(wave * .67) + 1.88 * r * cos(spin) + .1 * spread) *
            min(1, .49 + height * 2.4);
          const scale = 1 / (1 - .5 * z);
          const undulation = .026 * sin(wave * .61 + t2) + .013 * cos(2 * wave + t2);
          const bend = radial + undulation + .014 * mid * sin(wave + 2 * spread);
          const X = w * (.5 + (x - .5 - bend * cos(normal)) * scale);
          const Y = h * (horizon + .032 * z - (height + bend * sin(normal)) * scale);
          if ((i & 1) === 0) ctx.lineTo(X, Y);

          const warm = X / w + .1 * z + (tint - .5) * .27;
          const color = warm < .09 && tint < .6 ? 0 : warm < .23 ? 1 : warm < .45 ? 2 :
            warm < .68 ? (tint > .45 ? 3 : 4) : warm < .8 ? 4 : 5;
          const crest = .5 + .5 * sin(wave * 1.7 + .6 * spread - t);
          const depth = scale * scale;
          const bright = opacity * (.57 + .62 * crest + .14 * pulse) * depth;
          const diameter = size * (2.49 + 2.54 * f + 1.1 * high) * depth;
          const alpha = bright * (.24 + .76 * b);
          if (diameter > 7 || g > .96) {
            dot(X, Y, diameter, diameter, g > .96 ? 6 : color, 0, alpha);
          } else {
            // Tiny particles need subpixel coverage only, not a resampled sprite.
            if (color !== lastColor) ctx.fillStyle = colors[lastColor = color];
            const d = max(.85, diameter * .36);
            ctx.globalAlpha = min(1, alpha);
            ctx.fillRect(X - .5 * d, Y - .5 * d, d, d);
          }
          if (g < .085) {
            const glow = (34 + 53 * b) * px * scale;
            dot(X, Y, glow, glow, color, 2, .13 * bright);
          }

          // Drifting, shallow-focus particles peel away from the luminous strands.
          if (f > .91) {
            const scatter = (.073 + .038 * high) * h * (1 - b);
            const dx = X + scatter * sin(12 * b + t), dy = Y + scatter * cos(13 * g - t);
            const d = diameter * (.94 + 3.6 * g * g);
            dot(dx, dy, d, d, color, 1, bright * (.085 + .43 * b * b));
          }
          // Broken reflections recede towards the horizon.
          if (b < .105 && Y > .22 * h) {
            const dy = max(0, ground - Y) * (.14 + .3 * g);
            const ripple = dy * .58 * sin(dy * .38 + t);
            const reach = 1 + dy / (.08 * h);
            dot(X + ripple, ground + dy, diameter * reach * 3.13, diameter * .89, color, 2,
              .34 * bright / reach);
          }
        }
        ctx.lineWidth = size * 1.18;
        ctx.globalAlpha = .26 * opacity;
        ctx.stroke();
      }
      ctx.restore();
    }
  };
})();

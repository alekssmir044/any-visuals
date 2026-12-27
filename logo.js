(() => {
  'use strict';
  const { PI, sin, cos, abs, min } = Math;

  // Outlines in Vector.svg viewBox coordinates, in the SVG's paint order.
  // Extrude the plates, then inlay the two digits on the visible face.
  const plates = [
    [[109.5,124], [89.5,283.5], [270,265], [284.5,133.5]],
    [[353,181.5], [205.5,0], [178,171.5]],
    [[0,217.5], [138.5,320.5], [171,127.5]],
    [[311.5,302], [154,302], [268,132.5]]
  ];
  const digits = [
    [[104.5,162.5], [89.5,284], [145.5,278], [171,127.5]],
    [[185,128], [178,171.5], [239.5,175], [172,275], [270,265], [284.5,133.5]]
  ];

  function polygon(ctx, points, fill, edge) {
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = edge;
    ctx.stroke();
  }

  const TAU = 2 * PI;
  const { max, hypot } = Math;
  const clamp = n => min(1, max(0, n));
  // Walk the outside of the three overlapping fins. Keep the two notches
  // in the outline, rounding only the corners of the travelling light.
  const contour = [[205.5,0],[353,181.5],[279.5,177.3],[311.5,302],
    [154,302],[170,275],[145.5,278],[138.5,320.5],[0,217.5],
    [104.5,162.5],[109.5,124],[185,128]];
  const length = contour.map(([x, y], i) => {
    const next = contour[(i + 1) % contour.length];
    return hypot(next[0] - x, next[1] - y);
  });
  const perimeter = length.reduce((a, b) => a + b);
  const count = 320;
  function sample(t) {
    let d = ((t + 1) % 1) * perimeter;
    for (let i = 0; i < length.length; i++) {
      if (d <= length[i]) {
        const a = contour[i], b = contour[(i + 1) % contour.length];
        return a.map((v, j) => v + (b[j] - v) * d / length[i]);
      }
      d -= length[i];
    }
    return contour[0];
  }
  const rim = Array.from({length: count}, (_, i) => {
    const u = i / count, p = sample(u);
    const a = sample(u - .024), b = sample(u + .024);
    const dx = b[0] - a[0], dy = b[1] - a[1], n = hypot(dx, dy);
    let x = 0, y = 0;
    for (let j = -6; j <= 6; j++) {
      const q = j === 0 ? p : sample(u + j / count);
      const weight = (7 - abs(j)) / 49;
      x += (q[0] - 176.5) * weight;
      y += (q[1] - 160) * weight;
    }
    const r = hypot(x, y);
    const nx = .28 * dy / n + .84 * x / r, ny = -.28 * dx / n + .84 * y / r;
    return {x, y, nx, ny, phase: u * TAU, frequency: abs(2 * u - 1)};
  });

  // Fixed paths through a moving field keep sparks continuous across frames.
  const sparks = Array.from({length: 850}, (_, i) => {
    const random = k => { const n = sin(i * 42.31 + k * 76.18) * 7943.71; return n - Math.floor(n); };
    return { edge: Math.floor(random(0) * count), start: random(1), speed: .18 + .63 * random(2),
      range: 24 + 157 * random(3) ** 2, drift: 60 * random(4) - 30, size: .44 + 1.65 * random(5) ** 3 };
  });

  function glow(ctx, x, y, radius, color) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, color.slice(0, 7) + '00');
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  window.Logo = class Logo {
    angle = 0;
    turning = true;
    response = 1;
    edge = new Float32Array(count);
    update(dt, m) {
      // Only rotation about Y. Accelerate through the narrow edge-on part
      // of the turn so the two faces stay legible for most of the cycle.
      if (this.turning) this.angle += dt * (.55 + .22 * m.bass + .38 * m.hit);
      const t = m.time;
      for (let i = 0; i < count; i++) {
        const {phase: a, frequency} = rim[i];
        const last = m.bands.length - 1, bin = Math.round(frequency * last);
        const local = (m.bands[max(0, bin - 2)] + 2 * m.bands[bin] + m.bands[min(last, bin + 2)]) * .25;
        this.edge[i] = 3 + 15 * m.hit + 7 * m.bass + 19 * local * local
          + (6 * m.mid + 2 * m.level) * sin(7 * a - t * 3.4 + sin(t * 3 + 3 * a))
          + 5 * m.mid * cos(13 * a + 4 * t) + 2.8 * m.high * sin(31 * a - 8 * t);
      }
    }

    corona(ctx, m, c, s, strength) {
      const t = m.time;
      const ink = ctx.createLinearGradient(-165, 140, 153, -154);
      ink.addColorStop(0, '#f6c177');
      ink.addColorStop(.24, '#eb6f92');
      ink.addColorStop(.56, '#e99ac1');
      ink.addColorStop(.76, '#c4a7e7');
      ink.addColorStop(1, '#9ccfd8');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = ctx.fillStyle = ink;
      const power = clamp(.36 * m.level + .5 * m.bass + .36 * m.mid + .36 * m.hit);
      const alpha = clamp(strength * (power + .08));
      for (let layer = 0; layer < 9; layer++) {
        const path = new Path2D();
        const spread = layer / 8;
        for (let i = 0; i < count; i++) {
          const {x, y, nx, ny, phase: a} = rim[i];
          const pulse = this.edge[i] * strength;
          const reach = 6 + pulse * (.42 + 1.18 * spread) + spread * strength *
            (5 + 6 * m.mid * sin(10 * a - 4.6 * t + layer * .42));
          // Compress the outer rings at extreme peaks to keep the rim in frame.
          const d = reach <= 42 ? reach : 42 + 23 * (reach - 42) / (reach - 19);
          const px = x * c + nx * (d + 18 * abs(s)), py = y + ny * d;
          path.lineTo(px, py);
        }
        path.closePath();
        if (layer === 3) {
          for (const [width, opacity] of [[37,.035],[20,.065],[10,.095],[5,.25]]) {
            ctx.lineWidth = width;
            ctx.globalAlpha = opacity * alpha;
            ctx.stroke(path);
          }
        }
        ctx.lineWidth = layer === 3 ? 1.9 : .77;
        ctx.globalAlpha = alpha * (layer === 3 ? .94 : .19 + .14 * (1 - spread));
        ctx.stroke(path);
      }

      for (const p of sparks) {
        const {x, y, nx, ny} = rim[p.edge];
        const life = (p.start + t * p.speed) % 1;
        const distance = this.edge[p.edge] * strength + p.range * life * (.48 + .79 * m.high);
        const drift = p.drift * life;
        const px = x * c + nx * (distance + 17 * abs(s)) - ny * drift;
        const py = y + ny * distance + nx * drift;
        const r = p.size * (1.1 + .48 * m.hit + .19 * m.high);
        ctx.globalAlpha = alpha * (.58 + .42 * m.high) * (1 - life) ** 1.5;
        ctx.fillRect(px - r * .5, py - r * .5, r, r);
      }
      ctx.restore();
    }

    draw(ctx, w, h, m) {
      const t = this.angle;
      const angle = this.turning ? t - .36 * sin(2 * t) + .05 * sin(4 * t) - .11 : 0;
      // Identical lettering on both sides, upright after each half turn.
      const c = abs(cos(angle)), s = sin(angle) * (cos(angle) < 0 ? -1 : 1);
      const k = this.response;
      // Reserve space for the brightest crest even at maximum response.
      const scale = min(w * .55, h * .51) / 353;
      const boost = k * (.105 * m.bass + .065 * m.level + .245 * m.hit);
      const size = min(scale * (1 + boost), w * .70 / 353, h * .69 / 353);
      const bend = k * (m.mid * 5.8 + m.high * 2.8 + m.hit * 7);
      const time = m.time;
      // Preserve the hub. Flex the three tips and run a wave along their rims.
      function point([x,y], z) {
        x -= 176.5; y -= 160;
        const depth = z * c - x * s;
        return [x * c + z * s, y, depth];
      }
      function fin(shape) {
        const points = [];
        for (let j = 0; j < shape.length; j++) {
          const a = shape[j], b = shape[(j + 1) % shape.length];
          for (let i = 0; i < 22; i++) {
            const x = a[0] + (b[0] - a[0]) * i / 22, y = a[1] + (b[1] - a[1]) * i / 22;
            const dx = x - 176.5, dy = y - 160;
            const d = clamp((hypot(dx, dy) - 84) / 76);
            const wave = .62 * sin(.055 * x + .036 * y - time * 6) + .42 * cos(.081 * y + time * 4.5);
            const f = d * (bend * wave + k * m.hit * 8) / 170;
            points.push([x + dx * f, y + dy * f]);
          }
        }
        return points;
      }
      ctx.save();
      ctx.translate(w * .5, h * (w < h ? .455 : .48));
      ctx.scale(size, size);
      ctx.lineJoin = 'round';
      ctx.lineWidth = 1;
      glow(ctx, 0, 0, 292, '#0f0d1bea');
      glow(ctx, -62, 18, 245, '#eb6f923c');
      glow(ctx, 80, -26, 219, '#c4a7e73d');
      if (k) this.corona(ctx, m, c, s, k);
      const faces = plates.map((p, i) => i ? fin(p) : p);
      // A solid wall joins the projected front and rear at every edge.
      const thickness = 16 + 4 * k * m.hit;
      const walls = [];
      const caps = faces.map((shape, k) => {
        const front = shape.map(p => point(p, thickness));
        const back = shape.map(p => point(p, -thickness));
        const stride = k ? 22 : 1;
        for (let i = 0; i < shape.length; i += stride) {
          const next = (i + stride) % shape.length;
          const path = [];
          for (let j = 0; j <= stride; j++) path.push(front[(i + j) % shape.length]);
          for (let j = stride; j >= 0; j--) path.push(back[(i + j) % shape.length]);
          walls.push({path, depth: front[i][2] + front[next][2],
            color: !k ? '#272437' : ['#64618a','#8e80ab','#574e7b'][i / stride]});
        }
        return front;
      });
      walls.sort((a, b) => a.depth - b.depth);
      for (const wall of walls) polygon(ctx, wall.path, wall.color, '#b8afdb');
      polygon(ctx, caps[0], '#100f1b', '#403d52');

      const enamel = ctx.createLinearGradient(-129, -157, 125, 152);
      enamel.addColorStop(0, '#9ccfd8');
      enamel.addColorStop(.26, '#e0def4');
      enamel.addColorStop(.5 + .18 * s, '#fffaf3');
      enamel.addColorStop(.76, '#e0def4');
      enamel.addColorStop(1, '#c4a7e7');
      for (const cap of caps.slice(1)) polygon(ctx, cap, enamel, '#fffaf3');
      const rose = ctx.createLinearGradient(-55, -65, 75, 120);
      rose.addColorStop(0, '#f58aa4');
      rose.addColorStop(.32 + .15 * s, '#eb6f92');
      rose.addColorStop(.84, '#eb6f92');
      rose.addColorStop(1, '#d55880');
      for (const digit of digits) {
        const under = digit.map(p => point(p, thickness));
        const front = digit.map(p => point(p, thickness + 6 + k * 3 * m.hit));
        for (let i = 0; i < front.length; i++) {
          const j = (i + 1) % front.length;
          polygon(ctx, [under[i], under[j], front[j], front[i]], '#9a3657', '#9a3657');
        }
        polygon(ctx, front, rose, '#ffacca');
      }
      ctx.restore();
    }
  };
})();

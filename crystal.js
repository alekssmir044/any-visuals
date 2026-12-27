(() => {
  'use strict';
  const { sin, cos, PI, abs, max, min, pow } = Math;
  const rose = [235, 111, 146], blush = [235,188,186], iris = [196, 167, 231];
  const foam = [156, 207, 216], gold = [246, 193, 119], light = [224,222,244];
  const TAU = 2 * PI;
  const mix = (a, b, t) => a.map((v, i) => v * (1 - t) + b[i] * t);
  const rgba = (c, a = 1) => 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + a + ')';
  function ink(c, intensity) {
    const gray = (c[0]+c[1]+c[2])/3;
    const sat = 1.88 - .62 * min(1,intensity);
    return 'rgb(' + (8 + ((c[0]-gray)*sat+gray)*intensity | 0) + ',' +
      (7 + ((c[1]-gray)*sat+gray)*intensity | 0) + ',' + (18 + ((c[2]-gray)*sat+gray)*intensity | 0) + ')';
  }

  function bloom(ctx, x, y, r, color, strength) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(color, strength));
    g.addColorStop(.21, rgba(color, strength * .44));
    g.addColorStop(.5, rgba(color, strength * .12));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }

  // Each lamella is a bevelled, swept prism, with two caps and six edge faces.
  // Distances are in object space. Its radial section rolls around the tangent.
  function prism(theta, len, twist, spread, dz, width, lean, project) {
    const C = cos(theta), S = sin(theta), U = cos(twist), V = sin(twist);
    const shape = [[-.37, -.08], [-.16, -.26], [.13, -.245], [len, .055], [.12, .27], [-.185, .2]];
    const points = [];
    for (const sign of [-1, 1]) {
      for (const [x, z] of shape) {
        const d = spread + x * U - z * V, offset = sign * width + (x + .2) * lean;
        points.push(project(C * d - S * offset, S * d + C * offset, dz + z * U + x * V));
      }
    }
    return points;
  }

  // Lights are evaluated on each face in camera space. The narrow highlights
  // come from the angle between a face normal and the studio strip lights.
  function face(ctx, p, ids, hue, emission, cap, edge) {
    const a = p[ids[0]], b = p[ids[1]], c = p[ids[2]];
    if ((b.x-a.x)*(c.y-a.y) - (b.y-a.y)*(c.x-a.x) < 0) return;
    const ax = b.X - a.X, ay = b.Y - a.Y, az = b.Z - a.Z;
    const bx = c.X - a.X, by = c.Y - a.Y, bz = c.Z - a.Z;
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const length = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= length; ny /= length; nz /= length;
    const rim = pow(1 - abs(nz), 2);
    const soft = max(0, -.62 * nx - .74 * ny + .22 * nz);
    const ice = pow(max(0, -.47 * nx - .52 * ny + .714 * nz), 13);
    const fire = pow(max(0, .74 * nx + .3 * ny + .601 * nz), 12);
    const line = pow(1 - abs(sin(4.5 * nx + 3.2 * ny - nz)), 9);
    const shine = .42 * soft + ice + fire * .91 + line * .75;
    const k = .046 + .12 * rim + .11 * soft + .105 * emission + shine * .55;
    const tint = mix(hue, fire > .04 ? gold : foam, min(1, .26 * soft + fire + ice));
    const reflection = mix(tint, light, .25 + .45 * soft);
    const root = cap ? p[ids[0]] : a, tip = cap ? p[ids[3]] : b;
    const f = ctx.createLinearGradient(root.x, root.y, tip.x, tip.y);
    const hot = .28 + .24 * (.5 + .5 * sin(3 * nx + 5.3 * ny + 1.7 * nz));
    f.addColorStop(0, ink(hue, .13 + .63 * emission + .12 * shine));
    f.addColorStop(.18, ink(hue, k * .57));
    f.addColorStop(hot - .04, ink(tint, k * .9));
    f.addColorStop(hot, ink(reflection, k * 1.35 + shine * .34));
    f.addColorStop(hot + .035, ink(tint, k * 1.05));
    f.addColorStop(.76, ink(tint, k * .56));
    f.addColorStop(.96, ink(tint, k + shine * .45));
    f.addColorStop(1, ink(reflection, k * 1.8 + .08));
    ctx.beginPath();
    for (const i of ids) ctx.lineTo(p[i].x, p[i].y);
    ctx.closePath();
    ctx.fillStyle = f;
    ctx.fill();
    ctx.lineWidth = edge;
    ctx.strokeStyle = rgba(reflection, min(.84, .19 + .27 * rim + shine * .34));
    ctx.stroke();
    if (cap) {
      ctx.beginPath();
      ctx.moveTo(p[ids[0]].x, p[ids[0]].y);
      ctx.lineTo(p[ids[3]].x, p[ids[3]].y);
      ctx.lineTo(p[ids[4]].x, p[ids[4]].y);
      ctx.fillStyle = rgba(hue, .085 + .07 * rim);
      ctx.fill();
    }
  }

  const sides = [[0, 5, 4, 3, 2, 1], [6, 7, 8, 9, 10, 11]];
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    sides.push([i, j, j + 6, i + 6]);
  }

  window.CrystalScene = class CrystalScene {
    draw(ctx, w, h, a) {
      const t = a.phase, beat = a.pulse;
      const scale = min(w * .29, h * .39);
      const ox = w * .5, oy = h * .5;
      const tilt = .72 + .24 * sin(.27 * t) + .09 * a.bass;
      const roll = -.38 + .29 * sin(.18 * t) + .09 * sin(.34 * t);
      const cx = cos(tilt), sx = sin(tilt), cz = cos(roll), sz = sin(roll);
      const project = (x, y, z) => {
        const B = cx * y - sx * z, Z = sx * y + cx * z;
        const X = cz * x - sz * B, Y = sz * x + cz * B;
        const f = scale * 5.1 / (5.1 - Z);
        return { X, Y, Z, x: ox + X * f, y: oy + Y * f };
      };
      ctx.fillStyle = '#100f1b';
      ctx.fillRect(0, 0, w, h);
      const core = project(-.16 + .07 * sin(.58 * t), .012, .13 + .07 * sin(.27 * t));
      const r = scale * (.158 + .062 * a.bass + .032 * beat);
      const haze = project(.68, -.42, .08);
      ctx.globalCompositeOperation = 'screen';
      bloom(ctx, ox, oy, scale * 2.3, iris, .21);
      bloom(ctx, core.x, core.y, scale * 1.5, rose, .27 + .15 * a.level);
      bloom(ctx, haze.x, haze.y, scale * 1.36, foam, .18);
      ctx.globalCompositeOperation = 'source-over';

      const plates = [];
      const count = 94;
      for (let i = 0; i < count; i++) {
        const u = i * TAU / count, theta = u + .118 * t;
        const band = a.bands[Math.round((.5 + .5 * sin(2 * u)) * 47)];
        const ripple = sin(3 * u + .62 * t) + .48 * sin(7 * u - t * .46);
        const length = .47 + .13 * ripple + .26 * band + .085 * sin(12 * u + .69 * t) + .12 * beat;
        const roll = .88 * sin(2 * u + .48 * t) + .38 * sin(5 * u - .2 * t) + .19 * a.mid;
        const radius = .713 + .06 * sin(3 * u - .52 * t) + .094 * a.bass;
        const depth = .125 * sin(3 * u + .52 * t) + .065 * cos(5 * u - .33 * t);
        const facing = .43 + .19 * sin(2 * u + .84 * t) + .1 * a.high;
        const pts = prism(theta, length, roll, radius, depth, .021, facing, project);
        const temp = .5 + .5 * sin(theta - .43 + .45 * sin(t * .22));
        const tint = mix(mix(iris, foam, .56 * (.5 + .5 * sin(theta * 4 + t * .31))), mix(rose, gold, max(0, cos(theta + .6)) * .8), temp);
        const power = .15 + .35 * band + .74 * pow(max(0, sin(3 * u + .65 * t)), 4);
        plates.push({p: pts, z: (pts[1].Z + pts[4].Z) * .5, tint, power});
      }
      plates.sort((a, b) => a.z - b.z);
      // Reframe the projected silhouette as the blades open. The maximum
      // camera distance is set by the tips, not by the undeformed ring.
      let left = w, right = 0, top = h, bottom = 0;
      for (const plate of plates) {
        for (const p of plate.p) {
          left = min(left, p.x); right = max(right, p.x);
          top = min(top, p.y); bottom = max(bottom, p.y);
        }
      }
      const zoom = min(1, .93 * w / (right - left), .91 * h / (bottom - top));
      const x = (left + right) * .5, y = (top + bottom) * .5;
      ctx.save();
      ctx.translate(ox, oy);
      ctx.scale(zoom, zoom);
      ctx.translate(-x, -y);
      let center = false;
      const pearl = () => {
        ctx.globalCompositeOperation = 'screen';
        bloom(ctx, core.x, core.y, r * 4.5, rose, .89);
        bloom(ctx, core.x, core.y, r * 2.1, blush, .8);
        ctx.globalCompositeOperation = 'source-over';
        const ball = ctx.createRadialGradient(core.x - .3 * r, core.y - .37 * r, 0, core.x, core.y, r);
        ball.addColorStop(0, '#fffaf3'); ball.addColorStop(.38, '#fce5ea');
        ball.addColorStop(.82, '#fbb3c8'); ball.addColorStop(1, '#eb6f92');
        ctx.fillStyle = ball; ctx.beginPath(); ctx.arc(core.x, core.y, r, 0, TAU); ctx.fill();
      };
      for (const plate of plates) {
        if (!center && plate.z > core.Z) { pearl(); center = true; }
        for (let i = 0; i < sides.length; i++) {
          face(ctx, plate.p, sides[i], plate.tint, plate.power, i < 2, max(.62, .0031 * scale));
        }
      }
      if (!center) pearl();
      ctx.globalCompositeOperation = 'screen';
      const cold = project(-.52, -.42, .2);
      bloom(ctx, cold.x, cold.y, scale * .64, foam, .18 + .19 * a.mid);
      bloom(ctx, core.x, core.y, scale * .86, rose, .54 + .23 * beat);
      const flare = project(.67, .35 * sin(.36 * t) + .13, .32);
      bloom(ctx, flare.x, flare.y, scale * .66, gold, .32 + .39 * a.high);
      bloom(ctx, flare.x, flare.y, scale * .22, blush, .22 + .48 * beat);
      ctx.restore();
    }
  };
})();

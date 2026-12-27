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

  window.Logo = class Logo {
    angle = 0;
    turning = true;

    update(dt, motion) {
      if (!this.turning) return;
      this.angle += dt * (1.55 + .52 * motion.bass + .95 * motion.pulse);
    }

    draw({ ctx, w, h }) {
      if (w < 2 || h < 2) return;
      const t = this.turning ? this.angle : 0;
      // Linger on the number, sweep quickly through each edge-on view.
      const turn = t - .23 * sin(2 * t) - .16;
      const facing = cos(turn);
      const yaw = sin(turn) * (facing < 0 ? -1 : 1);
      const pitch = (.35 * sin(1.5 * t) - .13) * abs(facing);
      const roll = .22 * sin(2 * t) + .13 * sin(t);
      const cp = cos(pitch), sp = sin(pitch);
      const size = min(w, h);
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.translate(w * .5, h * .5);
      const scale = size / 505;
      ctx.scale(scale, scale);

      const glow = ctx.createRadialGradient(0, 8, 24, 0, 8, 272);
      glow.addColorStop(0, '#403d52');
      glow.addColorStop(1, '#26233a00');
      ctx.fillStyle = glow;
      ctx.fillRect(-272, -272, 544, 544);
      ctx.rotate(roll);
      ctx.lineWidth = 1.4;
      ctx.lineJoin = 'round';

      // The reverse is engraved in its own reading direction. Both sides
      // meet at the same silhouette when the plate passes edge-on.
      function point([x, y], z) {
        x -= 176.5; y -= 172;
        const depth = z * abs(facing) - x * yaw;
        return [x * abs(facing) + z * yaw, y * cp - depth * sp, depth * cp + y * sp];
      }
      const walls = [];
      const faces = plates.map((shape, k) => {
        const front = shape.map(p => point(p, 22));
        const back = shape.map(p => point(p, -22));
        front.forEach((v, i) => {
          const j = (i + 1) % shape.length;
          const dx = front[j][0] - v[0], dy = front[j][1] - v[1];
          const shine = .5 + .5 * (dx - dy) / (Math.SQRT2 * Math.hypot(dx, dy) || 1);
          const light = k ? 31 + 34 * shine : 15;
          walls.push({ path: [back[i], back[j], front[j], v],
            depth: v[2] + front[j][2], color: 'hsl(256,22%,' + light + '%)' });
        });
        return front;
      });
      walls.sort((a, b) => a.depth - b.depth);
      for (const wall of walls) polygon(ctx, wall.path, wall.color, '#908caa');
      polygon(ctx, faces[0], '#100f1b', '#403d52');
      const enamel = ctx.createLinearGradient(-115, -150, 88, 175);
      enamel.addColorStop(0, '#9ccfd8');
      enamel.addColorStop(.24, '#e0def4');
      enamel.addColorStop(.48 + .16 * sin(2 * t), '#fffaf3');
      enamel.addColorStop(.78, '#e0def4');
      enamel.addColorStop(1, '#c4a7e7');
      for (const face of faces.slice(1)) polygon(ctx, face, enamel, '#fffaf3');
      for (const digit of digits) {
        const under = digit.map(p => point(p, 22));
        const top = digit.map(p => point(p, 30));
        for (let i = 0; i < top.length; i++) {
          const j = (i + 1) % top.length;
          polygon(ctx, [under[i], under[j], top[j], top[i]], '#9a3657', '#9a3657');
        }
        polygon(ctx, top, '#eb6f92', '#ffacca');
      }
      ctx.restore();
    }
  };
})();

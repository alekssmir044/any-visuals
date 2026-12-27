(() => {
  'use strict';
  const { PI, sin, cos, abs, min, max, hypot } = Math;
  const TAU = 2 * PI, EPS = 1e-7;
  const clamp = n => min(1, max(0, n));
  const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const unit = a => {
    const length = hypot(...a);
    return a.map(v => v / length);
  };
  const cross = ([x,y,z], [a,b,c]) => [y*c-z*b, z*a-x*c, x*b-y*a];

  // Six closed solids made from Vector.svg. Y points down, +Z faces the viewer.
  // Build once, including the rear bevels. Neither light nor sound moves a vertex.
  const mesh = [], outline = [];
  function solid(part, material, depth, bevel, shape) {
    const n = shape.length;
    const ring = shape.map(([x,y]) => [x - 176.5, y - 160.25]);
    const area = ring.reduce((a,[x,y],i) => a + x*ring[(i+1)%n][1] - y*ring[(i+1)%n][0], 0);
    if (area < 0) ring.reverse();

    const inward = ring.map(([x,y], i) => {
      const [u,v] = ring[(i+1)%n];
      return unit([y-v, u-x]);
    });
    const inset = ring.map(([x,y], i) => {
      const a = inward[(i+n-1)%n], b = inward[i];
      const k = bevel / (1 + a[0]*b[0] + a[1]*b[1]);
      return [x + k*(a[0]+b[0]), y + k*(a[1]+b[1])];
    });
    function add(kind, points) {
      const normal = unit(cross(sub(points[1], points[0]), sub(points[2], points[0])));
      mesh.push({part, material, kind, points, normal});
    }
    const wall = side => ring.map(([x,y]) => [x,y,side*(depth-bevel)]);
    const front = wall(1), back = wall(-1);
    for (let i=0; i<n; i++) {
      const j = (i+1)%n;
      add('wall', [back[i],back[j],front[j],front[i]]);
      outline.push([back[i],back[j]], [front[i],front[j]], [front[i],back[i]]);
    }
    for (const side of [1,-1]) {
      const edge = side === 1 ? front : back;
      const cap = inset.map(([x,y]) => [x,y,side*depth]);
      for (let i=0; i<n; i++) {
        const j = (i+1)%n;
        const quad = [edge[i],edge[j],cap[j],cap[i]];
        add('bevel', side === 1 ? quad : quad.reverse());
      }
      add('face', side === 1 ? cap : cap.reverse());
    }
  }
  solid(0,'ink',16,1.4, [[109.5,124],[89.5,283.5],[270,265],[284.5,133.5]]);
  solid(1,'pearl',20,2.1, [[353,181.5],[205.5,0],[178,171.5]]);
  solid(2,'pearl',20,2.1, [[0,217.5],[138.5,320.5],[171,127.5]]);
  solid(3,'pearl',20,2.1, [[311.5,302],[154,302],[268,132.5]]);
  solid(4,'rose',28,2, [[104.5,162.5],[89.5,284],[145.5,278],[171,127.5]]);
  solid(5,'rose',28,2, [[185,128],[178,171.5],[239.5,175],[172,275],[270,265],[284.5,133.5]]);

  // Split intersecting polygons once in model space. Walking this BSP tree
  // back to front keeps the side walls and raised digits correctly occluded
  // even when the camera is exactly level with the narrow edge.
  function partition(faces) {
    if (!faces.length) return null;
    const plane = faces[0], axis = plane.normal, offset = dot(axis, plane.points[0]);
    const behind = [], above = [], flat = [];
    for (const face of faces) {
      const p = face.points, distances = p.map(v => dot(axis,v) - offset);
      const lo = min(...distances), hi = max(...distances);
      if (lo >= -EPS && hi <= EPS) flat.push(face);
      else if (hi <= EPS) behind.push(face);
      else if (lo >= -EPS) above.push(face);
      else {
        const a = [], b = [];
        for (let i=0; i<p.length; i++) {
          const j = (i+1)%p.length, d = distances[i], e = distances[j];
          if (d <= EPS) a.push(p[i]);
          if (d >= -EPS) b.push(p[i]);
          if ((d > EPS && e < -EPS) || (d < -EPS && e > EPS)) {
            const cut = p[i].map((x,k) => x + (p[j][k]-x) * d/(d-e));
            a.push(cut);
            b.push(cut);
          }
        }
        behind.push({...face, points:a});
        above.push({...face, points:b});
      }
    }
    return {axis, flat, behind:partition(behind), above:partition(above)};
  }
  // Start with the parallel cap planes to keep the polygon count small.
  const tree = partition([...mesh].sort((a,b) => abs(b.normal[2])-abs(a.normal[2])));

  const enamel = {
    ink:   ['#272437','#191724','#100f1b','#26233a'],
    pearl: ['#9ccfd8','#e0def4','#fffaf3','#c4a7e7'],
    rose:  ['#f69aaa','#eb6f92','#f27d9c','#d55880']
  };
  const walls = {
    ink:   [[18,16,30],[110,106,134]],
    pearl: [[67,57,87],[220,208,248]],
    rose:  [[119,41,66],[255,171,187]]
  };
  function lighting(ctx, face, c, s) {
    const [x,y,z] = face.normal;
    const nx = x*c + z*s, nz = z*c - x*s;
    if (face.kind === 'face') {
      const [a,b,d,e] = enamel[face.material];
      const g = ctx.createLinearGradient(-137,-173,125,155);
      g.addColorStop(0,a);
      g.addColorStop(.24,b);
      g.addColorStop(.51 + nx*.18,d);
      g.addColorStop(1,e);
      return g;
    }
    const [dark,bright] = walls[face.material];
    const light = clamp(.29 + .32*nz - .24*nx - .42*y);
    const tint = t => 'rgb(' + dark.map((v,i) => Math.round(v + clamp(t)*(bright[i]-v))).join(',') + ')';
    if (face.kind === 'bevel') return tint(light + .22);
    const g = ctx.createLinearGradient(0,-161,0,161);
    g.addColorStop(0, tint(light + .27));
    g.addColorStop(.32 + .2*nx, tint(light - .35));
    g.addColorStop(.55 + .16*nx, tint(light + .43));
    g.addColorStop(1, tint(light - .18));
    return g;
  }
  function drawModel(ctx, c, s) {
    const paint = new Map();
    function visit(node) {
      if (!node) return;
      const front = node.axis[2]*c - node.axis[0]*s > 0;
      visit(front ? node.behind : node.above);
      for (const face of node.flat) {
        const n = face.normal;
        if (n[2]*c - n[0]*s <= EPS) continue;
        if (!paint.has(n)) paint.set(n, lighting(ctx,face,c,s));
        ctx.beginPath();
        for (const [x,y,z] of face.points) ctx.lineTo(x*c + z*s, y);
        ctx.closePath();
        ctx.strokeStyle = ctx.fillStyle = paint.get(n);
        ctx.stroke();
        ctx.fill();
      }
      visit(front ? node.above : node.behind);
    }
    ctx.lineJoin = 'round';
    // Cover subpixel seams between coplanar fragments on small canvases.
    ctx.lineWidth = max(.85, 1.15 / ctx.getTransform().a);
    visit(tree);
  }

  // Intersect rays with the projected edges to follow the actual silhouette.
  // Narrow the fan with the model so its profile gets as many samples as the face.
  const count = 320;
  const rays = Array.from({length:count}, (_,i) => {
    const a = i * TAU / count;
    return {x:sin(a), y:-cos(a), phase:a, frequency:abs(2*i/count-1)};
  });
  function silhouette(c, s) {
    const aspect = hypot(c,.17*s);
    // Give each projected edge a rounded margin, including the three sharp tips.
    const pad = 12;
    const segments = outline.map(([a,b]) => {
      const x = a[0]*c + a[2]*s, y = a[1];
      const dx = b[0]*c + b[2]*s - x, dy = b[1] - y;
      const shift = Math.sign(x*dy-y*dx)*pad/max(EPS,hypot(dx,dy));
      const u = x + dy*shift, v = y - dx*shift;
      return {x,y,dx,dy,u,v,area:u*dy-v*dx};
    });
    const trace = rays.map(ray => {
      const [rx,ry] = unit([ray.x*aspect,ray.y]);
      let r = 0;
      for (const {x,y,dx,dy,u,v,area} of segments) {
        const dist = x*ry - y*rx;
        if (abs(dist) < pad) r = max(r,x*rx + y*ry + Math.sqrt(pad*pad-dist*dist));
        const det = rx*dy - ry*dx;
        if (abs(det) < EPS) continue;
        const t = (u*ry - v*rx)/det;
        if (t >= -EPS && t <= 1+EPS) r = max(r,area/det);
      }
      return [r*rx, r*ry];
    });
    // Round only the light, never the metalwork.
    return rays.map((ray,i) => {
      let x = 0, y = 0;
      for (let j=-4; j<=4; j++) {
        const p = trace[(i+j+count)%count], weight = (5-abs(j))/25;
        x += p[0]*weight;
        y += p[1]*weight;
      }
      const [nx,ny] = unit([ray.x,ray.y*aspect]);
      return {x,y,nx,ny};
    });
  }

  window.Logo = class Logo {
    static mesh = mesh;
    angle = 0;
    turning = true;
    response = 1;
    edge = new Float32Array(count);
    power = 0;
    update(dt, m) {
      // A full ten-second turn at constant speed. Only the rim receives audio.
      if (this.turning) this.angle = (this.angle + dt * TAU / 10) % TAU;
      const t = m.time, last = m.bands.length - 1;
      const smooth = dt ? 1 - Math.exp(-dt*30) : 1;
      const energy = clamp(.30*m.level + .35*m.bass + .22*m.mid + .3*m.hit);
      this.power += (energy-this.power)*smooth;
      for (let i=0; i<count; i++) {
        const {phase:a,frequency} = rays[i];
        const bin = Math.round(frequency*last);
        const local = (m.bands[max(0,bin-2)] + 2*m.bands[bin] + m.bands[min(last,bin+2)])*.25;
        const pulse = 14*m.hit + 6*m.bass + 17*local*local
          + (4*m.mid + 2*m.level)*sin(7*a - t*3.4 + sin(t*3 + 3*a))
          + 3*m.mid*cos(13*a + 4*t) + 2*m.high*sin(31*a - 8*t);
        this.edge[i] += (max(0,pulse)-this.edge[i])*smooth;
      }
    }

    corona(ctx, c, s, t) {
      const strength = this.response;
      const alpha = clamp(strength*(.12 + .82*this.power));
      const ink = ctx.createLinearGradient(-165,140,153,-154);
      ink.addColorStop(0,'#f6c177');
      ink.addColorStop(.24,'#eb6f92');
      ink.addColorStop(.56,'#e99ac1');
      ink.addColorStop(.76,'#c4a7e7');
      ink.addColorStop(1,'#9ccfd8');
      if (this.lastCos !== c || this.lastSin !== s) {
        this.rim = silhouette(c,s);
        this.lastCos = c;
        this.lastSin = s;
      }
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = ink;
      for (let layer=0; layer<7; layer++) {
        const path = new Path2D(), spread = layer/6;
        for (let i=0; i<count; i++) {
          const {x,y,nx,ny} = this.rim[i];
          const wave = this.power*sin(10*rays[i].phase - 4.6*t + layer*.42);
          const reach = strength*(this.edge[i]*(.45 + spread) + spread*(6 + 4*wave));
          const d = reach <= 38 ? reach : 38 + 25*(reach-38)/(reach-13);
          path.lineTo(x + nx*d, y + ny*d);
        }
        path.closePath();
        if (layer === 2) {
          for (const [width,opacity] of [[32,.04],[18,.065],[9,.11],[4,.22]]) {
            ctx.lineWidth = width;
            ctx.globalAlpha = opacity*alpha;
            ctx.stroke(path);
          }
        }
        ctx.lineWidth = layer === 2 ? 1.8 : .8;
        ctx.globalAlpha = alpha*(layer === 2 ? .91 : .3-.16*spread);
        ctx.stroke(path);
      }
      ctx.restore();
    }

    draw(ctx, w, h, m) {
      const a = this.turning ? this.angle : 0;
      const c = cos(a), s = sin(a);
      // Orthographic projection. The only scale is the viewport fit.
      const size = min(w*.61,h*.57)/353;
      ctx.save();
      ctx.translate(w*.5,h*(w<h ? .455 : .48));
      ctx.scale(size,size);
      const shade = ctx.createRadialGradient(0,0,0,0,0,285);
      shade.addColorStop(0,'#100f1be0');
      shade.addColorStop(.52,'#30243e9c');
      shade.addColorStop(1,'#19172400');
      ctx.fillStyle = shade;
      ctx.fillRect(-285,-285,570,570);
      if (this.response) this.corona(ctx,c,s,m.time);
      drawModel(ctx,c,s);
      ctx.restore();
    }
  };
})();

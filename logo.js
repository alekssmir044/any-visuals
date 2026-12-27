(() => {
  'use strict';
  const { PI, sin, cos, abs, min, max, hypot } = Math;
  const TAU = 2 * PI;
  const clamp = n => min(1, max(0, n));

  // Radii sampled from each transparent render, including hat, snow and ice.
  // Stored separately so file:// and the offline player need no pixel readback.
  const radii = Uint8Array.from(atob(window.WinterContours), c => c.charCodeAt(0));
  const frames = 240, front = 228;
  const count = 320;
  const rays = Array.from({length:count}, (_,i) => {
    const a = i * TAU / count;
    return {x:sin(a), y:-cos(a), phase:a, frequency:abs(2*i/count-1)};
  });
  // Geometry measured from the Blender model in its local coordinate space.
  // Socket XYZ, tip drift in X/Z, original length and radius of the root.
  const sockets = [
    [-12.5, -138.15, 7, -0.29, 1.83, 16.6, 4.32],
    [-0.5, -138.15, 10, -1.24, 3.11, 36.6, 7.93],
    [8.8, -138.15, 9, 0.73, 1.78, 21.6, 4.12],
    [18.5, -138.15, 5, -0.13, 2.55, 26.6, 5.52],
    [60.5, -138.15, 9, -0.09, 1.67, 17.6, 4.34],
    [70.5, -138.15, 6, -0.65, 3.44, 40.6, 8.63],
    [80.9, -138.15, 11, -0.02, 2.05, 25.6, 4.44],
    [94.5, -138.15, 8, -2.54, 4.11, 57.6, 10.85],
    [105.5, -138.15, 5, -0.74, 1.94, 22.6, 4.49],
    [120.5, -138.15, 9, 0.6, 2, 19.6, 5.28],
    [-170.5, -58.11, 8, 0.62, 1.89, 17.6, 4.38],
    [-160.5, -65.55, 11, 0.09, 2.94, 37.6, 6.68],
    [-152, -71.87, 8, -0.39, 1.5, 18.6, 3.61],
    [-141.5, -79.68, 12, 0.5, 2.44, 27.6, 5.67],
    [-106.5, -105.71, 8, 0.31, 1.78, 16.6, 4.69],
    [118.5, -14.34, 9, 0.25, 1.89, 17.6, 4.07],
    [131.5, -15.08, 8, 0.83, 3.5, 41.6, 8.73],
    [140.5, -15.59, 11, -0.2, 1.89, 24.6, 4.14],
    [154.5, -16.39, 6, -0.96, 2.61, 29.6, 6.56],
    [166.5, -17.08, 8, 0.05, 1.78, 15.6, 4.29]
  ];
  // XYZ, radius and the frames where the front/back facets are occluded.
  // These visibility intervals were ray-cast against the hat and the digits.
  const stars = [
    [23.5, 72.25, 22.7, 5, 59, 171, 37, 163],
    [80.5, 53.25, 22.7, 5, 48, 167, 48, 169],
    [114.5, 19.25, 22.7, 7, 28, 166, 68, 170],
    [139.5, 0.25, 22.7, 6, 41, 164, 55, 172],
    [26.5, 47.25, 22.7, 8, 52, 168, 44, 168],
    [-135.5, -55.75, 22.7, 4, 46, 173, 49, 163],
    [-95.5, -81.75, 22.7, 5, 49, 182, 47, 154],
    [-89.5, -45.75, 22.7, 6, 48, 183, 48, 153],
    [53.5, -127.75, 22.7, 6, 45, 168, 51, 168],
    [112.5, -82.75, 22.7, 7, 36, 150, 60, 186],
    [122.5, -129.75, 22.7, 3, 46, 157, 50, 179],
    [-47.5, -29.75, 30.1, 3.8, 49, 168, 47, 168],
    [-53.5, -68.75, 30.1, 4.8, 49, 168, 47, 168],
    [69.5, -80.75, 30.1, 4.6, 48, 167, 48, 169],
    [41.5, 6.25, 30.1, 4, 48, 168, 48, 168],
    [78.5, -27.75, 30.1, 3.6, 48, 167, 48, 169]
  ];
  const tilt = 7*PI/180, up = cos(tilt), depth = sin(tilt);
  function ornaments(frame, time) {
    const a = frame*TAU/frames + PI*.1;
    const c = cos(a), s = sin(a);
    const tick = time*24 % frames;
    const ice = sockets.map(([x,y,z,dx,dz,h,r], i) => {
      // The hidden 3.6 units of ice inside the gold rim stay anchored.
      const peak = 103 + (17*i)%40;
      const p = tick < peak ? tick/peak : (frames-tick)/(frames-peak);
      const scale = 1.32 + .48*p*p*(3-2*p);
      const length = h*scale;
      const u = x*c + z*s, v = (6-y)*up + (z*c-x*s)*depth;
      const endX = u + dx*c + dz*s, endY = v + length*up + (dz*c-dx*s)*depth;
      return {u,v,endX,endY,scale,r:r*.78,light:sin(a*3+i*1.72+time*1.65)};
    });
    return {c,s,ice};
  }

  function paintIce(ctx, {ice}) {
    // Build translucent facets behind the enamel. The opaque parts of the
    // rendered model occlude their roots, even when viewed edge-on.
    for (const {u,v,endX:x,endY:y,r,light} of ice) {
      const dx = x-u, dy = y-v;
      const shade = ctx.createLinearGradient(u-r,v,u+r,v-2*r*dx/dy);
      shade.addColorStop(0,'#e0def4d9');
      shade.addColorStop(.24,'#7f98bcaf');
      shade.addColorStop(.69,'#9ccfd899');
      shade.addColorStop(.94,'#e0def4eb');
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.moveTo(u-r,v);
      ctx.lineTo(u+dx*.32-r*.68,v+dy*.32);
      ctx.lineTo(x,y);
      ctx.lineTo(u+dx*.22+r*.72,v+dy*.22);
      ctx.lineTo(u+r,v);
      ctx.fill();
      ctx.fillStyle = 'rgba(230,250,255,' + (.45+.27*light) + ')';
      ctx.beginPath();
      ctx.moveTo(u-r*.6,v);
      ctx.lineTo(u+dx*.43+r*.14,v+dy*.43);
      ctx.lineTo(x,y);
      ctx.fill();
    }
  }

  const gleam = new Path2D('M0 -1 Q.055 -.09 .19 -.07 L.78 0 L.19 .07 Q.055 .09 0 1 Q-.055 .09 -.19 .07 L-.78 0 L-.19 -.07 Q-.055 -.09 0 -1');
  function twinkle(ctx, {c,s}, frame, t) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const halo = ctx.createRadialGradient(0,0,0,0,0,1.22);
    halo.addColorStop(0,'#fffaf3ee');
    halo.addColorStop(.18,'#f6c17794');
    halo.addColorStop(.49,'#f6c17732');
    halo.addColorStop(1,'#eb6f9200');
    for (let i=0; i<stars.length; i++) {
      const [x,y,z,r,leave,enter,start,end] = stars[i];
      if (c>0 ? (frame>leave && frame<enter) : (frame<start || frame>end)) continue;
      const face = c>0 ? z : -z;
      const n = c>0 ? i : i+stars.length;
      const phase = TAU*(t/10*(3+n%3) + n*.381966);
      const flash = (.5 + .5*cos(phase))**9 * Math.sqrt(abs(c));
      if (flash < .018) continue;
      const span = (7 + 1.65*r)*(.52+.64*flash);
      ctx.save();
      ctx.translate(x*c + face*s, (6-y)*up + (face*c-x*s)*depth);
      ctx.rotate(.17*sin(phase) + .08*s);
      ctx.scale(span,span);
      ctx.globalAlpha = flash;
      ctx.fillStyle = halo;
      ctx.fillRect(-1.22,-1.22,2.44,2.44);
      ctx.fillStyle = '#fffaf3';
      ctx.fill(gleam);
      ctx.rotate(PI/4);
      ctx.scale(.46,.43);
      ctx.globalAlpha *= .61;
      ctx.fill(gleam);
      ctx.restore();
    }
    ctx.restore();
  }

  function silhouette(frame, {c,s,ice}) {
    const aspect = hypot(c, .22*s);
    // Expand the baked contour around the moving ice tips. Sample the
    // tapered shafts too, so side views keep a continuous light ribbon.
    const index = Math.floor(frame);
    const next = (index + 1) % frames, f = frame - index;
    const trace = rays.map(({x,y}, i) => {
      const len = hypot(x*aspect,y);
      const dx = x*aspect/len, dy = y/len;
      let radius = ((1-f)*radii[index*count+i] + f*radii[next*count+i]) * (520/460);
      if (dy > 0) {
        for (const {u,v,endX,endY,r} of ice) {
          for (let k=0; k<=4; k++) {
            const f = .25*k;
            const tx = endX+(u-endX)*f, ty = endY+(v-endY)*f;
            const cross = tx*dy - ty*dx, pad = 12+r*f;
            if (abs(cross)<pad) {
              radius = max(radius, tx*dx+ty*dy + Math.sqrt(pad*pad-cross*cross));
            }
          }
        }
      }
      return [radius*dx, radius*dy];
    });
    return rays.map((ray,i) => {
      let x = 0, y = 0;
      for (let j=-5; j<=5; j++) {
        const p = trace[(i+j+count)%count], weight = (6-abs(j))/36;
        x += p[0]*weight;
        y += p[1]*weight;
      }
      const len = hypot(ray.x, ray.y*aspect);
      const nx = ray.x/len, ny = ray.y*aspect/len;
      return {x:x+7*nx, y:y+7*ny, nx, ny};
    });
  }

  window.Logo = class Logo {
    static scale(w,h) {
      return min(w*.61,h*.54)/353;
    }
    constructor(redraw) {
      this.model = new Model17(redraw);
    }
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

    corona(ctx, t) {
      const strength = this.response;
      const alpha = clamp(strength*(.12 + .82*this.power));
      const ink = ctx.createLinearGradient(-165,140,153,-154);
      ink.addColorStop(0,'#f6c177');
      ink.addColorStop(.24,'#eb6f92');
      ink.addColorStop(.56,'#e99ac1');
      ink.addColorStop(.76,'#c4a7e7');
      ink.addColorStop(1,'#9ccfd8');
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
      // Fit to the physical pixels of this screen. WebGL uses the exact
      // current rotation, including all angles between the contour samples.
      if (this.model.pending && !WinterStage.logo.last) return;
      const size = Logo.scale(w,h);
      const turn = this.turning ? this.angle*frames/TAU % frames : front;
      const fallback = this.model.program ? null : WinterStage.logo.frame(Math.round(turn)%frames,this.turning);
      if (!this.model.program && !fallback) return;
      const index = fallback ? fallback.index : turn;
      if (this.lastFrame !== index || this.lastTime !== m.time) {
        this.frost = ornaments(index, m.time);
        this.lastTime = m.time;
        this.lastFrame = index;
        this.rim = null;
      }
      const pixels = max(this.pixelBudget || 0, size*520*ctx.getTransform().a);
      const surface = this.model.render(this.frost, m.time, pixels);
      ctx.save();
      ctx.translate(w*.5,h*(w<h ? .455 : .438));
      ctx.scale(size,size);
      const shade = ctx.createRadialGradient(0,0,0,0,0,285);
      shade.addColorStop(0,'#100f1be0');
      shade.addColorStop(.52,'#30243e9c');
      shade.addColorStop(1,'#19172400');
      ctx.fillStyle = shade;
      ctx.fillRect(-285,-285,570,570);
      if (this.response) {
        this.rim ??= silhouette(index, this.frost);
        this.corona(ctx,m.time);
      }
      if (surface) {
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(surface,-260,-260,520,520);
      } else if (fallback) {
        paintIce(ctx, this.frost);
        ctx.imageSmoothingQuality = 'high';
        // The backup film stores two pixels per unit, centred on the camera.
        fallback.paint(ctx, -184, -216, 368, 432);
      }
      twinkle(ctx, this.frost, index, m.time);
      ctx.restore();
    }
  };
})();

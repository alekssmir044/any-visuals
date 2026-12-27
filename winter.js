(() => {
  'use strict';
  const { abs, sin, cos, min, max, floor, PI } = Math;
  const tau = 2*PI;
  const clamp = t => min(1, max(0, t));
  const wrap = (t, span) => t - floor(t / span)*span;
  const smooth = t => t*t*(3 - 2*t);

  // The controller and projector share the same strips. Decode ahead of the
  // playhead without keeping an entire turn in uncompressed GPU memory.
  class Film {
    cache = new Map();
    constructor(name, width, height, columns, rows, sheets) {
      Object.assign(this, {name, width, height, columns, sheets});
      this.perSheet = columns*rows;
    }
    load(n) {
      const cache = this.cache;
      if (cache.has(n)) {
        const item = cache.get(n);
        cache.delete(n);
        cache.set(n,item);
        return item;
      }
      const key = this.name + '-' + String(n).padStart(2, '0');
      const image = new Image();
      const item = {image, ready:false};
      image.src = window.winterFiles?.[key] || 'assets/winter/' + key + '.webp';
      item.loaded = image.decode().then(() => {
        item.ready = true;
        // On slower connections the playhead may already be on a later
        // strip. Show the first available pose until that strip is ready.
        if (!this.last) this.last = this.pose(n*this.perSheet, image);
        if (item.waiting) this.redraw?.();
      }).catch(() => {
        // Keep the last good pose until a failed sheet can be tried again.
        setTimeout(() => { if (cache.get(n) === item) cache.delete(n); }, 5000);
      });
      cache.set(n,item);
      if (cache.size > 3) cache.delete(cache.keys().next().value);
      return item;
    }
    pose(index, image) {
      const {width, height, columns, perSheet} = this;
      const sx = index % columns * width, sy = floor(index % perSheet / columns)*height;
      return {
        index,
        paint(ctx, x, y, w = width, h = height) {
          ctx.drawImage(image, sx, sy, width, height, x, y, w, h);
        }
      };
    }
    frame(index, playing = true) {
      const {perSheet} = this;
      const n = floor(index / perSheet), sheet = this.load(n);
      if (playing) this.load((n+1) % this.sheets);
      if (!sheet.ready) {
        sheet.waiting = true;
        return this.last;
      }
      if (this.last?.index !== index) this.last = this.pose(index, sheet.image);
      return this.last;
    }
  }
  // Backup poses are cropped to the visible area of a 1040 px render.
  const logo = new Film('backup',736,864,4,2,30);
  const dancer = new Film('dancer',240,448,6,4,12);

  // Seed the flakes once. Both windows can sample this field at the same
  // instant, regardless of refresh rate, viewport or the order of drawing.
  let seed = 1701;
  function random() {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const flakes = Array.from({length:640}, (_,i) => ({
    u:random(), v:random(), depth:random(), phase:random()*tau, crystal:i%17 === 0
  }));
  const crystal = new Path2D();
  for (let i=0; i<6; i++) {
    const x = cos(i*PI/3), y = sin(i*PI/3);
    crystal.moveTo(0,0);
    crystal.lineTo(x,y);
    for (const sign of [-1,1]) {
      crystal.moveTo(.48*x,.48*y);
      crystal.lineTo(.76*x - sign*.26*y, .76*y + sign*.26*x);
    }
  }

  function snow(ctx, w, h, t) {
    const size = min(1.7, max(.77, min(h,w)/780));
    const count = min(flakes.length, max(74, Math.round(w*h / (3400*size))));
    const wind = 24*sin(t*.4) + 12*cos(t*.81);
    ctx.save();
    const bounds = new Path2D();
    bounds.rect(0,0,w,h);
    ctx.clip(bounds);
    ctx.fillStyle = '#fffaf3';
    ctx.strokeStyle = '#e0def4';
    ctx.lineCap = 'round';
    for (let i=0; i<count; i++) {
      const {u,v,depth:d,phase:p,crystal:branch} = flakes[i];
      const drift = (wind + 17*sin(.9*t+p) + 9*cos(.38*t+2*p))*(d+.45);
      const x = wrap(u*(w+32) + drift*size, w+32)-16;
      const y = wrap(v*(h+32) + t*size*(27 + 77*d*d), h+32)-16;
      const r = size*(.68+1.6*d*d);
      ctx.globalAlpha = (.32 + .53*d)*(.87+.13*cos(t*1.6+p))*clamp((h-y)/(10*size));
      if (branch) {
        ctx.save();
        ctx.translate(x,y);
        ctx.rotate(p + t*(.21 + .25*d));
        const s = 4*size + 1.7*r;
        ctx.scale(s,s);
        ctx.lineWidth = .16;
        ctx.stroke(crystal);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(x,y,r,0,tau);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Per-pose base of the lower snowball. Pin this point to the moving feet
  // so the original upper-body dance stays intact during steps and jumps.
  const anchors = [
    [126,401],[126,401],[126,401],[126,398],[126,398],[126,398],[126,398],[126,401],[126,401],[126,404],[126,411],[126,413],
    [125,412],[123,413],[121,396],[120,393],[118,393],[116,393],[115,394],[114,398],[114,413],[113,405],[113,398],[113,394],
    [113,393],[113,393],[113,394],[113,400],[113,407],[113,413],[114,407],[115,397],[116,395],[117,396],[118,398],[119,404],
    [119,410],[119,413],[120,410],[119,400],[120,396],[120,394],[120,393],[120,394],[120,396],[120,400],[119,407],[120,413],
    [119,406],[120,399],[120,395],[120,393],[120,393],[120,393],[120,395],[120,399],[119,406],[120,413],[119,405],[120,399],
    [120,394],[119,393],[117,393],[117,393],[117,396],[116,399],[114,410],[114,413],[114,413],[113,413],[113,413],[113,413],
    [113,412],[115,413],[119,413],[119,413],[119,413],[119,413],[119,413],[119,413],[119,413],[119,413],[119,413],[119,413],
    [119,413],[119,413],[119,413],[119,413],[119,413],[119,413],[119,413],[119,413],[119,413],[119,413],[119,413],[119,413],
    [120,413],[120,413],[120,413],[120,413],[120,413],[120,413],[120,413],[120,413],[120,413],[119,413],[119,413],[119,413],
    [118,413],[118,413],[118,413],[118,413],[118,413],[118,413],[118,413],[118,413],[118,413],[119,413],[120,413],[121,413],
    [121,413],[121,413],[122,413],[123,413],[124,413],[124,413],[126,413],[127,413],[128,413],[130,413],[132,413],[134,413],
    [136,413],[139,413],[141,413],[141,413],[143,413],[144,413],[145,413],[144,413],[144,413],[142,413],[140,413],[138,412],
    [136,413],[134,413],[131,413],[129,413],[126,413],[124,413],[123,413],[121,413],[120,412],[125,410],[125,409],[125,409],
    [124,409],[122,411],[120,412],[120,413],[120,413],[120,413],[120,413],[120,413],[121,413],[120,413],[120,413],[120,413],
    [119,413],[119,413],[118,413],[118,413],[117,413],[116,413],[113,413],[111,413],[111,413],[112,413],[112,413],[114,413],
    [116,413],[116,413],[116,413],[115,413],[115,413],[115,413],[116,413],[116,413],[116,413],[116,413],[116,413],[116,413],
    [116,413],[116,413],[116,413],[116,413],[116,413],[116,413],[116,413],[116,413],[116,413],[116,413],[116,413],[116,413],
    [116,413],[116,413],[116,413],[116,413],[116,413],[116,413],[116,413],[116,413],[115,413],[115,413],[115,413],[115,413],
    [115,413],[115,413],[114,413],[114,413],[114,413],[116,413],[118,413],[120,413],[122,413],[123,413],[125,413],[126,413],
    [128,413],[128,413],[128,413],[128,413],[133,413],[126,412],[125,409],[123,407],[120,408],[117,408],[113,412],[112,413],
    [115,413],[114,413],[115,413],[111,413],[114,413],[113,413],[113,413],[113,413],[113,413],[113,413],[111,413],[110,413],
    [110,413],[110,413],[111,413],[111,413],[112,413],[113,413],[114,413],[114,413],[114,413],[114,413],[114,413],[114,413],
    [114,413],[114,413],[112,413],[112,411],[112,411],[112,411],[112,412],[112,413],[112,413],[112,413],[112,413],[112,413],
    [112,413],[113,413],[113,413],[113,413],[113,413],[113,413],[113,413],[113,413],[113,413],[113,413],[113,413],[113,413]
  ];

  function shoe(ctx, x, y, angle) {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    const ball = ctx.createRadialGradient(-7,-12,1,1,2,23);
    ball.addColorStop(0,'#fffaf3');
    ball.addColorStop(.58,'#dfdef0');
    ball.addColorStop(1,'#8587ac');
    ctx.fillStyle = ball;
    ctx.beginPath();
    ctx.ellipse(0,0,21,18,0,0,tau);
    ctx.fill();
    ctx.restore();
  }

  // Powder thrown backwards when a foot pushes off, with a larger spray
  // on the long slide. Use the same time as the pose, including on pause.
  function powder(ctx, step, slide) {
    ctx.save();
    ctx.fillStyle = '#e0def4';
    for (let i=0; i<28; i++) {
      const t = wrap(step + (i%7)*.035, 1);
      const x = -17 - t*(45 + (i*37)%109)*(1 + slide*.8);
      const y = -3 - 4*t*(1-t)*(10 + (i*17)%25 + slide*39);
      ctx.globalAlpha = (1-t)*(.56+.36*slide);
      ctx.beginPath();
      ctx.arc(x,y,1.3+(i%5)*.8,0,tau);
      ctx.fill();
    }
    ctx.restore();
  }

  function dance(ctx, w, h, time, hit) {
    const t = time % 12, direction = floor(time / 12)%2 ? -1 : 1;
    // Hide the cut between poses in the turn at the top of the last hop.
    const frame = dancer.frame((floor(t*24)+6)%288);
    if (!frame) return;
    const [cx, base] = anchors[frame.index];
    const ease = (a,b) => smooth(clamp((t-a)/(b-a)));
    const jump = (a,b) => {
      const p = clamp((t-a)/(b-a));
      return 4*p*(1-p);
    };
    // Six little skips, a cross-armed pause, a dash under 17, then skate,
    // moonwalk a short way back and hop to face the return direction.
    const slide = ease(7.35,7.95) - ease(9.2,9.7);
    const back = ease(9.55,9.85) - ease(10.65,11.02);
    const shuffle = ease(2.7,3.15) - ease(3.75,4.2);
    const travel = .265*ease(0,2.95) + .445*ease(4,7.6) + .29*ease(7.25,9.65)
      - .064*ease(9.7,10.75) + .064*ease(10.8,11.78);
    const scale = min(h*.264,w*.41)/408;
    const margin = 139*scale + min(12,w*.022);
    const x = margin + (w-2*margin)*(direction>0 ? travel : 1-travel);
    const step = t*2.5;
    const stride = (step-.1)*PI;
    const skip = ease(.2,.48) - ease(2.5,2.85);
    const finale = jump(11.45,12);
    const bounce = abs(sin(stride));
    const lift = bounce*(6 + 30*skip + 6*shuffle)*(1-slide) + 70*finale;
    const lean = .048*sin(stride) + .092*shuffle*sin(t*tau*2) - .16*slide
      + .105*back - .12*finale + .023*hit;
    const ground = h - max(7,scale*24);
    ctx.save();
    ctx.translate(x,ground);
    ctx.scale(direction*scale,scale);
    ctx.fillStyle = '#100f1b85';
    ctx.beginPath();
    ctx.ellipse(0,0,78-.26*lift,10,0,0,tau);
    ctx.fill();
    if (t<2.88 || (t>4 && t<9.78) || t>11.1) powder(ctx, step, slide);
    // Keep the planted foot on the floor, then swing it past the other.
    for (const side of [-1,1]) {
      const swing = side*sin(stride);
      const strideX = -side*cos(stride)*(19-9*shuffle)*(1-2*back);
      const toe = max(0,swing)*(1-slide);
      const footX = side*32 + strideX*(1-slide) + side*slide*16 + side*14*finale;
      shoe(ctx,footX,-18-lift-15*toe,side*.12 - .44*toe - .29*slide);
    }
    ctx.translate(0,-24-lift + 5*hit);
    ctx.rotate(lean);
    ctx.imageSmoothingQuality = 'high';
    frame.paint(ctx,-cx,-base);
    ctx.restore();
  }

  window.WinterStage = class WinterStage {
    static logo = logo;
    static dancer = dancer;
    // The logo strips are fetched lazily only if WebGL cannot draw the mesh.
    static ready = dancer.load(0).loaded;
    snow = true;
    dancer = true;
    constructor(redraw) {
      if (redraw) logo.redraw = dancer.redraw = redraw;
    }
    draw(ctx,w,h,t,m) {
      if (this.dancer) dance(ctx,w,h,t,m.hit);
      if (this.snow) snow(ctx,w,h,t);
    }
  };
})();

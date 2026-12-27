(() => {
  'use strict';

  const vertex = `#version 300 es
    void main() {
      vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
      gl_Position = vec4(p, 0., 1.);
    }`;

  const fragment = `#version 300 es
    precision highp float;
    uniform vec2 size, clock;
    uniform vec4 music, bands;
    uniform float hit;
    out vec4 pixel;

    const vec3 base = vec3(25,23,36)/255.;
    const vec3 love = vec3(235,111,146)/255.;
    const vec3 gold = vec3(246,193,119)/255.;
    const vec3 rose = vec3(235,188,186)/255.;
    const vec3 iris = vec3(196,167,231)/255.;
    const vec3 pine = vec3(49,116,143)/255.;
    const vec3 foam = vec3(156,207,216)/255.;
    const vec3 pearl = vec3(224,222,244)/255.;
    float lobe(float x) { return 1./(1.+x*x); }

    void main() {
      float t = .26*clock.x, s = .35*clock.y;
      float bass = music.x, mid = music.y, high = music.z;
      vec2 uv = (gl_FragCoord.xy - .5*size) / min(size.x,size.y);
      vec2 p = uv - vec2(.072*sin(t+.6), -.08+.055*cos(t*1.3));
      float twist = .39 + .27*sin(t) + .11*bass;
      p = mat2(cos(twist),sin(twist),-sin(twist),cos(twist))*p;

      // Bend two sets of wavefronts through the same decentered lens.
      p.xy += vec2(.038,.063+.025*mid)*sin(p.yx*6.4 + p*2.9 + vec2(t,-s));
      p.y += (.023+.007*bands.y)*cos(10.*p.x - 4.1*p.y + s);
      p.x += .018*sin(14.*p.y + 3.*p.x - t);
      float lens = inversesqrt(dot(p*vec2(.73,1.22),p) + .016+.014*bass);
      vec2 q = p*(1.+.55*lens);
      float u = q.y*22.8 + 1.46*sin(q.x*4.3 + q.y*3.1 - s) + s;
      float v = dot(q,vec2(10.3,4.1))+1.24*cos(4.4*q.y + t) - 1.3*s;
      float vein = sin(1.38*v + u*.38 + t);
      float f = sin(u)+(.74+.26*vein+.08*bands.x)*sin(v)
              + (.123+.08*high)*sin(.6*v - .88*u + 1.9*sin(v+s));

      // Scale the caustic by the screen-space derivative. Subpixel ridges
      // broaden instead of flickering as the wavefronts approach one another.
      float footprint = length(vec2(dFdx(f),dFdy(f)));
      float blur = .047+.013*high+.007*bands.w;
      float width = sqrt(blur*blur+.26*footprint*footprint);
      float d = f/width;
      float incidence = .5+.5*cos(.75*v-.33*u+1.6*vein+s);
      float refraction = .95+3.1*incidence+1.6*high;
      float source = .5+.5*sin(q.x*3.2-q.y*4.5 + .5*sin(u+v) + t);
      float shine = (.68+.43*source+.18*music.w+.14*hit)*sqrt(blur/width);
      vec3 cold = mix(pine,foam,.35+.65*incidence);
      vec3 warm = mix(love,gold,.5+.48*sin(.33*u-.54*v+t));
      vec3 halo = mix(iris, mix(cold,rose,incidence), .18+.14*source);
      vec3 light = halo*(.26*lobe(d*.29) + .18*lobe(d*.107));
      float split = refraction*blur;
      float spread = sqrt(blur*blur+.16*footprint*footprint);
      light += .89*cold*lobe((f-split)/spread*1.5);
      light += .52*warm*lobe((f+split)/spread*1.64);
      light += pearl*(1.16+.28*bands.z)*lobe(d*1.08);

      // Thin film fringes travel along just one side of each fold.
      float ripple = sin(19.*f + .37*v + sin(u + 1.4*s));
      light += mix(foam,iris,source)*(.084+.15*high)*lobe((f-.4)*3.)
             * (.5+.5*ripple) * smoothstep(.1,.3,f) * (1.-smoothstep(.06,.17,footprint));
      float edge = smoothstep(.18,1.13,length(uv*vec2(.87,1.12)));
      vec3 rgb = base*(.38+.48*source) + light*shine*(1.-.49*edge);
      rgb += iris*.038*lobe(.35*u-.41*v);
      // A soft shoulder preserves the hue of overlapping highlights.
      vec3 excess = max(rgb-.78,0.);
      rgb = min(rgb,vec3(.78)) + excess/(1.+excess*4.5);
      float grain = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
      pixel = vec4(rgb+.034*(grain-.5),1.);
    }`;

  function renderer(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
    if (!gl) return null;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return null;
    }
    gl.useProgram(program);
    const location = name => gl.getUniformLocation(program, name);
    const size = location('size'), clock = location('clock'), music = location('music');
    const bands = location('bands'), hit = location('hit');
    return a => {
      const { width, height } = canvas;
      gl.viewport(0, 0, width, height);
      gl.uniform2f(size, width, height);
      gl.uniform2f(clock, a.time, a.phase);
      gl.uniform4f(music, a.bass, a.mid, a.high, a.level);
      gl.uniform4f(bands, a.bands[5], a.bands[15], a.bands[28], a.bands[39]);
      gl.uniform1f(hit, a.pulse);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  }

  // Path-based filaments keep the fallback sharp even on large displays.
  function ribbons(ctx, w, h, a) {
    const { sin, cos } = Math, t = a.phase*.32;
    ctx.fillStyle = '#100f19';
    ctx.fillRect(0, 0, w, h);
    const scale = Math.min(w,h);
    ctx.translate(w*.5, h*.51);
    ctx.scale(scale, scale);
    ctx.rotate(.31+.11*sin(t));
    ctx.globalCompositeOperation = 'lighter';
    const extent = Math.hypot(w,h)/scale;
    const light = ctx.createLinearGradient(-.62, 0, .65, .18);
    ['#31748f','#c4a7e7','#eb6f92','#9ccfd8','#ebbcba','#f6c177'].forEach((color,i) => light.addColorStop(i/5,color));
    for (let k = -Math.ceil(7*extent); k <= 7*extent; k++) {
      const y = k*.081, phi = y*6.5 + t;
      const alpha = .6+.21*sin(k*2.7+t)+.14*a.level+.1*a.pulse;
      ctx.beginPath();
      for (let x = -extent*.6; x <= extent*.6; x += .007) {
        const lens = 1-.64/(1.+x*x*10+y*y*6+a.bass*.25);
        const bend = sin(x*7+phi+.64*sin(x*9-phi));
        ctx.lineTo(x+.046*sin(8.*y-5.*x+t), lens*y+(.055+.02*a.mid)*bend+.018*cos(15*x-phi*2));
      }
      for (const [width, opacity] of [[.055,.052],[.023,.098],[.009,.24],[.0035,.46],[.0016,.92]]) {
        ctx.lineWidth = width*(.9+a.high*.36);
        ctx.globalAlpha = alpha*opacity;
        ctx.strokeStyle = width < .002 ? '#e0def4' : light;
        ctx.stroke();
      }
    }
  }

  window.OpticsScene = class OpticsScene {
    init() {
      const canvas = this.canvas = document.createElement('canvas');
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.render = null; });
      canvas.addEventListener('webglcontextrestored', () => { this.render = renderer(canvas); });
      this.render = renderer(canvas);
    }

    draw(ctx, w, h, a) {
      if (w < 1 || h < 1) return;
      if (!this.canvas) this.init();
      ctx.save();
      try {
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        if (!this.render) return ribbons(ctx, w, h, a);
        const canvas = this.canvas;
        const scale = Math.min(1, Math.sqrt(1600000 / (w*h)));
        const width = Math.max(1, Math.round(w*scale)), height = Math.max(1, Math.round(h*scale));
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
        this.render(a);
        ctx.drawImage(canvas, 0, 0, w, h);
      } finally {
        ctx.restore();
      }
    }
  };
})();

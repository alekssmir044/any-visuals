// Orthographic 3D rendering of the holiday model. The two views share geometry,
// animation and a single WebGL surface, composited into the spectrum canvas.
(() => {
  'use strict';
  const vertex = `#version 300 es
    precision highp float;
    layout(location=0) in vec4 positionAndId;
    layout(location=1) in vec4 normalAndLight;
    layout(location=2) in vec2 pivotOrUV;
    uniform mat3 camera;
    uniform float growth[20];
    uniform float sparkle[32];
    centroid out vec3 pos;
    centroid out vec3 normal;
    out vec2 uv;
    out float light;
    out float flash;
    flat out int material;

    void main() {
      vec3 p = positionAndId.xyz / 128.;
      vec3 n = normalAndLight.xyz;
      int key = int(positionAndId.w);
      material = key & 31;
      int moving = key >> 5;
      light = normalAndLight.w;
      uv = pivotOrUV / 8192.;
      flash = 0.;
      if (moving > 0) {
        vec2 pivot = pivotOrUV / 128.;
        if (moving <= 20) {
          float scale = growth[moving-1];
          uv = vec2(pivot.y-p.y, p.x-pivot.x);
          p.y = pivot.y + (p.y - pivot.y) * scale;
          n.y /= scale;
        } else {
          flash = sparkle[moving-21];
          p.xy += (p.xy-pivot)*(.47*flash);
          n.xy /= 1.+.47*flash;
        }
      }
      pos = p;
      normal = camera * n;
      vec3 view = camera * (p - vec3(0.,6.,0.));
      gl_Position = vec4(view.xy/260., -view.z/310., 1.);
    }`;

  const fragment = `#version 300 es
    precision highp float;
    centroid in vec3 pos;
    centroid in vec3 normal;
    in vec2 uv;
    in float light;
    in float flash;
    flat in int material;
    uniform mat3 camera;
    uniform highp sampler3D grain;
    uniform sampler2D shadows;
    out vec4 pixel;

    // Noise is in model coordinates. Mip filtering keeps the small fibres
    // and powdered edges still under rotation and at projector distances.
    vec2 flecks(vec3 p) {
      return texture(grain,p/64.).rg-.5;
    }
    float strip(vec3 r, vec3 axis, float softness) {
      float d = dot(r,axis);
      return exp2(-d*d*softness);
    }
    vec3 studio(vec3 r) {
      vec3 sky = mix(vec3(.13,.065,.18),vec3(.30,.38,.54),r.y*.5+.5);
      float silk = strip(r,vec3(.92,.12,.38),36.);
      float ribbon = strip(r,vec3(-.2,.89,.41),110.);
      float softbox = strip(r,vec3(.18,.97,-.12),22.);
      return sky + vec3(1.,.89,.75)*silk + vec3(.61,.8,1.)*ribbon
          + vec3(.86,.95,1.)*softbox + .43*smoothstep(.35,.8,r.y);
    }
    float contact() {
      // Separate visibility at the front and back of each lacquered panel.
      vec2 p = (pos.xy/vec2(360.,328.)) + .5;
      p.y = (p.y + (pos.z < 0. ? 1. : 0.))*.5;
      vec3 ao = texture(shadows,p).rgb;
      return material == 0 ? ao.r : (material == 1 ? ao.g : ao.b);
    }

    void main() {
      vec3 n = normalize(normal);
      if (n.z < 0.) n = -n;
      vec3 view = vec3(0.,0.,1.);
      vec3 r = reflect(-view,n);
      vec3 key = vec3(-.49,.62,.61);
      vec3 fill = vec3(.79,.25,.56);
      float sun = max(dot(n,key),0.);
      float side = max(dot(n,fill),0.);
      float edge = 1.-clamp(n.z,0.,1.);
      float rim = edge*edge;
      float shade = .47+.46*sun+.28*side+.09*n.y;
      vec3 color;

      if (material == 1 || material == 3) {
        // Fir and ruby enamel. The painted gradient stays on the enamel
        // while narrow studio reflections slide across the clear coat.
        bool ruby = material == 3;
        float t = dot(uv, ruby ? vec2(.20,.80) : vec2(.35,.65));
        if (ruby) {
          color = mix(vec3(.40,.016,.155),vec3(.75,.053,.27),smoothstep(.0,.23,t));
          color = mix(color,vec3(.897,.34,.461),smoothstep(.23,.42,t));
          color = mix(color,vec3(.62,.013,.176),smoothstep(.42,.64,t));
          color = mix(color,vec3(.81,.125,.307),smoothstep(.64,1.,t));
        } else {
          color = mix(vec3(.014,.092,.14),vec3(.013,.263,.269),smoothstep(.0,.26,t));
          color = mix(color,vec3(.038,.354,.339),smoothstep(.26,.55,t));
          color = mix(color,vec3(.015,.16,.201),smoothstep(.55,.74,t));
          color = mix(color,vec3(.012,.403,.369),smoothstep(.74,1.,t));
        }
        float gloss = strip(r,vec3(.88,.25,-.32+uv.x*.18),24.);
        float sweep = strip(r,vec3(.28,.92,-.42+.24*uv.y),95.);
        vec2 fine = flecks(pos*.51);
        color *= (.705+.22*shade+.10*n.z+.074*fine.x);
        color += vec3(.13,.135,.17)*(.55*gloss+.36*sweep+.72*rim+.09*fine.y);
        color *= 1.-vec3(.78,.745,.66)*contact();
      } else if (material <= 4) {
        // The side walls catch a long strip of light along the bevel.
        float wall = 1.-abs(dot(n,camera[2]));
        float span = material==2 ? 18. : (material==4 ? 26.1 : 16.);
        float z = pos.z/span;
        float d = z*.85+pos.y*.006+camera[2].x*.58;
        float band = exp2(-5.*d*d);
        float lip = smoothstep(.74,1.,abs(z));
        vec3 base = material==2 ? vec3(.024,.203,.203) :
                    material==4 ? vec3(.462,.056,.171) : vec3(.051,.042,.098);
        color = base*(.29+.79*shade+wall*(.35*band-.19*lip));
        color += studio(r)*(.019+.048*rim)+wall*vec3(.049,.065,.09)*band;
        color += wall*vec3(.075,.049,.038)*lip;
        if (material==0) color *= 1.-.74*contact()*(1.-wall);
      } else if (material <= 6) {
        // A polished thread is often thinner than a pixel. Integrate its
        // highlight across the footprint to keep the trim stable in motion.
        float curve = smoothstep(.035,.68,length(fwidth(normal)));
        float phase = dot(pos.xy,vec2(.0046,.0023)) - camera[2].x*sign(pos.z);
        float band = exp2(-8.*phase*phase);
        float returnLight = exp2(-13.*(abs(phase)-1.04)*(abs(phase)-1.04));
        vec3 env = studio(normalize(r + .003*vec3(pos.xy,0.)));
        vec3 metal = material==5 ? vec3(1.,.644,.312) : vec3(1.,.79,.511);
        color = metal*(.244+.59*env+.095*sun)+.117*rim;
        color = mix(color,vec3(1.,.971,.845),smoothstep(.93,1.58,env.r)*.72);
        float streak = exp2(-140.*(phase-.39)*(phase-.39));
        float intensity = min(1.,band+.73*returnLight+.77*streak);
        vec3 brushed = mix(vec3(.553,.279,.129),vec3(1.,.963,.82),intensity);
        if (material==6) {
          brushed = mix(brushed,vec3(1.,.875,.628),.38);
          brushed *= .82+.21*sun+.13*side;
        }
        color = mix(color,brushed,material==6 ? .33+.46*curve : .27+.24*curve);
      } else if (material == 7) {
        color = mix(vec3(.91,.729,.47),vec3(1.,.994,.92),.73*flash+.24*sun);
      } else if (material == 8) {
        // Brushed cranberry cloth, with contact shadow in the bent tip.
        vec2 nap = flecks(pos*1.24);
        float felt = .797+.163*sun+.091*side+.018*n.y;
        color = vec3(.871,.304,.339)*(felt+.074*nap.x);
        color += vec3(.93,.90,1.)*(.105+.074*sun+.06*side)*rim*rim;
        color += vec3(.13,.25,.27)*(.23*sun+.13*side+.096*nap.y);
        color *= .817+.183*light;
      } else if (material == 9 || material == 10) {
        vec2 wool = flecks(pos*1.56);
        float tuft = flecks(pos*.31).x;
        bool pom = pos.x < -38.;
        float root = pom ? pos.y-108. : pos.y-103.+.155*(pos.x-45.);
        float down = smoothstep(-17.,14.,root);
        vec3 pile = pom ? pos-vec3(-74.,108.,27.) : vec3(.37*(pos.x-45.),root*3.,pos.z);
        float roll = max(0.,dot(camera*normalize(pile),key));
        float base = material==9 ? .686+.085*shade : .705+.089*shade;
        color = vec3(1.,.959,.954)*(base+.078*wool.r+.067*tuft+.049*down+.097*roll);
        color += vec3(.018,.03,.067)*(.68+.32*side-.4*down);
        color *= .8+.2*light;
      } else if (material <= 13) {
        vec2 frost = flecks(pos*1.42);
        color = mix(vec3(.594,.657,.771),vec3(.891,.912,.944),smoothstep(-.89,1.,n.y+.44*sun+.18*side));
        color *= (.854+.146*light)*(.997+.052*frost.x);
        if (material==12) color = mix(color,vec3(.85,.92,1.),.37);
        if (material==13) color = vec3(1.);
      } else {
        vec3 ref = studio(r);
        float ray = pow(max(dot(r,fill),0.),12.);
        float ridge = exp2(-1.85*(uv.y-.89)*(uv.y-.89));
        color = vec3(.382,.529,.651)+vec3(.173,.164,.161)*ref+.114*ray;
        color += vec3(.22,.193,.141)*rim+.054*ridge;
        if(material==15) color=mix(color,vec3(.812,.911,1.),.36);
        color *= .73+.27*smoothstep(2.,11.,uv.x);
      }
      pixel = vec4(clamp(color,0.,1.),1.);
    }`;

  // The standalone HTML already contains the mesh. On the site (and when
  // opening index.html from disk) start the controls and spectrum immediately.
  // A browser without acceleration only downloads the backup it actually uses.
  const source = document.currentScript?.src;
  let loading;
  function loadMesh() {
    if (window.WinterMesh) return;
    loading ??= new Promise((resolve,reject) => {
      const script = document.createElement('script');
      const url = new URL('assets/winter/mesh.js', source);
      url.search = new URL(source).search;
      script.src = url.href;
      script.onload = resolve;
      script.onerror = () => reject(Error('Could not load the 17 mesh'));
      document.head.append(script);
    });
    return loading;
  }

  async function unpack() {
    await loadMesh();
    const bytes = atob(window.WinterMesh);
    const data = new Uint8Array(bytes.length);
    for (let i=0; i<data.length; ++i) data[i]=bytes.charCodeAt(i);
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'));
    const raw = await new Response(stream).arrayBuffer();
    const [n,count] = new Uint32Array(raw,0,2);
    const offset = 8+n*16+count*4;
    if (offset+720*1312*3 !== raw.byteLength) throw Error('Invalid 17 mesh');
    return {
      vertices:new Uint8Array(raw,8,n*16),
      indices:new Uint32Array(raw,8+n*16,count),
      shadows:new Uint8Array(raw,offset)
    };
  }

  function compile(gl,type,src) {
    const shader=gl.createShader(type);
    gl.shaderSource(shader,src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  function pipeline(gl,mesh) {
    const program=gl.createProgram();
    for (const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
      const shader=compile(gl,type,src);
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    for (const [target,data] of [[gl.ARRAY_BUFFER,mesh.vertices],[gl.ELEMENT_ARRAY_BUFFER,mesh.indices]]) {
      gl.bindBuffer(target,gl.createBuffer());
      gl.bufferData(target,data,gl.STATIC_DRAW);
    }
    gl.vertexAttribPointer(0,4,gl.SHORT,false,16,0);
    gl.vertexAttribPointer(1,4,gl.BYTE,true,16,8);
    gl.vertexAttribPointer(2,2,gl.SHORT,false,16,12);
    for (let i=0;i<3;i++) gl.enableVertexAttribArray(i);
    let seed=17;
    const yarn=new Uint8Array(64*64*64*2);
    for (let i=0;i<yarn.length;i++) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      yarn[i]=seed>>>24;
    }
    gl.bindTexture(gl.TEXTURE_3D,gl.createTexture());
    gl.texImage3D(gl.TEXTURE_3D,0,gl.RG8,64,64,64,0,gl.RG,gl.UNSIGNED_BYTE,yarn);
    gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_3D);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB8,720,1312,0,gl.RGB,gl.UNSIGNED_BYTE,mesh.shadows);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.uniform1i(gl.getUniformLocation(program,'shadows'),1);
    gl.enable(gl.DEPTH_TEST);
    const loc=name=>gl.getUniformLocation(program,name);
    return {camera:loc('camera'),growth:loc('growth[0]'),sparkle:loc('sparkle[0]'),count:mesh.indices.length};
  }

  window.Model17 = class Model17 {
    growth = new Float32Array(20);
    sparkle = new Float32Array(32);
    constructor(redraw) {
      this.canvas = document.createElement('canvas');
      this.gl = this.canvas.getContext('webgl2',{
        alpha:true, antialias:true, preserveDrawingBuffer:true, premultipliedAlpha:true,
        failIfMajorPerformanceCaveat:true
      });
      this.canvas.addEventListener('webglcontextlost', e => {
        e.preventDefault();
        this.program=null;
        this.pending=false;
        redraw?.();
      });
      this.canvas.addEventListener('webglcontextrestored', () => { this.ready=this.setup(redraw); });
      this.ready=this.setup(redraw);
    }
    async setup(redraw) {
      if (!this.gl || !window.DecompressionStream) return false;
      this.pending=true;
      try {
        const mesh=await unpack();
        if (this.gl.isContextLost()) return false;
        this.program=pipeline(this.gl,mesh);
        this.limit=Math.min(2560,this.gl.getParameter(this.gl.MAX_RENDERBUFFER_SIZE));
        if (this.gl.getError()!==this.gl.NO_ERROR) throw Error('Could not upload the 17 mesh');
        this.time = -1;
      } catch (e) {
        console.warn('3D logo unavailable',e);
        this.program = null;
      } finally {
        this.pending=false;
      }
      redraw?.();
      return !!this.program;
    }
    render(frost, t, pixels) {
      const {gl,program,canvas}=this;
      if (!program || gl.isContextLost()) return null;
      const {s,c,ice}=frost;
      // Small displays benefit most from supersampling. Cap framebuffer cost
      // for large projectors while still covering the physical pixels at 4K.
      const height=Math.min(this.limit,Math.ceil((pixels+Math.min(pixels,480))/16)*16);
      if (this.time===t && this.c===c && this.s===s && canvas.width>=height) return canvas;
      if (canvas.width!==height) {
        canvas.width=canvas.height=height;
        gl.viewport(0,0,height,height);
      }
      this.time=t;this.c=c;this.s=s;
      const tilt=7*Math.PI/180, u=Math.cos(tilt), v=Math.sin(tilt);
      gl.uniformMatrix3fv(program.camera,false,[c,s*v,-s*u,0,u,v,s,-c*v,c*u]);
      for(let i=0;i<this.growth.length;i++) this.growth[i]=ice[i].scale;
      for(let i=0;i<this.sparkle.length;i++) {
        const phase=2*Math.PI*(t/10*(3+i%3)+i*.381966);
        this.sparkle[i]=(.5+.5*Math.cos(phase))**9;
      }
      gl.uniform1fv(program.growth,this.growth);
      gl.uniform1fv(program.sparkle,this.sparkle);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.drawElements(gl.TRIANGLES,program.count,gl.UNSIGNED_INT,0);
      return canvas;
    }
  };
})();

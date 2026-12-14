'use strict';
(function (root) {
 const VIRAJ = (root.VIRAJ = root.VIRAJ || {});

 const NOISE_GLSL = `
  float hash(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  float noise2(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
  float fbm(vec2 p){return .52*noise2(p)+.26*noise2(2.11*p)+.14*noise2(4.21*p)+.08*noise2(8.7*p);}`;

 const ALPINE_GLSL = `
  uniform sampler2D horizon;
  vec3 alpine(vec3 v){
   float longitude=.813+atan(v.x,-v.z)/6.283185;
   float elevation=asin(clamp(v.y,-1.,1.));
   float h=min(1.56,.083+max(elevation+cameraPosition.y*.00064,-.015)*1.08);
   vec2 st=vec2(longitude,1.-(2048.-1303.797*h)/2176.);
   vec3 day=texture2D(horizon,st).rgb;
   float haze=1.-smoothstep(-.03,.26,elevation);
   return mix(day*vec3(1.07,1.04,1.02),vec3(.53,.69,.83),.17*haze*haze);
  }`;

 function buildWorld(scene, images, profile) {
  const T = root.THREE;
  const V = T.Vector3;
  const { sin, cos, abs, atan2 } = Math;
  const PI = Math.PI;
  const tau = 2 * PI;
  const { createRng, clamp, smooth, height } = VIRAJ.state;
  const rand = createRng(278);

  const ground = (x, z) => new V(x, height(x, z) - 0.11, z);

  // Gökyüzü küresi
  const sky = new T.Mesh(
   new T.SphereGeometry(1300, 48, 32),
   new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: { horizon: { value: images.sky } },
    vertexShader:
     'varying vec3 d; void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;
     ${ALPINE_GLSL}
     void main(){
      gl_FragColor=vec4(alpine(normalize(d)),1.);
      #include <colorspace_fragment>
     }`
   })
  );
  sky.renderOrder = -5;
  scene.add(sky);

  // Işıklar ve tek seferlik gölge haritası
  scene.add(new T.HemisphereLight(0xd4e5ff, 0xa8a39a, 1.44));
  const sun = new T.DirectionalLight(0xffe4bb, 2.55);
  sun.target.position.set(0, 34, 0);
  sun.position.set(-1100, 964, -736);
  scene.add(sun, sun.target);

  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
   left: -820,
   right: 820,
   top: 660,
   bottom: -660,
   near: 300,
   far: 3000
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(profile.shadowSize, profile.shadowSize);
  sun.shadow.bias = -0.00018;
  sun.shadow.normalBias = 0.09;
  sun.shadow.autoUpdate = false;
  sun.shadow.needsUpdate = true;

  // Statik geometri biriktiricisi (Color tekrar kullanımı ile açılış GC yükünü azaltır)
  let xyz = [];
  let rgb = [];
  let uv = [];
  const tmpColor = new T.Color();
  const tmpV = new V();

  function vert(p, c) {
   xyz.push(p.x, p.y, p.z);
   rgb.push(c.r, c.g, c.b);
  }
  function tri(a, b, c, col) {
   const color = col && col.isColor ? col : tmpColor.set(col);
   vert(a, color);
   vert(b, color);
   vert(c, color);
  }
  function quad(a, b, c, d, col) {
   tri(a, b, c, col);
   tri(a, c, d, col);
  }
  function bake(mat, hasUv) {
   const g = new T.BufferGeometry();
   g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
   g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
   if (hasUv) g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
   g.computeVertexNormals();
   const mesh = new T.Mesh(
    g,
    mat || new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, flatShading: true })
   );
   mesh.receiveShadow = true;
   scene.add(mesh);
   xyz = [];
   rgb = [];
   uv = [];
   return mesh;
  }

  const cube = new T.BoxGeometry();
  function shape(g, p, w, h, l, col, rot) {
   const a = g.attributes.position;
   const c = col && col.isColor ? col : tmpColor.set(col);
   const r = rot || 0;
   const cs = cos(r);
   const sn = sin(r);
   const count = g.index ? g.index.count : a.count;
   for (let j = 0; j < count; j++) {
    const k = g.index ? g.index.getX(j) : j;
    const x = a.getX(k) * w;
    const z = a.getZ(k) * l;
    tmpV.set(p.x + x * cs + z * sn, p.y + a.getY(k) * h, p.z + z * cs - x * sn);
    vert(tmpV, c);
   }
  }
  function box(p, w, h, l, c, r) {
   shape(cube, p, w, h, l, c, r);
  }

  // Yol ağı ve uzamsal ızgaralar
  const routes = [];
  const segments = [];
  const grid = new Map();
  const objects = new Map();
  const key = (i, j) => i * 1000 + j;
  const cell = x => Math.floor(x / 32);

  function put(index, k, item) {
   let bucket = index.get(k);
   if (!bucket) {
    bucket = [];
    index.set(k, bucket);
   }
   bucket.push(item);
  }

  function road(name, nodes, loop) {
   const isLoop = Boolean(loop);
   const spline = new T.CatmullRomCurve3(
    nodes.map(([x, z]) => new V(x, 0, z)),
    isLoop
   );
   spline.arcLengthDivisions = 4500;
   const length = spline.getLength();
   const n = Math.ceil(length / 2.8);
   const pts = spline.getSpacedPoints(n);
   const route = { name, length, pts, loop: isLoop, id: routes.length };
   routes.push(route);

   const directions = pts.map((p, i) =>
    pts[i === n ? (isLoop ? 1 : n) : i + 1]
     .clone()
     .sub(pts[i === 0 ? (isLoop ? n - 1 : 0) : i - 1])
     .normalize()
   );
   for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const d = b.clone().sub(a);
    const len = d.length();
    d.normalize();
    const seg = { a, b, d, len, route, start: (i * length) / n, da: directions[i], db: directions[i + 1] };
    segments.push(seg);
    for (let j = -1; j <= 1; j++) {
     for (let k = -1; k <= 1; k++) put(grid, key(cell(a.x) + j, cell(a.z) + k), seg);
    }
   }
  }

  const A = [-435, -135];
  const B = [-36, -421];
  const C = [462, 15];
  const D = [-80, 414];
  const E = [-448, 215];
  const F = [14, 8];

  road(
   'Göl Yolu',
   [
    [-470, 0], [-464, -70], A, [-440, -227], [-330, -351], [-213, -343], B,
    [92, -478], [202, -397], [341, -419], [483, -323], [400, -217], [475, -117], C,
    [371, 145], [447, 255], [366, 420], [207, 465], [65, 364], D,
    [-184, 476], [-338, 420], [-415, 344], E, [-481, 106]
   ],
   true
  );
  road('Çamlık Yolu', [A, [-340, -116], [-293, -193], [-195, -203], [-121, -87], [-53, -84], F, [121, 34], [207, -56], [283, -31], [350, 44], C]);
  road('Zirve Geçidi', [B, [-8, -306], [97, -256], [56, -152], [-6, -104], F, [12, 121], [-69, 208], [2, 301], D]);
  road('Vadi Yolu', [E, [-320, 231], [-269, 145], [-162, 135], [-99, 53], F]);
  road('Seyir Yolu', [[97, -256], [154, -310], [261, -311], [316, -217], [253, -138], [207, -56]]);

  function nearest(x, z, global) {
   let best = Infinity;
   let seg;
   let px;
   let pz;
   const list = global ? segments : grid.get(key(cell(x), cell(z))) || [];
   for (let i = 0; i < list.length; i++) {
    const s = list[i];
    const t = clamp((x - s.a.x) * s.d.x + (z - s.a.z) * s.d.z, 0, s.len);
    const a = s.a.x + t * s.d.x;
    const b = s.a.z + t * s.d.z;
    const d = (a - x) * (a - x) + (b - z) * (b - z);
    if (d < best) {
     best = d;
     seg = s;
     px = a;
     pz = b;
    }
   }
   return { seg, x: px, z: pz, d: Math.sqrt(best) };
  }

  // Başka bir rotaya olan gerçek dikey mesafe (dar açılı kavşak maskeleme ve Z-fighting engelleme)
  function otherRouteDist(x, z, routeId, lowerIdOnly) {
   let best = Infinity;
   const list = grid.get(key(cell(x), cell(z))) || [];
   for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if (lowerIdOnly ? s.route.id >= routeId : s.route.id === routeId) continue;
    const t = clamp((x - s.a.x) * s.d.x + (z - s.a.z) * s.d.z, 0, s.len);
    const a = s.a.x + t * s.d.x;
    const b = s.a.z + t * s.d.z;
    const d = (a - x) * (a - x) + (b - z) * (b - z);
    if (d < best) best = d;
   }
   return Math.sqrt(best);
  }

  function registerObject(p, r, kind) {
   const item = { p, r, kind: kind || 'solid' };
   for (let j = -1; j <= 1; j++) {
    for (let k = -1; k <= 1; k++) put(objects, key(cell(p.x) + j, cell(p.z) + k), item);
   }
   return item;
  }

  function hasObjectOverlap(x, z, r, minGap) {
   const list = objects.get(key(cell(x), cell(z))) || [];
   for (let i = 0; i < list.length; i++) {
    const o = list[i];
    const sum = r + o.r + minGap;
    const dx = x - o.p.x;
    const dz = z - o.p.z;
    if (dx * dx + dz * dz < sum * sum) return true;
   }
   return false;
  }

  function obstacle(p, r, kind, minGap) {
   const gap = minGap === undefined ? 0.55 : minGap;
   if (nearest(p.x, p.z).d < r + 8 || p.y < -4) return false;
   if (hasObjectOverlap(p.x, p.z, r, gap)) return false;
   registerObject(p, r, kind);
   return true;
  }

  function edge(s, end, w, offset) {
   const p = end ? s.b : s.a;
   const d = end ? s.db : s.da;
   const x = p.x - d.z * w;
   const z = p.z + d.x * w;
   return new V(x, height(x, z) + (offset || 0), z);
  }

  // Asfalt materyali ve araç temas gölgesi gölgelendiricisi
  const tarmac = new T.MeshStandardMaterial({
   map: images.asphalt,
   normalMap: images.roadN,
   normalScale: new T.Vector2(0.88, 0.88),
   roughness: 0.73,
   side: T.DoubleSide,
   vertexColors: true
  });
  const vehiclePose = new T.Vector4(0, 0, 0, 1);
  images.asphalt.repeat.set(0.135, 0.135);
  images.roadN.repeat.copy(images.asphalt.repeat);

  tarmac.onBeforeCompile = shader => {
   shader.uniforms.pose = { value: vehiclePose };
   shader.vertexShader =
    'varying vec2 roadPos;\n' +
    shader.vertexShader.replace(
     '#include <begin_vertex>',
     `
     #include <begin_vertex>
     roadPos=position.xz;
    `
    );
   shader.fragmentShader =
    'uniform vec4 pose; varying vec2 roadPos;\n' +
    shader.fragmentShader
     .replace(
      '#include <map_fragment>',
      `
      #include <map_fragment>
      vec2 m = vMapUv / .135;
      float grit=diffuseColor.r;
      float lane=abs(abs(m.x)-2.74);
      float groove=1.-smoothstep(.0,.48,abs(lane-.83));
      float shoulder=smoothstep(4.7,5.84,abs(m.x));
      float grain=texture2D(map,vMapUv*vec2(2.3,.19)).r;
      float aa=max(.005,.58*fwidth(m.x));
      float mark=(1.-smoothstep(.077-aa,.077+aa,abs(m.x)+(grit-.065)*.24))
       *(1.-smoothstep(3.93,4.02,mod(m.y,10.)));
      mark=max(mark,1.-smoothstep(.083-aa,.083+aa,abs(abs(m.x)-5.4)));
      vec3 aggregate=clamp((diffuseColor.rgb-.068)*2.75+.068,.014,.24);
      diffuseColor.rgb=aggregate*vec3(.93,1.,1.13)*(.51+grain*7.5)*(1.-.24*groove+.48*shoulder);
      diffuseColor.rgb+=vec3(.56,.55,.51)*mark*vColor.r*clamp(.17+grit*9.+grain*2.,.25,1.);
     `
     )
     .replace('#include <color_fragment>', '')
     .replace(
      '#include <opaque_fragment>',
      `
      vec2 point=roadPos-pose.xy;
      mat2 turn=mat2(pose.w,pose.z,-pose.z,pose.w);
      vec2 sh=turn*vec2(1.18,.79);
      vec2 local=turn*point;
      float occ=0.;
      for(int j=0;j<6;j++){
       float f=float(j)/5.;
       vec2 q=abs(local-f*sh)-vec2(.91,2.08)+vec2(.09,.18)*f+.20;
       float edge=length(max(q,vec2(0.)))+min(max(q.x,q.y),0.)-.34;
       occ=max(occ,1.-smoothstep(-.04,.04+f*.045,edge));
      }
      outgoingLight*=mix(vec3(1.),vec3(.38,.46,.56),occ);
      #include <opaque_fragment>
     `
     );
  };

  // Köşe bazlı gerçek kesişim maskeleme ve alt-katmana gizlenen dal uçları (0 Z-fighting)
  function tarmacPoint(s, end, w) {
   const p = end ? s.b : s.a;
   const d = end ? s.db : s.da;
   const x = p.x - d.z * w;
   const z = p.z + d.x * w;
   const dAny = otherRouteDist(x, z, s.route.id, false);
   const dDom = otherRouteDist(x, z, s.route.id, true);
   // Baskın rota (+0.006m) ile kenarda sıfıra sıfır birleşir, iç kısımda 36mm alta inerek Z-fighting'i önler.
   const tuck = 0.036 * smooth((5.55 - dDom) / 1.45);
   const y = height(x, z) + 0.006 - tuck;
   const markFade = smooth((dAny - 5.65) / 2.6);
   return { v: new V(x, y, z), fade: markFade };
  }

  function pushFadeVert(pt) {
   xyz.push(pt.v.x, pt.v.y, pt.v.z);
   rgb.push(pt.fade, pt.fade, pt.fade);
  }

  for (let i = 0; i < segments.length; i++) {
   const s = segments[i];
   const a = s.start;
   const b = a + s.len;
   for (let w = -2; w < 2; w++) {
    const l = w * 2.9;
    const r = (w + 1) * 2.9;
    const p00 = tarmacPoint(s, false, l);
    const p10 = tarmacPoint(s, false, r);
    const p11 = tarmacPoint(s, true, r);
    const p01 = tarmacPoint(s, true, l);
    pushFadeVert(p00); pushFadeVert(p10); pushFadeVert(p11);
    pushFadeVert(p00); pushFadeVert(p11); pushFadeVert(p01);
    uv.push(l, a, r, a, r, b, l, a, r, b, l, b);
   }
  }
  bake(tarmac, true);

  function planar(mat, size, shadow) {
   for (let i = 0; i < xyz.length; i += 3) uv.push(xyz[i] / size, xyz[i + 2] / size);
   bake(mat, true).castShadow = Boolean(shadow);
  }

  // Banket çakılı — başka rotanın asfalt koridoruna giren segmentler kırpılır
  for (let i = 0; i < segments.length; i++) {
   const s = segments[i];
   for (const side of [-1, 1]) {
    const outerW = side * (6.8 + 0.09 * rand());
    const p0 = edge(s, false, side * 5.78, -0.042);
    const p1 = edge(s, false, outerW, -0.042);
    const p2 = edge(s, true, outerW, -0.042);
    const p3 = edge(s, true, side * 5.78, -0.042);
    const mx = (p0.x + p1.x + p2.x + p3.x) * 0.25;
    const mz = (p0.z + p1.z + p2.z + p3.z) * 0.25;
    if (otherRouteDist(mx, mz, s.route.id, false) < 6.1) continue;
    quad(p0, p1, p2, p3, 0xffffff);
   }
  }
  planar(new T.MeshLambertMaterial({ map: images.gravel, side: T.DoubleSide, color: 0xe8e9ec }), 2.8, false);

  // Arazi parçaları (10x10 chunk)
  const earth = new T.MeshLambertMaterial({ vertexColors: true, map: images.grass, side: T.DoubleSide });
  for (let x = -600; x < 600; x += 120) {
   for (let z = -600; z < 600; z += 120) {
    for (let i = x; i < x + 120; i += 4) {
     for (let j = z; j < z + 120; j += 4) {
      tmpColor.setHex(0xc5e7ae).multiplyScalar(0.92 + 0.12 * sin(i * 0.04) * cos(j * 0.078) + 0.05 * rand());
      quad(ground(i, j), ground(i, j + 4), ground(i + 4, j + 4), ground(i + 4, j), tmpColor);
     }
    }
    planar(earth, 4.6, true);
   }
  }

  // Yol kenarı babaları (kavşaklardan uzak tutulur)
  function clearEdge(p) {
   return nearest(p.x, p.z).d > 6.15;
  }
  for (let i = 0; i < segments.length; i += 6) {
   const s = segments[i];
   const a = atan2(-s.d.x, -s.d.z);
   for (const side of [-1, 1]) {
    const p = edge(s, false, side * 6.5);
    if (!clearEdge(p)) continue;
    box(new V(p.x, p.y + 0.4, p.z), 0.12, 1.14, 0.13, 0xeeeeeb, a);
    box(new V(p.x, p.y + 0.8, p.z), 0.13, 0.25, 0.14, 0x182028, a);
    box(new V(p.x, p.y + 0.8, p.z), 0.08, 0.13, 0.15, 0xffaa43, a);
   }
  }
  // Açık yamaç bölge sınır işaret direkleri (görünmez duvar sürprizini önler)
  for (let z = -540; z <= 540; z += 24) {
   const h = height(555, z);
   if (h > -4.2) {
    box(new V(556, h + 0.5, z), 0.22, 1.25, 0.22, 0xc9b89c, 0);
    box(new V(556, h + 0.96, z), 0.24, 0.18, 0.24, 0xd8572a, 0);
   }
  }
  for (let x = -490; x <= 550; x += 24) {
   for (const bz of [-550, 550]) {
    const h = height(x, bz);
    if (h > -4.2) {
     const oz = bz > 0 ? bz + 1 : bz - 1;
     box(new V(x, h + 0.5, oz), 0.22, 1.25, 0.22, 0xc9b89c, 0);
     box(new V(x, h + 0.96, oz), 0.24, 0.18, 0.24, 0xd8572a, 0);
    }
   }
  }
  bake().castShadow = true;

  // Kayalar — gömülü görünmez kayalar ve çakışmalar engellenir
  const baseRock = new T.IcosahedronGeometry(1, 1);
  const rockAttr = baseRock.attributes.position;
  for (let i = 0; i < segments.length; i += 4) {
   const r = 1 + rand() * 3.2;
   const rot = rand() * tau;
   const p = edge(segments[i], false, (rand() > 0.43 ? 1 : -1) * (14 + rand() * 25), -0.9);
   const h = r * (0.75 + rand() * 0.67);
   const groundY = height(p.x, p.z) - 0.11;
   // Kayalar zeminin en az 0.55m üstüne çıkacak şekilde yükseltilir (gömülü görünmez engel oluşmaz).
   if (p.y + h * 0.95 < groundY + 0.55) p.y = groundY + 0.55 - h * 0.95;
   if (!obstacle(p, r * 1.15, 'rock', 0.8)) continue;

   tmpColor.setHex(0xe1ecfc).multiplyScalar(0.73 + rand() * 0.42);
   const point = k => {
    const v = new V().fromBufferAttribute(rockAttr, k);
    v.multiplyScalar(1 + 0.126 * sin(v.x * 7 + rot) * cos(v.z * 5 + v.y * 8) + 0.057 * sin(v.y * 18 + rot + v.z * 8));
    return v.multiply(new V(r, h, r * 1.12)).add(p);
   };
   for (let j = 0; j < rockAttr.count; j += 3) {
    const a = point(j);
    const b = point(j + 1);
    const c = point(j + 2);
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    tri(a, b, c, tmpColor);
    const axis = abs(n.x) > abs(n.y) && abs(n.x) > abs(n.z) ? 'x' : abs(n.y) > abs(n.z) ? 'y' : 'z';
    for (const v of [a, b, c]) uv.push((axis === 'x' ? v.z : v.x) / 4, (axis === 'y' ? v.z : v.y) / 4);
   }
  }
  bake(
   new T.MeshStandardMaterial({
    vertexColors: true,
    map: images.rock,
    normalMap: images.stoneN,
    normalScale: new T.Vector2(0.64, 0.64),
    roughness: 0.94
   }),
   true
  ).castShadow = true;

  // Orman ve yol kenarı çamları — kaya/ağaç içi çakışmasız
  const woods = [];
  for (let x = -510; x < 570; x += 90) {
   for (let z = -550; z < 550; z += 90) {
    for (let i = 0; i < 55; i++) {
     const p = ground(x + 90 * rand(), z + 90 * rand());
     if (sin(p.x / 52) * cos(p.z / 68) < -0.28 || !obstacle(p, 0.36, 'tree', 0.9)) continue;
     woods.push([p, 6 + rand() * 16]);
    }
   }
  }
  for (let i = 0; i < segments.length; i += 2) {
   const p = edge(segments[i], false, (rand() > 0.5 ? 1 : -1) * (10 + rand() * 15), -0.18);
   if (obstacle(p, 0.34, 'tree', 0.85)) woods.push([p, 6 + rand() * 12]);
  }

  function foliage(p, h, w, rotation, id, tint) {
   const x = w * 0.5 * cos(rotation);
   const z = w * 0.5 * sin(rotation);
   const a = new V(p.x - x, p.y, p.z - z);
   const b = new V(p.x + x, p.y, p.z + z);
   quad(a, b, new V(b.x, p.y + h, b.z), new V(a.x, p.y + h, a.z), tint);
   const l = id * 0.25 + 0.002;
   const r = l + 0.246;
   uv.push(l, 0, r, 0, r, 1, l, 0, r, 1, l, 1);
  }

  // Paylaşımlı bitki materyalleri (185 ayrı materyal yerine 3 paylaşımlı materyal)
  function createFoliageMaterial(map, cutoff) {
   const mat = new T.MeshLambertMaterial({ map, side: T.DoubleSide, alphaTest: cutoff, vertexColors: true });
   mat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace(
     '#include <defaultnormal_vertex>',
     `
     #include <defaultnormal_vertex>
     transformedNormal=normalMatrix*vec3(0.,1.,0.);
    `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
     '#include <normal_fragment_maps>',
     `
     #include <normal_fragment_maps>
     normal*=faceDirection;
    `
    );
   };
   return mat;
  }

  const pineMat = createFoliageMaterial(images.pines, 0.34);
  const pineDepthMat = new T.MeshDepthMaterial({
   depthPacking: T.RGBADepthPacking,
   map: images.pines,
   alphaTest: 0.48,
   side: T.DoubleSide
  });
  const herbMat = createFoliageMaterial(images.herbs, 0.4);

  function flushPlantBatch(mat, depthMat, shadow) {
   if (!xyz.length) return;
   const mesh = bake(mat, true);
   if (!shadow) mesh.layers.set(1);
   mesh.castShadow = shadow;
   if (depthMat) mesh.customDepthMaterial = depthMat;
  }

  for (let i = 0; i < woods.length; i++) {
   const [p, h] = woods[i];
   const a = rand() * PI;
   const id = Math.floor(rand() * 4);
   const w = h * (0.37 + rand() * 0.18);
   tmpColor.setHex(0xd5efea).multiplyScalar(0.8 + rand() * 0.54);
   p.y -= 0.48;
   for (let k = 0; k < 3; k++) foliage(p, h, w, a + (k * PI) / 3, id, tmpColor);
   if (i % 100 === 99 || i === woods.length - 1) flushPlantBatch(pineMat, pineDepthMat, true);
  }

  for (let i = 0; i < segments.length; i++) {
   for (let j = 0; j < 5; j++) {
    const p = edge(segments[i], false, (rand() > 0.5 ? 1 : -1) * (6.9 + rand() * 2.6), -0.105);
    p.addScaledVector(segments[i].d, rand() * 2.4);
    if (!clearEdge(p)) continue;
    const h = 0.21 + rand() * 0.46;
    const a = rand() * PI;
    const id = Math.floor(rand() * 4);
    p.y -= h * 0.12;
    tmpColor.setHex(0xdfe6bd).multiplyScalar(0.72 + rand() * 0.38);
    foliage(p, h, h * 2.45, a, id, tmpColor);
    foliage(p, h, h * 2.45, a + PI / 2, id, tmpColor);
   }
   if (i % 48 === 47 || i === segments.length - 1) flushPlantBatch(herbMat, null, false);
  }

  // Viraj tabelaları — 96 draw call yerine 2 toplu mesh + fiziksel çarpışma kaydı
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 128;
  signCanvas.height = 128;
  const sc = signCanvas.getContext('2d');
  sc.fillStyle = '#171c22';
  sc.fillRect(0, 0, 128, 128);
  sc.fillStyle = '#ffbf21';
  sc.fillRect(5, 5, 118, 118);
  sc.fillStyle = '#141922';
  sc.beginPath();
  sc.moveTo(21, 12);
  for (const pt of [[65, 12], [108, 64], [65, 116], [21, 116], [65, 64]]) sc.lineTo(pt[0], pt[1]);
  sc.fill();
  const signTex = new T.CanvasTexture(signCanvas);
  signTex.colorSpace = T.SRGBColorSpace;
  const signMat = new T.MeshBasicMaterial({ map: signTex, side: T.DoubleSide });

  const signFaces = [];
  for (let i = 0; i < segments.length; i += 6) {
   const s = segments[i];
   const d = s.da;
   const other = segments[i + 6];
   if (!other || s.route !== other.route) continue;
   const bend = d.x * other.d.z - d.z * other.d.x;
   if (abs(bend) < 0.29) continue;
   const side = bend > 0 ? -1 : 1;
   const p = edge(s, false, side * 7);
   if (!clearEdge(p)) continue;
   const rotY = atan2(-d.x, -d.z);
   box(new V(p.x, p.y + 0.84, p.z), 0.09, 1.95, 0.09, 0x44484a, rotY);
   signFaces.push({ p, rotY, side });
   if (!hasObjectOverlap(p.x, p.z, 0.24, 0.1)) registerObject(p, 0.24, 'sign');
  }
  if (xyz.length) bake();

  for (let i = 0; i < signFaces.length; i++) {
   const { p, rotY, side } = signFaces[i];
   const hw = 0.62 * -side;
   const hh = 0.62;
   const cs = cos(rotY);
   const sn = sin(rotY);
   const cx = p.x;
   const cy = p.y + 1.73;
   const cz = p.z;
   const dx = hw * cs;
   const dz = -hw * sn;
   const a = new V(cx - dx, cy - hh, cz - dz);
   const b = new V(cx + dx, cy - hh, cz + dz);
   const c = new V(cx + dx, cy + hh, cz + dz);
   const dPt = new V(cx - dx, cy + hh, cz - dz);
   quad(a, b, c, dPt, 0xffffff);
   uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
  }
  if (xyz.length) {
   const signMesh = bake(signMat, true);
   signMesh.receiveShadow = false;
  }

  // Geçici şablon geometrilerini temizle
  cube.dispose();
  baseRock.dispose();

  // Göl yüzeyi — FogExp2 sis uyumu + mesafe bazlı dalga sönümlemesi (sıfır uzak titreşim/ufuk kesilmesi)
  const waves = { value: 0 };
  const lake = new T.Mesh(
   new T.PlaneGeometry(4400, 4400),
   new T.ShaderMaterial({
    uniforms: {
     horizon: { value: images.sky },
     clock: waves,
     fogColor: { value: scene.fog.color },
     fogDensity: { value: scene.fog.density }
    },
    vertexShader:
     'varying vec3 p;void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}',
    fragmentShader: `varying vec3 p;uniform float clock;uniform vec3 fogColor;uniform float fogDensity;
     ${NOISE_GLSL}
     ${ALPINE_GLSL}
     void main(){
     vec3 ray=normalize(p-cameraPosition);
     float d=distance(cameraPosition,p);
     float waveAtten=smoothstep(950.,55.,d);
     float rawWave=fbm(p.xz*vec2(.66,2.8)+vec2(clock*.21,clock*.77));
     float wave=mix(.5,rawWave,waveAtten);
     vec3 reflected=normalize(vec3(ray.x+.026*(wave-.5),-ray.y+.14*(wave-.5),ray.z));
     vec3 water=mix(vec3(.002,.174,.22),alpine(reflected)*vec3(.78,1.,1.04),.59*pow(1.+ray.y,3.));
     float sun=pow(max(dot(normalize(ray.xz),normalize(vec2(-.86,-1.))),0.),16.);
     water+=vec3(1.,.94,.79)*sun*(.04+.9*waveAtten*smoothstep(.69,.8,rawWave));
     water*=.82+.36*wave;
     float fogFactor=1.-exp(-fogDensity*fogDensity*d*d);
     water=mix(water,fogColor,clamp(fogFactor,0.,1.));
     gl_FragColor=vec4(water,1.);
     #include <colorspace_fragment>
     }`
   })
  );
  lake.rotation.x = -PI / 2;
  lake.position.y = -5;
  scene.add(lake);

  function queryObjectsNear(x, z) {
   return objects.get(key(cell(x), cell(z))) || [];
  }

  return {
   sky,
   sun,
   lake,
   waves,
   vehiclePose,
   routes,
   segments,
   nearest,
   queryObjectsNear
  };
 }

 VIRAJ.buildWorld = buildWorld;
})(window);


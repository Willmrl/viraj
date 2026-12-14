'use strict';
async function startDrive() {
 const T = THREE;
 const $ = id => document.getElementById(id);
 const V = T.Vector3;
 const PI = Math.PI;
 const tau = 2 * PI;
 const { sin, cos, abs, min, max, atan2 } = Math;
 const clamp = T.MathUtils.clamp;

 const canvas = $('world');
 const loadingEl = $('loading');
 const loadingLabel = loadingEl ? loadingEl.querySelector('span') : null;

 // Kalıcı kullanıcı tercihleri (klasik sürüş hissi varsayılan olarak korunur)
 function readStore(key, fallback) {
  try {
   const v = localStorage.getItem(key);
   return v === null ? fallback : v;
  } catch (_) {
   return fallback;
  }
 }
 function writeStore(key, val) {
  try {
   localStorage.setItem(key, String(val));
  } catch (_) {}
 }

 const PAINT_PRESETS = [
  { name: 'Viraj Turuncusu', color: 0xff6106, emissive: 0x721500, highColor: 0xf94608, highEmissive: 0x3c0a00, hex: '#ff6106' },
  { name: 'Boğaz Kırmızısı', color: 0xc91c22, emissive: 0x4e0609, highColor: 0xd41a22, highEmissive: 0x2c0305, hex: '#c91c22' },
  { name: 'Gece Mavisi', color: 0x1552b0, emissive: 0x061b48, highColor: 0x13499e, highEmissive: 0x041230, hex: '#1552b0' },
  { name: 'Zümrüt Yeşili', color: 0x0f7553, emissive: 0x04281c, highColor: 0x0d694a, highEmissive: 0x021a11, hex: '#0f7553' },
  { name: 'İnci Beyazı', color: 0xe2e8ee, emissive: 0x283038, highColor: 0xdce4ec, highEmissive: 0x161c22, hex: '#e2e8ee' },
  { name: 'Grafit Siyah', color: 0x232a34, emissive: 0x080a0d, highColor: 0x1d232c, highEmissive: 0x040608, hex: '#232a34' }
 ];

 const TIME_PRESETS = [
  {
   id: 'day',
   label: 'Gündüz',
   sunset: 0,
   night: 0,
   sunDir: new V(-0.63, 0.54, -0.56).normalize(),
   sunPos: new V(-2100, 1280, -1620),
   sunColor: 0xffe4bb,
   sunColorHigh: 0xffddb0,
   sunInt: 2.55,
   sunIntHigh: 3.3,
   ambSky: 0xd4e5ff,
   ambGround: 0xa8a39a,
   ambInt: 1.44,
   ambIntHigh: 1.22,
   fogColor: 0x8196a5,
   fogColorHigh: 0x93aebe,
   fogDensity: 0.00172,
   fogDensityHigh: 0.00096
  },
  {
   id: 'sunset',
   label: 'Altın Saat',
   sunset: 1,
   night: 0,
   sunDir: new V(-0.88, 0.21, -0.43).normalize(),
   sunPos: new V(-2450, 520, -1180),
   sunColor: 0xff9a52,
   sunColorHigh: 0xff8f44,
   sunInt: 2.25,
   sunIntHigh: 2.75,
   ambSky: 0xffc694,
   ambGround: 0x625059,
   ambInt: 1.12,
   ambIntHigh: 0.98,
   fogColor: 0xc2876d,
   fogColorHigh: 0xc88d73,
   fogDensity: 0.00145,
   fogDensityHigh: 0.00088
  },
  {
   id: 'night',
   label: 'Gece',
   sunset: 0,
   night: 1,
   sunDir: new V(-0.42, 0.62, -0.66).normalize(),
   sunPos: new V(-1650, 1450, -1720),
   sunColor: 0x7ba4e8,
   sunColorHigh: 0x82aef0,
   sunInt: 0.52,
   sunIntHigh: 0.65,
   ambSky: 0x2a4572,
   ambGround: 0x101824,
   ambInt: 0.58,
   ambIntHigh: 0.52,
   fogColor: 0x0d1a2c,
   fogColorHigh: 0x0f1f34,
   fogDensity: 0.00155,
   fogDensityHigh: 0.00105
  }
 ];

 const settings = {
  realistic: readStore('viraj.driveMode','classic') === 'realistic',
  high: readStore('viraj.high', '0') === '1',
  slideCollision: readStore('viraj.slide', '0') === '1',
  powerDrift: readStore('viraj.drift', '0') === '1',
  paintIndex: clamp(parseInt(readStore('viraj.paint', '0'), 10) || 0, 0, PAINT_PRESETS.length - 1),
  timeIndex: clamp(parseInt(readStore('viraj.time', '0'), 10) || 0, 0, TIME_PRESETS.length - 1)
 };

 const discoveredRoutes = new Set();
 try {
  const rawDisc = JSON.parse(readStore('viraj.discovered', '[]'));
  if (Array.isArray(rawDisc)) rawDisc.forEach(r => discoveredRoutes.add(r));
 } catch (_) {}

 let bestDriftScore = parseInt(readStore('viraj.bestDrift', '0'), 10) || 0;

 let seed = 278;
 function rand() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
 }

 const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
 const maxGpuTex = renderer.capabilities.maxTextureSize || 4096;
 const isCoarse = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;
 const isLowMemDevice =
  isCoarse || (navigator.deviceMemory && navigator.deviceMemory <= 4) || Math.min(innerWidth, innerHeight) < 600 || maxGpuTex < 4096;

 const scene = new T.Scene();
 const camera = new T.PerspectiveCamera(60, 1, 0.35, 1650);
 camera.layers.enable(1);

 let high = false;
 let graphics = null;
 let ready = false;
 let paused = false;
 let contextLost = false;

 function resize() {
  const cap = isLowMemDevice ? 1.25 : 1.6;
  const pr = high
   ? min(2, max(1.15, devicePixelRatio || 1), Math.sqrt(4000000 / Math.max(1, innerWidth * innerHeight)))
   : min(devicePixelRatio || 1, cap);
  renderer.setPixelRatio(pr);
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / Math.max(1, innerHeight);
  camera.updateProjectionMatrix();
  // Duraklatılmışken yeniden boyutlandırmada siyah tuval oluşmasını engelle
  if (ready && paused && !contextLost) {
   if (high && graphics) graphics.render();
   else renderer.render(scene, camera);
  }
 }
 window.addEventListener('resize', resize);
 resize();

 canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault();
  contextLost = true;
  if (ready && !paused) pause();
  const t = $('toast');
  if (t) {
   t.textContent = 'Grafik bağlamı kesildi, yeniden bağlanılıyor…';
   t.hidden = false;
  }
 });
 canvas.addEventListener('webglcontextrestored', () => {
  contextLost = false;
  location.reload();
 });

 scene.fog = new T.FogExp2(0x8196a5, 0.00172);

 const noiseGLSL = `
  float hash(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  float noise2(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
  float fbm(vec2 p){return .52*noise2(p)+.26*noise2(2.11*p)+.14*noise2(4.21*p)+.08*noise2(8.7*p);}`;

 // Sıralı, düşük pik bellekli ve tarayıcı-güvenli WebP doku yükleyici
 function base64ToBytes(b64) {
  if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(b64);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
 }
 function decodeWebp(blob) {
  return new Promise((resolve, reject) => {
   const url = URL.createObjectURL(blob);
   const img = new Image();
   img.decoding = 'async';
   img.onload = () => {
    URL.revokeObjectURL(url);
    resolve(img);
   };
   img.onerror = err => {
    URL.revokeObjectURL(url);
    reject(err || new Error('Doku çözülemedi'));
   };
   img.src = url;
  });
 }
 function fitTexture(img, maxDim) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (w <= maxDim && h <= maxDim) return img;
  const sc = Math.min(maxDim / w, maxDim / h);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * sc));
  c.height = Math.max(1, Math.round(h * sc));
  const cx = c.getContext('2d');
  cx.imageSmoothingEnabled = true;
  cx.imageSmoothingQuality = 'high';
  cx.drawImage(img, 0, 0, c.width, c.height);
  return c;
 }

 const images = {};
 const texNames = Object.keys(window.ROAD_TEXTURES);
 const anisoCap = Math.min(isLowMemDevice ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
 for (let idx = 0; idx < texNames.length; idx++) {
  const name = texNames[idx];
  const bytes = window.ROAD_TEXTURES[name];
  delete window.ROAD_TEXTURES[name];
  if (loadingLabel) loadingLabel.textContent = `İki Ada yükleniyor… (${idx + 1}/${texNames.length})`;
  const blob = new Blob([base64ToBytes(bytes)], { type: 'image/webp' });
  const img = await decodeWebp(blob);
  const limit = name === 'sky' ? Math.min(maxGpuTex, isLowMemDevice ? 2048 : 4096) : name === 'pines' || name === 'herbs' ? Math.min(maxGpuTex, isLowMemDevice ? 1024 : 2048) : Math.min(maxGpuTex, isLowMemDevice ? 512 : 1024);
  const t = new T.Texture(fitTexture(img, limit));
  t.flipY = true;
  t.needsUpdate = true;
  if (!name.endsWith('N')) t.colorSpace = T.SRGBColorSpace;
  t.wrapS = T.RepeatWrapping;
  t.wrapT = name === 'sky' ? T.ClampToEdgeWrapping : T.RepeatWrapping;
  t.anisotropy = anisoCap;
  images[name] = t;
  await new Promise(r => setTimeout(r, 0));
 }
 delete window.ROAD_TEXTURES;

 if (loadingLabel) loadingLabel.textContent = 'Köprüler, tünel ve adalar hazırlanıyor…';
 await new Promise(r => setTimeout(r, 0));

 // Atmosfer üniformaları (Gündüz • Altın Saat • Gece)
 const atmosphere = {
  uSunset: { value: 0 },
  uNight: { value: 0 },
  uSunDir: { value: TIME_PRESETS[0].sunDir.clone() },
  baseSunIntensity: TIME_PRESETS[0].sunInt,
  baseAmbientIntensity: TIME_PRESETS[0].ambInt
 };

 const alpineGLSL = `
  uniform sampler2D horizon;
  uniform float uSunset;
  uniform float uNight;
  uniform vec3 uSunDir;
  vec3 alpine(vec3 v){
   float longitude=.813+atan(v.x,-v.z)/6.283185;
   float elevation=asin(clamp(v.y,-1.,1.));
   float h=min(1.56,.083+max(elevation+cameraPosition.y*.00064,-.015)*1.08);
   vec2 st=vec2(longitude,1.-(2048.-1303.797*h)/2176.);
   vec3 day=texture2D(horizon,st).rgb;
   float haze=1.-smoothstep(-.03,.26,elevation);
   vec3 base=mix(day*vec3(1.07,1.04,1.02),vec3(.53,.69,.83),.17*haze*haze);
   // Altın saat sıcak ufuk geçişi
   vec3 sunsetCol=base*vec3(1.18,.78,.54)+vec3(.36,.13,.04)*haze*haze;
   float sunGlow=pow(max(0.,dot(v,normalize(uSunDir))),6.);
   sunsetCol+=vec3(.45,.19,.05)*sunGlow;
   base=mix(base,sunsetCol,uSunset);
   // Gece yıldızlı alacakaranlık gökyüzü
   vec3 nightBase=mix(vec3(.012,.024,.055),vec3(.04,.07,.13),haze*haze);
   nightBase+=day*vec3(.04,.06,.11);
   if(uNight>.05 && v.y>.04){
    vec2 starGrid=floor(vec2(longitude*260.,elevation*170.));
    float s=fract(sin(dot(starGrid,vec2(127.1,311.7)))*43758.5453);
    float star=step(.993,s)*smoothstep(.05,.38,v.y);
    nightBase+=vec3(.82,.88,1.)*star*1.45*uNight;
   }
   return mix(base,nightBase,uNight);
  }`;

 const sky = new T.Mesh(
  new T.SphereGeometry(1300, 48, 32),
  new T.ShaderMaterial({
   side: T.BackSide,
   depthWrite: false,
   uniforms: {
    horizon: { value: images.sky },
    uSunset: atmosphere.uSunset,
    uNight: atmosphere.uNight,
    uSunDir: atmosphere.uSunDir
   },
   vertexShader: 'varying vec3 d; void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader: `varying vec3 d;
    ${alpineGLSL}
    void main(){
     vec3 skyCol=alpine(normalize(d));
     gl_FragColor=vec4(skyCol,1.);
     #include <colorspace_fragment>
    }`
  })
 );
 sky.renderOrder = -5;
 scene.add(sky);

 const ambient = new T.HemisphereLight(0xd4e5ff, 0xa8a39a, 1.44);
 scene.add(ambient);
 const sun = new T.DirectionalLight(0xffe4bb, 2.55);
 // Hem Dağ Adası hem Mercan Adası'nı kapsayan tam gölge frustumu (Standart modda da gölgeli!)
 sun.target.position.set(-820, 20, 0);
 sun.position.set(-2100, 1280, -1620);
 scene.add(sun, sun.target);

 renderer.shadowMap.enabled = true;
 renderer.shadowMap.type = T.PCFSoftShadowMap;
 sun.castShadow = true;
 Object.assign(sun.shadow.camera, { left: -1500, right: 1500, top: 950, bottom: -950, near: 300, far: 4400 });
 sun.shadow.camera.updateProjectionMatrix();
 const shadowRes = isLowMemDevice ? 2048 : 4096;
 sun.shadow.mapSize.set(shadowRes, shadowRes);
 sun.shadow.bias = -0.00018;
 sun.shadow.normalBias = 0.09;
 sun.shadow.autoUpdate = false;
 sun.shadow.needsUpdate = true;

 // Statik sahne geometri biriktiricisi (paylaşımlı tmpColor ile sıfır GC yığılması)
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
 function bake(mat, tex = false) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  if (tex) g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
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
 function texture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
 }
 const cube = new T.BoxGeometry();
 function shape(g, p, w, h, l, col, rot = 0) {
  const a = g.attributes.position;
  const c = col && col.isColor ? col : tmpColor.set(col);
  const cs = cos(rot);
  const sn = sin(rot);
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

 // İki Ada + Boğaz + Tünel + Minato-yama (66,59 km² Japonya) birleşik yükseklik alanı
 const JP = window.VIRAJ_JAPAN;
 const japanRoads = JP ? JP.buildRoadNetwork() : null;
 if (JP && japanRoads) JP._tunnelFactor = japanRoads.bayLinkTunnelFactor;
 let japanStreamer = null;
 const uNightGlow = { value: 0 };

 const smooth = t => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
 };
 const crossings = [-228, 0, 216];
 const approach = x => 440 - abs(x + 920);
 const deck = (d, tunnel) => 6 + (tunnel ? -29 : 23) * smooth(d / 210);
 function mountains(x, z) {
  const u = x + 480;
  const border = smooth((max(abs(z), x) - 550) / 50);
  return (
   -10 * border +
   (1 - border) *
    (6 +
     0.068 * u +
     smooth((u + 30) / 220) * (9 * sin(z / 97) + 8 * cos((x + z) / 93) + 7 * sin((x - z) / 108)) +
     30 * Math.exp(-((x - 311) ** 2 + (z + 231) ** 2) / 47000) +
     4 * sin(z / 70 + x / 94) -
     0.37 * max(0, -u - 15))
  );
 }
 function baseIslandsTerrain(x, z) {
  const d = approach(x);
  if (d >= 0) return 6 - 18 * smooth((d - 32) / 32) - 15 * smooth((abs(z) - 495) / 50);
  if (x < -920) {
   const coast = smooth(max(abs(z) - 475, -x - 2130) / 65);
   const hills = 16 + 9 * sin(z / 83) + 6 * cos(x / 70) + 44 * Math.exp(-((x + 1880) ** 2 + (z + 206) ** 2) / 37000);
   return (6 + hills * smooth((-d - 14) / 290)) * (1 - coast) - 12 * coast;
  }
  return 6 + (mountains(x, z) - 6) * smooth((-d - 46) / 90) - 15 * smooth((abs(z) - 495) / 50) * (1 - smooth((-d - 46) / 90));
 }
 function terrain(x, z) {
  if (JP && z < -620) return JP.terrain.japanTerrain(x, z);
  return baseIslandsTerrain(x, z);
 }
 function height(x, z) {
  if (japanRoads) {
   const bay = japanRoads.queryBayLink(x, z, baseIslandsTerrain);
   if (bay) return bay.y;
   if (z < -620) return japanRoads.japanHeightAt(x, z, baseIslandsTerrain);
  }
  const d = approach(x);
  if (d > 0 && crossings.some(c => abs(z - c) < 14)) return deck(d, abs(z) < 14);
  return baseIslandsTerrain(x, z);
 }
 const ground = (x, z) => {
  let y=baseIslandsTerrain(x,z);
  if(japanRoads && z < -323 && abs(x-480)<=12) {
   y=min(y,japanRoads.bayLinkHeight(japanRoads.BAY_LINKS[2],z,baseIslandsTerrain)-.42);
  }
  return new V(x,y-.11,z);
 };

 const routes = [];
 const segments = [];
 const grid = new Map();
 const objects = new Map();
 const key = (i, j) => (i + 16384) * 32768 + (j + 16384);
 const cell = x => Math.floor(x / 32);
 function put(index, k, item) {
  let b = index.get(k);
  if (!b) {
   b = [];
   index.set(k, b);
  }
  b.push(item);
 }
 function road(name, nodes, loop = false) {
  const spline = new T.CatmullRomCurve3(nodes.map(([x, z]) => new V(x, 0, z)), loop);
  spline.arcLengthDivisions = 4500;
  const length = spline.getLength();
  const n = Math.ceil(length / 2.8);
  const pts = spline.getSpacedPoints(n);
  const route = { name, length, pts, loop, id: routes.length };
  routes.push(route);
  const directions = pts.map((p, i) =>
   pts[i === n ? (loop ? 1 : n) : i + 1]
    .clone()
    .sub(pts[i === 0 ? (loop ? n - 1 : 0) : i - 1])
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
   for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) put(grid, key(cell(a.x) + j, cell(a.z) + k), seg);
  }
 }

 const A = [-435, -135], B = [-36, -421], C = [462, 15], D = [-80, 414], E = [-448, 215], F = [14, 8];
 road('Göl Yolu', [[-470, 0], [-464, -70], A, [-440, -227], [-330, -351], [-213, -343], B, [92, -478], [202, -397], [341, -419], [483, -323], [400, -217], [475, -117], C, [371, 145], [447, 255], [366, 420], [207, 465], [65, 364], D, [-184, 476], [-338, 420], [-415, 344], E, [-481, 106]], true);
 road('Çamlık Yolu', [A, [-340, -116], [-293, -193], [-195, -203], [-121, -87], [-53, -84], F, [121, 34], [207, -56], [283, -31], [350, 44], C]);
 road('Zirve Geçidi', [B, [-8, -306], [97, -256], [56, -152], [-6, -104], F, [12, 121], [-69, 208], [2, 301], D]);
 road('Vadi Yolu', [E, [-320, 231], [-269, 145], [-162, 135], [-99, 53], F]);
 road('Seyir Yolu', [[97, -256], [154, -310], [261, -311], [316, -217], [253, -138], [207, -56]]);
 const ports = [[-1370, -228], [-1370, 0], [-1370, 216]];
 road('Mercan Sahili', [...ports, [-1430, 356], [-1630, 429], [-1830, 383], [-2020, 427], [-2084, 250], [-2050, 0], [-2100, -200], [-1980, -391], [-1750, -427], [-1530, -381], [-1420, -332]], true);
 road('Fener Bulvarı', [ports[1], [-1520, 0], [-1660, 72], [-1850, 0], [-2050, 0]]);
 road('Kartal Sırtı', [[-1750, -427], [-1820, -292], [-1710, -179], [-1850, 0], [-1760, 174], [-1830, 383]]);
 road('Liman Caddesi', [ports[0], [-1500, -179], [-1520, 0], [-1530, 172], ports[2]]);

 function nearest(x, z, global = false) {
  let best = Infinity, seg = null, px = 0, pz = 0;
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
  if (japanRoads) {
   for (let i = 0; i < japanRoads.BAY_LINKS.length; i++) {
    const lk = japanRoads.BAY_LINKS[i];
    const cz = clamp(z, lk.zNorth, lk.zSouth);
    const dSq = (lk.x - x) * (lk.x - x) + (cz - z) * (cz - z);
    if (dSq < best) {
     best = dSq;
     px = lk.x;
     pz = cz;
     seg = { d: new V(0, 0, -1), route: { name: lk.name, highway: true, tunnel: lk.tunnel, bayLink: true, halfW: 10.4 } };
    }
   }
   if (z < -950 || global) {
    const jr = global ? japanRoads.nearestJapanRoadGlobal(x, z) : japanRoads.nearestJapanRoad(x, z);
    if (jr.seg && jr.d * jr.d < best) {
     best = jr.d * jr.d;
     px = jr.x;
     pz = jr.z;
     seg = { d: new V(jr.seg.dx, 0, jr.seg.dz), route: { name: jr.seg.route.name, highway: jr.seg.route.type === 'expressway', japan: true, halfW: jr.seg.route.halfW } };
    }
   }
  }
  return { seg, x: px, z: pz, d: Math.sqrt(best) };
 }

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
 function registerObject(p, r, kind = 'solid') {
  const item = { p, r, kind };
  for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) put(objects, key(cell(p.x) + j, cell(p.z) + k), item);
 }
 function obstacle(p, r, kind = 'solid', minGap = 0.6) {
  if (approach(p.x) > -64 && crossings.some(c => abs(p.z - c) < 18 + r)) return false;
  if (nearest(p.x, p.z).d < r + 8 || p.y < -4) return false;
  if (hasObjectOverlap(p.x, p.z, r, minGap)) return false;
  registerObject(p, r, kind);
  return true;
 }

 // Köprü orta refüj çarpışması: hem 3 Boğaz geçişi hem 3 Kuzey Körfez bağlantısı
 function crossingCollision(x, z, bodyLength=0) {
  if (japanRoads) {
   for (let i = 0; i < japanRoads.BAY_LINKS.length; i++) {
    const lk = japanRoads.BAY_LINKS[i];
    if (z <= lk.zSouth - 18 && z >= lk.zNorth + 18 && abs(x - lk.x) < 12.5) {
     const dx = x - lk.x;
     if (abs(dx) > 9.3) return { hit: true, nx: dx > 0 ? -1 : 1, nz: 0, pen: abs(dx) - 9.3 };
     if (abs(dx) < 1.35) return { hit: true, nx: dx >= 0 ? 1 : -1, nz: 0, pen: 1.35 - abs(dx) };
     return { hit: false };
    }
   }
  }
  if (japanRoads && z < -1000) {
   const n = japanRoads.nearestJapanRoad(x,z,12);
   if (n.seg && n.seg.junction>n.seg.route.halfW+7 &&
       (JP.terrain.landMask(x,z)<.96 || (n.seg.route.type==='touge' && n.seg.level>100))) {
    const lateral = abs(n.seg.dx*cos(yaw)-n.seg.dz*sin(yaw));
    const pen=n.d-n.seg.route.halfW+.85+bodyLength*lateral;
    if(pen>0 && pen<3.5) return {hit:true,nx:(n.x-x)/n.d,nz:(n.z-z)/n.d,pen};
   }
  }
  const d = approach(x);
  if (d > 0 && crossings.some(c => abs(z - c) < 12)) {
   if (d < 8) return { hit: false };
   for (let i = 0; i < crossings.length; i++) {
    const dz = z - crossings[i];
    if (abs(dz) < 12) {
     if (abs(dz) > 9.2) return { hit: true, nx: 0, nz: dz > 0 ? -1 : 1, pen: abs(dz) - 9.2 };
     if (abs(dz) < 1.55) return { hit: true, nx: 0, nz: dz >= 0 ? 1 : -1, pen: 1.55 - abs(dz) };
     return { hit: false };
    }
   }
  }
  if (d >= 8 && crossings.some(c => abs(z - c) < 14)) return { hit: true, hard: true };
  return null;
 }

 function isWorldOutOfBounds(x, z) {
  if (japanRoads && japanRoads.queryBayLink(x, z, baseIslandsTerrain)) return false;
  if (z < -620 && JP) {
   if (x < JP.terrain.BOUNDS.minX || x > JP.terrain.BOUNDS.maxX || z < JP.terrain.BOUNDS.minZ) return true;
   if (JP.terrain.japanTerrain(x, z) < -4.6) {
    const nr = japanRoads ? japanRoads.nearestJapanRoad(x, z) : null;
    if (!nr || !nr.seg || nr.d > nr.seg.route.halfW + 1.4) return true;
   }
   return false;
  }
  return x < -2180 || x > 555 || z > 550 || z < -550 || baseIslandsTerrain(x, z) < -4.6;
 }

 function queryAllObstacles(x, z) {
  if (z < -900 && japanStreamer) return japanStreamer.queryObstaclesNear(x, z);
  return objects.get(key(cell(x), cell(z))) || [];
 }

 function blockedClassic(x, z) {
  const cc = crossingCollision(x, z, 1.32);
  if (cc) return { hit: cc.hit, border: false };
  if (isWorldOutOfBounds(x, z)) return { hit: true, border: true };
  const list = queryAllObstacles(x, z);
  for (let i = 0; i < list.length; i++) {
   const o = list[i];
   if ((x - o.p.x) ** 2 + (z - o.p.z) ** 2 < (o.r + 1.35) ** 2) return { hit: true, border: false };
  }
  return { hit: false, border: false };
 }

 function edge(s, end, w, offset = 0) {
  const p = end ? s.b : s.a;
  const d = end ? s.db : s.da;
  const x = p.x - d.z * w;
  const z = p.z + d.x * w;
  return new V(x, height(x, z) + offset, z);
 }

 // Asfalt materyali + gölgelendirici temas gölgesi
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
   shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nroadPos=position.xz;');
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

 // Köşe bazlı gerçek kesişim maskeleme ve Z-fighting'siz kavşak geçişleri
 const crossingLandings = [...ports, [-440, -227], [-470, 0], [-448, 215]];
 function tarmacVertex(s, end, w) {
  const p = end ? s.b : s.a;
  const d = end ? s.db : s.da;
  const x = p.x - d.z * w;
  const z = p.z + d.x * w;
  const dAny = otherRouteDist(x, z, s.route.id, false);
  const dDom = otherRouteDist(x, z, s.route.id, true);
  let dCross = Infinity;
  for (let i = 0; i < crossingLandings.length; i++) {
   const dist = Math.hypot(x - crossingLandings[i][0], z - crossingLandings[i][1]);
   if (dist < dCross) dCross = dist;
  }
  const tuck = 0.036 * smooth((5.55 - dDom) / 1.45);
  const y = height(x, z) + 0.006 - tuck;
  const fade = min(smooth((dAny - 5.65) / 2.6), smooth((dCross - 9.5) / 3.5));
  return { v: new V(x, y, z), fade };
 }
 function pushFadeVert(pt) {
  xyz.push(pt.v.x, pt.v.y, pt.v.z);
  rgb.push(pt.fade, pt.fade, pt.fade);
 }
 for (const s of segments) {
  const a = s.start, b = a + s.len;
  for (let w = -2; w < 2; w++) {
   const l = w * 2.9, r = (w + 1) * 2.9;
   const p00 = tarmacVertex(s, false, l);
   const p10 = tarmacVertex(s, false, r);
   const p11 = tarmacVertex(s, true, r);
   const p01 = tarmacVertex(s, true, l);
   pushFadeVert(p00); pushFadeVert(p10); pushFadeVert(p11);
   pushFadeVert(p00); pushFadeVert(p11); pushFadeVert(p01);
   uv.push(l, a, r, a, r, b, l, a, r, b, l, b);
  }
 }
 bake(tarmac, true);

 function planar(mat, size, shadow = false) {
  for (let i = 0; i < xyz.length; i += 3) uv.push(xyz[i] / size, xyz[i + 2] / size);
  const mesh = bake(mat, true);
  mesh.castShadow = shadow;
  return mesh;
 }

 // Kırpılmış banket çakılı (kavşak asfaltının üstüne taşmaz)
 for (const s of segments) {
  for (const side of [-1, 1]) {
   const ow = side * (6.8 + 0.09 * rand());
   const p0 = edge(s, false, side * 5.78, -0.042);
   const p1 = edge(s, false, ow, -0.042);
   const p2 = edge(s, true, ow, -0.042);
   const p3 = edge(s, true, side * 5.78, -0.042);
   const mx = (p0.x + p1.x + p2.x + p3.x) * 0.25;
   const mz = (p0.z + p1.z + p2.z + p3.z) * 0.25;
   if (otherRouteDist(mx, mz, s.route.id, false) < 6.1) continue;
   if (approach(mx) > -20 && crossings.some(c => abs(mz - c) < 12.5)) continue;
   quad(p0, p1, p2, p3, 0xffffff);
  }
 }
 planar(new T.MeshLambertMaterial({ map: images.gravel, side: T.DoubleSide, color: 0xe8e9ec }), 2.8);

 // Arazi (Dağ Adası + Mercan Adası)
 const earth = new T.MeshLambertMaterial({ vertexColors: true, map: images.grass, side: T.DoubleSide });
 for (let x = -2280; x < 600; x += 120) {
  if (x < -1200 || x >= -600) {
   for (let z = -600; z < 600; z += 120) {
    for (let i = x; i < x + 120; i += 4) {
     for (let j = z; j < z + 120; j += 4) {
      if (approach(i + 2) > 0 && abs(j + 2) < 12) continue;
      tmpColor.setHex(x < -920 ? 0xeadbaa : 0xc5e7ae).multiplyScalar(0.92 + 0.12 * sin(i * 0.04) * cos(j * 0.078) + 0.05 * rand());
      quad(ground(i, j), ground(i, j + 4), ground(i + 4, j + 4), ground(i + 4, j), tmpColor);
     }
    }
    planar(earth, 4.6, true);
   }
  }
 }

 // Yol babaları
 function clearEdge(p) {
  return !(approach(p.x) > -55 && crossings.some(c => abs(p.z - c) < 13)) && nearest(p.x, p.z).d > 6.15;
 }
 for (let i = 0; i < segments.length; i += 6) {
  const s = segments[i], a = atan2(-s.d.x, -s.d.z);
  for (const side of [-1, 1]) {
   const p = edge(s, false, side * 6.5);
   if (!clearEdge(p)) continue;
   box(new V(p.x, p.y + 0.4, p.z), 0.12, 1.14, 0.13, 0xeeeeeb, a);
   box(new V(p.x, p.y + 0.8, p.z), 0.13, 0.25, 0.14, 0x182028, a);
   box(new V(p.x, p.y + 0.8, p.z), 0.08, 0.13, 0.15, 0xffaa43, a);
  }
 }
 // Doğu/kuzey/güney açık yamaç sınır işaret direkleri
 for (let z = -540; z <= 540; z += 26) {
  const h = terrain(555, z);
  if (h > -4.2) {
   box(new V(556, h + 0.5, z), 0.22, 1.25, 0.22, 0xc9b89c, 0);
   box(new V(556, h + 0.96, z), 0.24, 0.18, 0.24, 0xd8572a, 0);
  }
 }
 bake().castShadow = true;

 // Kayalar (gömülü görünmez kaya ve çakışma yok)
 const baseRock = new T.IcosahedronGeometry(1, 1);
 const rockAttr = baseRock.attributes.position;
 for (let i = 0; i < segments.length; i += 4) {
  const r = 1 + rand() * 3.2, rot = rand() * tau;
  const p = edge(segments[i], false, (rand() > 0.43 ? 1 : -1) * (14 + rand() * 25), -0.9);
  const h = r * (0.75 + rand() * 0.67);
  const gY = terrain(p.x, p.z) - 0.11;
  if (p.y + h * 0.95 < gY + 0.55) p.y = gY + 0.55 - h * 0.95;
  if (!obstacle(p, r * 1.15, 'rock', 0.8)) continue;
  tmpColor.setHex(0xe1ecfc).multiplyScalar(0.73 + rand() * 0.42);
  const point = k => {
   const v = new V().fromBufferAttribute(rockAttr, k);
   v.multiplyScalar(1 + 0.126 * sin(v.x * 7 + rot) * cos(v.z * 5 + v.y * 8) + 0.057 * sin(v.y * 18 + rot + v.z * 8));
   return v.multiply(new V(r, h, r * 1.12)).add(p);
  };
  for (let j = 0; j < rockAttr.count; j += 3) {
   const a = point(j), b = point(j + 1), c = point(j + 2);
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

 // Mercan sahil mahallesi binaları (ağaçlardan ÖNCE yerleştirilir ki ağaçlar binaların içine girmesin!)
 const buildings = [];
 const winBoxCoords = [];
 for (let x = -1620; x <= -1410; x += 30) {
  for (let z = -310; z < 310; z += 32) {
   const p = ground(x, z), h = 7 + Math.floor(rand() * 4) * 3;
   if (!obstacle(p, 11, 'building', 1.2)) continue;
   buildings.push({ p, h });
   box(new V(p.x, p.y + h / 2 - 1, p.z), 15, h + 2, 14, rand() > 0.5 ? 0xf5debc : 0xd1dedf);
   box(new V(p.x, p.y + h + 0.4, p.z), 16, 1.2, 15, 0xaf5137);
   for (let i = 3; i < h; i += 3) {
    for (const side of [-1, 1]) {
     winBoxCoords.push([p.x, p.y + i, p.z + side * 7, 12, 1.4, 0.15]);
     winBoxCoords.push([p.x + side * 7.5, p.y + i, p.z, 0.15, 1.4, 11]);
    }
   }
  }
 }
 const beacon = ground(-2140, 0);
 obstacle(beacon, 6, 'lighthouse', 1.0);
 const steel = 0x36495c;
 for (let i = 0; i < 7; i++) box(new V(beacon.x, beacon.y + i * 5 + 1, beacon.z), 8 - i * 0.5, 5, 8 - i * 0.5, i % 2 ? 0xc63732 : 0xfaf1de);
 box(new V(beacon.x, beacon.y + 34, beacon.z), 8, 1, 8, steel);
 box(new V(beacon.x, beacon.y + 36, beacon.z), 4, 3, 4, 0xffc345);
 bake().castShadow = true;

 // Gece altın gibi yanan şehir pencereleri (ayrı hafif materyal!)
 const cityWindowMat = new T.MeshStandardMaterial({
  color: 0x355369,
  emissive: 0xffc966,
  emissiveIntensity: 0,
  roughness: 0.35
 });
 for (const [wx, wy, wz, ww, wh, wl] of winBoxCoords) box(new V(wx, wy, wz), ww, wh, wl, 0xffffff);
 if (xyz.length) bake(cityWindowMat);

 // Ormanlar ve otlar — 3 paylaşımlı materyal!
 const woods = [];
 for (let x = -2130; x < 570; x += 90) {
  if (x < -1380 || x >= -510) {
   for (let z = -550; z < 550; z += 90) {
    for (let i = 0; i < 55; i++) {
     const p = ground(x + 90 * rand(), z + 90 * rand());
     if (sin(p.x / 52) * cos(p.z / 68) < -0.28 || !obstacle(p, 0.36, 'tree', 0.9)) continue;
     woods.push([p, 6 + rand() * 16]);
    }
   }
  }
 }
 for (let i = 0; i < segments.length; i += 2) {
  const p = edge(segments[i], false, (rand() > 0.5 ? 1 : -1) * (10 + rand() * 15), -0.18);
  if (obstacle(p, 0.34, 'tree', 0.85)) woods.push([p, 6 + rand() * 12]);
 }

 function foliage(p, h, w, rotation, id, tint) {
  const x = w * 0.5 * cos(rotation), z = w * 0.5 * sin(rotation);
  const a = new V(p.x - x, p.y, p.z - z), b = new V(p.x + x, p.y, p.z + z);
  quad(a, b, new V(b.x, p.y + h, b.z), new V(a.x, p.y + h, a.z), tint);
  const l = id * 0.25 + 0.002, r = l + 0.246;
  uv.push(l, 0, r, 0, r, 1, l, 0, r, 1, l, 1);
 }

 function makeFoliageMat(map, cutoff) {
  const mat = new T.MeshLambertMaterial({ map, side: T.DoubleSide, alphaTest: cutoff, vertexColors: true });
  mat.onBeforeCompile = shader => {
   shader.vertexShader = shader.vertexShader.replace(
    '#include <defaultnormal_vertex>',
    '#include <defaultnormal_vertex>\ntransformedNormal=normalMatrix*vec3(0.,1.,0.);'
   );
   shader.fragmentShader = shader.fragmentShader.replace(
    '#include <normal_fragment_maps>',
    '#include <normal_fragment_maps>\nnormal*=faceDirection;'
   );
  };
  return mat;
 }
 const pineMat = makeFoliageMat(images.pines, 0.34);
 const pineDepthMat = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: images.pines, alphaTest: 0.48, side: T.DoubleSide });
 const herbMat = makeFoliageMat(images.herbs, 0.4);

 function flushPlantBatch(mat, depthMat, shadow) {
  if (!xyz.length) return;
  const mesh = bake(mat, true);
  if (!shadow) mesh.layers.set(1);
  mesh.castShadow = shadow;
  if (depthMat) mesh.customDepthMaterial = depthMat;
 }
 for (const [i, [p, h]] of woods.entries()) {
  const a = rand() * PI, id = Math.floor(rand() * 4), w = h * (0.37 + rand() * 0.18);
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
   const h = 0.21 + rand() * 0.46, a = rand() * PI, id = Math.floor(rand() * 4);
   p.y -= h * 0.12;
   tmpColor.setHex(0xdfe6bd).multiplyScalar(0.72 + rand() * 0.38);
   foliage(p, h, h * 2.45, a, id, tmpColor);
   foliage(p, h, h * 2.45, a + PI / 2, id, tmpColor);
  }
  if (i % 48 === 47 || i === segments.length - 1) flushPlantBatch(herbMat, null, false);
 }

 // Göl / Boğaz / Japonya Körfezi suyu — kamera XZ'sini takip eden sonsuz deniz + tünel portalları
 const waves = { value: 0 };
 const lake = new T.Mesh(
  new T.PlaneGeometry(14000, 14000),
  new T.ShaderMaterial({
   uniforms: {
    horizon: { value: images.sky },
    clock: waves,
    fogColor: { value: scene.fog.color },
    fogDensity: { value: scene.fog.density },
    uSunset: atmosphere.uSunset,
    uNight: atmosphere.uNight,
    uSunDir: atmosphere.uSunDir
   },
   vertexShader: 'varying vec3 p;void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}',
   fragmentShader: `varying vec3 p;uniform float clock;uniform vec3 fogColor;uniform float fogDensity;
    ${noiseGLSL}
    ${alpineGLSL}
    void main(){
    if(abs(p.z)<12. && abs(p.x+920.)<388. && abs(p.x+920.)>290.)discard;
    if(abs(p.x-480.)<12. && p.z<-460. && p.z>-1600.)discard;
    vec3 ray=normalize(p-cameraPosition);
    float d=distance(cameraPosition,p);
    float waveAtten=smoothstep(950.,55.,d);
    float rawWave=fbm(p.xz*vec2(.66,2.8)+vec2(clock*.21,clock*.77));
    float wave=mix(.5,rawWave,waveAtten);
    vec3 reflected=normalize(vec3(ray.x+.026*(wave-.5),-ray.y+.14*(wave-.5),ray.z));
    vec3 baseWater=mix(vec3(.002,.174,.22),vec3(.003,.02,.045),uNight);
    vec3 water=mix(baseWater,alpine(reflected)*vec3(.78,1.,1.04),.59*pow(1.+ray.y,3.));
    float sun=pow(max(dot(normalize(ray.xz),normalize(uSunDir.xz)),0.),16.);
    vec3 glintCol=mix(vec3(1.,.94,.79),vec3(1.,.55,.22),uSunset)*(1.-uNight*.72);
    water+=glintCol*sun*(.04+.9*waveAtten*smoothstep(.69,.8,rawWave));
    water*=.82+.36*wave;
    float fogFactor=1.-exp(-fogDensity*fogDensity*d*d);
    water=mix(water,fogColor,clamp(fogFactor,0.,1.));
    gl_FragColor=vec4(water,1.);
    #include <colorspace_fragment>
    }`
  })
 );
 lake.rotation.x = -PI / 2;
 lake.position.set(-850, -5, 0);
 scene.add(lake);

 // 3 Boğaz Geçişi: 15 Temmuz Şehitler Köprüsü, Avrasya Tüneli, Fatih Sultan Mehmet Köprüsü
 const standardOnly = [], pavements = [], structures = [];
 const links = ['15 Temmuz Şehitler Köprüsü', 'Avrasya Tüneli', 'Fatih Sultan Mehmet Köprüsü'];
 const landings = [-440, -470, -448];
 const concrete = 0x9ba7b0;
 for (const [index, z] of crossings.entries()) {
  const tunnel = z === 0, start = landings[index], end = -1370;
  road(links[index], [[start, z], [end, z]]);
  Object.assign(routes.at(-1), { highway: true, tunnel });
  const accent = index === 0 ? 0xb63735 : 0x237aa2;
  const y = x => deck(approach(x), tunnel);
  for (const dir of [-1, 1]) {
   const x = dir < 0 ? -518 : -1322;
   const sign = texture(1024, 192, c => {
    c.fillStyle = '#063b38'; c.fillRect(0, 0, 1024, 192);
    c.lineWidth = 6; c.strokeStyle = '#f4f7f4'; c.strokeRect(8, 8, 1008, 176);
    c.textAlign = 'center'; c.fillStyle = '#ffe087'; c.font = 'bold 48px Arial';
    c.fillText(links[index].toLocaleUpperCase('tr'), 512, 70);
    c.fillStyle = 'white'; c.font = 'bold 74px Arial';
    c.fillText(dir < 0 ? '↑   MERCAN ADASI   ↑' : '↑   DAĞ ADASI   ↑', 512, 152);
   });
   const panel = new T.Mesh(new T.PlaneGeometry(10, 1.875), new T.MeshBasicMaterial({ map: sign }));
   panel.position.set(x, y(x) + 6.6, z + dir * 5.4);
   panel.rotation.y = (-dir * PI) / 2;
   scene.add(panel);
   box(new V(x + dir * 0.25, y(x) + 6.6, z + dir * 5.4), 0.4, 2, 10.4, steel);
   box(new V(x, y(x) + 3.8, z + dir * 10.6), 0.4, 7.6, 0.4, steel);
  }
  bake();
  const point = (x, w, h) => new V(x, y(x) + h, z + w);
  function strip(x, b, w, h, v, k, color) {
   quad(point(x, w, h), point(x, v, k), point(b, v, k), point(b, w, h), color);
  }
  function beam(a, b, r, color) {
   const along = b.clone().sub(a).normalize();
   const normal = new V(-along.y, along.x, 0).multiplyScalar(r);
   const side = new V(0, 0, r);
   const ring = [normal, side, normal.clone().negate(), side.clone().negate()];
   for (let i = 0; i < 4; i++) {
    const u = ring[i], v = ring[(i + 1) % 4];
    quad(a.clone().add(u), a.clone().add(v), b.clone().add(v), b.clone().add(u), color);
   }
  }
  for (let x = start; x > end; x -= 4) {
   const b = max(end, x - 4);
   const shade = t => (tunnel && approach(t) > 52 ? 0.81 + 0.15 * cos((t * PI) / 6) : 1);
   const aColor = new T.Color().setScalar(shade(x)), bColor = new T.Color().setScalar(shade(b));
   const l = point(x, -10.8, 0.065), r = point(x, 10.8, 0.065);
   const u = point(b, 10.8, 0.065), v = point(b, -10.8, 0.065);
   vert(l, aColor); vert(r, aColor); vert(u, bColor);
   vert(l, aColor); vert(u, bColor); vert(v, bColor);
  }
  pavements.push(planar(new T.MeshLambertMaterial({ map: images.asphalt, vertexColors: true, side: T.DoubleSide }), 1));
  for (let x = start; x > end; x -= 4) {
   const b = max(end, x - 4), d = approach(x - 2);
   if (d < 0) continue;
   strip(x, b, -10.8, -1.6, 10.8, -1.6, steel);
   for (const s of [-1, 1]) {
    const w = 10.6 * s;
    strip(x, b, w, -1.6, w, 1, concrete);
    if (!tunnel) strip(x, b, w, 1, 11.9 * s, 1, concrete);
    strip(x, b, 11.9 * s, 1, 11.9 * s, -1.6, steel);
    if (d >= 8) {
     strip(x, b, 0, 0.76, 0.43 * s, 0.76, concrete);
     strip(x, b, 0.43 * s, 0.76, 0.43 * s, 0, steel);
    }
    if (tunnel) {
     const next = t => 1 + 7.3 * smooth(approach(t) / 52);
     quad(point(x, w, 1), point(x, w, next(x)), point(b, w, next(b)), point(b, w, 1), 0x778794);
     strip(x, b, s * 10.55, 0.75, s * 10.55, 1.2, 0x117d86);
     if (d < 52) {
      quad(point(x, w, next(x)), point(b, w, next(b)), point(b, s * 12, next(b)), point(x, s * 12, next(x)), concrete);
      quad(point(x, s * 12, next(x)), point(b, s * 12, next(b)), point(b, s * 12, -1.6), point(x, s * 12, -1.6), steel);
     } else {
      strip(x, b, w, 5.4, s * 8, 8.2, 0x354353);
      strip(x, b, s * 8, 8.2, 0, 8.2, 0x1d2939);
      strip(x, b, 0, 8.5, s * 12, 8.5, concrete);
      strip(x, b, s * 12, 8.5, s * 12, -1.6, concrete);
     }
    }
   }
  }
  structures.push(bake());
  if (tunnel) {
   for (const x of [-532, -1308]) {
    for (const s of [-1, 1]) box(point(x, 11.4 * s, 4), 2, 9, 1.6, concrete);
    box(point(x, 0, 8.9), 2, 1.6, 24, steel);
   }
  } else {
   for (const s of [-1, 1]) {
    const w = s * 11.55;
    for (const x of [-480, -1360]) box(point(x, w, 1), 5, 3, 2.6, concrete);
    for (const x of [-664, -1176]) {
     box(point(x, w, 23), 6, 124, 3.2, concrete);
     box(point(x, w, -29), 11, 19, 9, steel);
     box(point(x, w, 81), 6.3, 6, 3.5, accent);
     if (s === 1) for (const h of [62, 79, -5]) box(point(x, 0, h), 5, 4, 23, concrete);
    }
    function cable(x) {
     const a = abs(x + 920);
     return new V(x, a <= 256 ? 37 + 73 * (a / 256) ** 2 : 110 - (102 * (a - 256)) / 184, z + w);
    }
    for (let x = -1360; x < -480; x += 8) {
     beam(cable(x), cable(x + 8), 0.57, accent);
     if (x % 16 === 0) beam(point(x, w, 1), cable(x), 0.15, steel);
    }
    for (let x = -1352; x < -480; x += 16) {
     box(point(x, w, 1.6), 0.16, 1.6, 0.16, steel);
     beam(point(x, w, 2.3), point(x + 16, w, 2.3), 0.13, steel);
    }
   }
  }
  if (tunnel) structures.push(bake());
  else standardOnly.push(bake());

  for (let x = -480; x > -1360; x -= 4) {
   const d = approach(x - 2);
   for (const s of [-1, 1]) {
    for (const w of [1, 5.4, 9.8]) {
     if (w === 5.4 && x % 12 !== 0) continue;
     strip(x, x - 4, s * w, 0.095, s * (w + 0.16), 0.095, w === 1 ? 0xffbd43 : 0xf8f5df);
    }
    if (tunnel && d >= 52) {
     if (x % 12 === 0) strip(x, x - 4, s * 6.3, 8.12, s * 6.75, 8.12, 0xfff3cb);
     strip(x, x - 4, s * 10.55, 1.36, s * 10.55, 1.48, 0x63e3ee);
     if (x % 48 === 0) box(point(x, s * 10.5, 3), 1.6, 1, 0.12, 0x18bb91);
    }
   }
  }
  bake(new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }));
  if (!tunnel) {
   for (let x = -480; x > -1360; x -= 32) {
    box(point(x, 0, 4), 0.14, 7, 0.14, steel);
    box(point(x, 0, 7.5), 0.24, 0.18, 4, 0xffe0aa);
   }
   standardOnly.push(bake());
  }
 }

 // Viraj tabelaları — yüzlerce ayrı mesh yerine 2 toplu mesh + fiziksel engel
 const signTex = texture(128, 128, c => {
  c.fillStyle = '#171c22'; c.fillRect(0, 0, 128, 128);
  c.fillStyle = '#ffbf21'; c.fillRect(5, 5, 118, 118);
  c.fillStyle = '#141922';
  c.beginPath(); c.moveTo(21, 12);
  for (const pt of [[65, 12], [108, 64], [65, 116], [21, 116], [65, 64]]) c.lineTo(...pt);
  c.fill();
 });
 const signMat = new T.MeshBasicMaterial({ map: signTex, side: T.DoubleSide });
 const signFaces = [];
 for (let i = 0; i < segments.length; i += 6) {
  const s = segments[i], d = s.da, other = segments[i + 6];
  if (s.route.highway || !other || s.route !== other.route) continue;
  const bend = d.x * other.d.z - d.z * other.d.x;
  if (abs(bend) < 0.29) continue;
  const side = bend > 0 ? -1 : 1, p = edge(s, false, side * 7);
  if (!clearEdge(p)) continue;
  const rotY = atan2(-d.x, -d.z);
  box(new V(p.x, p.y + 0.84, p.z), 0.09, 1.95, 0.09, 0x44484a, rotY);
  signFaces.push({ p, rotY, side });
  if (!hasObjectOverlap(p.x, p.z, 0.24, 0.1)) registerObject(p, 0.24, 'sign');
 }
 if (xyz.length) bake();
 for (const { p, rotY, side } of signFaces) {
  const hw = 0.62 * -side, hh = 0.62, cs = cos(rotY), sn = sin(rotY);
  const dx = hw * cs, dz = -hw * sn, cy = p.y + 1.73;
  quad(
   new V(p.x - dx, cy - hh, p.z - dz),
   new V(p.x + dx, cy - hh, p.z + dz),
   new V(p.x + dx, cy + hh, p.z + dz),
   new V(p.x - dx, cy + hh, p.z - dz),
   0xffffff
  );
  uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
 }
 if (xyz.length) bake(signMat, true).receiveShadow = false;

 // Geçici şablon geometrileri serbest bırak
 baseRock.dispose();

 // Araç + Dinamik Farlar + Yansıma Küpü + Yalpalama Olmayan Tekerlek Hiyerarşisi
 const car = new T.Group();
 scene.add(car);

 function part(g, c, x, y, z, parent = car, lit = true) {
  const m = c.isMaterial
   ? c
   : lit
     ? new T.MeshPhongMaterial({ color: c, specular: 0x444444, shininess: 35, flatShading: true })
     : new T.MeshBasicMaterial({ color: c });
  const o = new T.Mesh(g, m);
  o.position.set(x, y, z);
  parent.add(o);
  return o;
 }
 function block(w, h, l, ...args) {
  return part(new T.BoxGeometry(w, h, l), ...args);
 }

 const cubeRes = isLowMemDevice ? 128 : 256;
 const cubeDistSq = isLowMemDevice ? 16 : 5.5;
 const env = new T.WebGLCubeRenderTarget(cubeRes, { generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
 const probe = new T.CubeCamera(0.25, 1600, env);
 probe.position.set(-470, height(-470, 0) + 1.8, 0);
 probe.update(renderer, scene);
 let face = 0;
 let probeTick = 0;
 const lastProbe = probe.position.clone();

 function refreshReflection(p) {
  lastProbe.copy(p);
  probe.position.set(p.x, p.y + 1.65, p.z);
  car.visible = false;
  env.texture.generateMipmaps = true;
  probe.update(renderer, scene);
  car.visible = true;
  face = 0;
 }
 function reflectScene(p) {
  if (lastProbe.distanceToSquared(p) > 1600) {
   refreshReflection(p);
   return;
  }
  probeTick++;
  if (isLowMemDevice && probeTick % 2 !== 0) return;
  if (face === 0 && lastProbe.distanceToSquared(p) < cubeDistSq) return;
  if (face === 0) lastProbe.copy(p);
  probe.position.set(p.x, p.y + 1.65, p.z);
  probe.updateMatrixWorld();
  car.visible = false;
  const side = probe.children[face];
  env.texture.generateMipmaps = face === 5;
  renderer.setRenderTarget(env, face);
  renderer.render(scene, side);
  renderer.setRenderTarget(null);
  car.visible = true;
  face = (face + 1) % 6;
 }

 function finish(color, reflectivity, shine = 70) {
  const mat = new T.MeshPhongMaterial({
   color,
   envMap: env.texture,
   reflectivity,
   combine: T.MixOperation,
   specular: 0x989898,
   shininess: shine,
   side: T.DoubleSide
  });
  mat.onBeforeCompile = shader => {
   shader.vertexShader =
    'varying vec3 localPos;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nlocalPos=position;');
   shader.fragmentShader =
    'varying vec3 localPos;\n' +
    shader.fragmentShader.replace(
     '#include <envmap_fragment>',
     `
     float edge=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),4.);
     ${T.ShaderChunk.envmap_fragment.replaceAll('specularStrength * reflectivity', 'min(.9,reflectivity + edge*.44)')}
     if(reflectivity>.185 && reflectivity<.26 && localPos.z>.78){
      float stripe=abs(fract(localPos.y*26.)-.5);
      outgoingLight*=.68+.31*smoothstep(1.,1.4,localPos.y);
      outgoingLight+=vec3(.014,.009,.006)*(1.-smoothstep(.015,.12,stripe));
     }
    `
    );
  };
  return mat;
 }

 const enamel = finish(0xff6106, 0.082, 130);
 const windowTint = finish(0x03101d, 0.21, 96);
 const trim = finish(0x090d13, 0.045);
 const alloy = finish(0x87919e, 0.55);
 const rubber = new T.MeshLambertMaterial({ color: 0x111317 });
 const brake = new T.MeshBasicMaterial({ color: 0xff1834 });
 windowTint.specular.setHex(0x333b45);
 trim.specular.setHex(0x1b2227);

 function getPaintPreset() {
  return PAINT_PRESETS[settings.paintIndex];
 }
 function applyPaint(idx) {
  settings.paintIndex = ((idx % PAINT_PRESETS.length) + PAINT_PRESETS.length) % PAINT_PRESETS.length;
  const p = getPaintPreset();
  enamel.color.setHex(high ? p.highColor : p.color);
  enamel.emissive.setHex(high ? p.highEmissive : p.emissive);
  writeStore('viraj.paint', settings.paintIndex);
  const btn = $('opt-paint');
  if (btn) {
   btn.innerHTML = `<i class="swatch" style="background:${p.hex}"></i>${p.name}`;
  }
 }

 function sedanGeometry(name) {
  const [coords, indices] = sedanMeshes[name];
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(coords.map(mm => mm / 1000), 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
 }
 const finishes = { paint: enamel, glass: windowTint, trim, brake, light: new T.MeshBasicMaterial({ color: 0xfff4cc }) };
 for (const [name, material] of Object.entries(finishes)) part(sedanGeometry(name), material, 0, 0, 0);

 // Tekerlekler: ayrı steerGroup (direksiyon) + spinGroup (yuvarlanma) -> sıfır yalpalama!
 const tire = sedanGeometry('tire');
 const rim = sedanGeometry('rim');
 const wheels = [];
 for (const side of [-1, 1]) {
  for (const z of [-1.168, 1.168]) {
   const steerGroup = new T.Group();
   steerGroup.position.set(side * 0.706, 0.42, z);
   const spinGroup = new T.Group();
   spinGroup.scale.x = side;
   steerGroup.add(spinGroup);
   part(tire, rubber, 0, 0, 0, spinGroup);
   part(rim, alloy, 0, 0, 0, spinGroup);
   car.add(steerGroup);
   wheels.push({ steerGroup, spinGroup, front: z < 0 });
  }
 }
 block(1.79, 0.164, 0.044, trim, 0, 0.757, 2.219);
 for (const side of [-1, 1]) {
  block(0.622, 0.044, 0.018, brake, side * 0.57, 0.788, 2.245);
  block(0.464, 0.024, 0.018, brake, side * 0.649, 0.729, 2.245);
 }
 const wheelGroups = wheels.map(w => w.steerGroup);
 const oldBody = car.children.filter(o => !wheelGroups.includes(o));

 // Egzoz alevleri. Ortak geometri ve tek bir zaman üniforması.
 const jets=new T.Group();
 const jetGeo=new T.CylinderGeometry(.013,.068,1,12,1,true);
 jetGeo.translate(0,.5,0);
 jetGeo.rotateX(PI/2);
 const jetMat=new T.ShaderMaterial({
  transparent:true, depthWrite:false, blending:T.AdditiveBlending, side:T.DoubleSide,
  uniforms:{power:{value:0}},
  vertexShader:`varying float offsetZ;
   void main(){
    offsetZ=position.z;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
  fragmentShader:`uniform float power;
   varying float offsetZ;
   void main(){
    vec3 tint=mix(vec3(.46,.97,1.),vec3(.025,.22,1.),smoothstep(.0,.62,offsetZ));
    gl_FragColor=vec4(tint,power*.76*(1.-smoothstep(.03,1.,offsetZ)));
   }`
 });
 for(const side of [-1,1]) for(const x of [.576,.719]){
  const jet=new T.Mesh(jetGeo,jetMat);
  jet.position.set(side*x,.266,2.28);
  jets.add(jet);
 }
 jets.visible=false;
 car.add(jets);
 function updateJets(now) {
  jets.visible=nitro.level>.035 && view!==2;
  if(!jets.visible) return;
  jetMat.uniforms.power.value=nitro.level;
  jets.position.y=high?0:.105;
  for(let i=0;i<jets.children.length;i++) {
   const jet=jets.children[i];
   jet.scale.z=nitro.level*(.91+.17*sin(now*.049+i*4)+.1*cos(now*.093+i));
   jet.rotation.x=-.045+.018*sin(now*.044+i);
  }
 }

 // Gece ve Avrasya Tüneli için gerçek ön far ışığı + hacimsel ışık konileri
 const headLamp = new T.SpotLight(0xfff1d6, 0, 95, 0.58, 0.52, 1.35);
 headLamp.position.set(0, 0.92, -1.95);
 const headTarget = new T.Object3D();
 headTarget.position.set(0, -0.35, -32);
 car.add(headLamp, headTarget);
 headLamp.target = headTarget;

 const coneBeamMat = new T.MeshBasicMaterial({
  color: 0xfff0cc,
  transparent: true,
  opacity: 0,
  blending: T.AdditiveBlending,
  depthWrite: false,
  side: T.DoubleSide
 });
 const headBeamGeo = new T.ConeGeometry(2.6, 18, 14, 1, true);
 headBeamGeo.translate(0, -9, 0);
 headBeamGeo.rotateX(PI / 2);
 const headCones = [];
 for (const s of [-1, 1]) {
  const cMesh = new T.Mesh(headBeamGeo, coneBeamMat);
  cMesh.position.set(s * 0.68, 0.76, -2.05);
  cMesh.rotation.x = -0.04;
  cMesh.visible = false;
  car.add(cMesh);
  headCones.push(cMesh);
 }

 const plate = texture(512, 128, c => {
  c.fillStyle = '#10121a'; c.fillRect(0, 0, 512, 128);
  c.fillStyle = '#eff2f4'; c.fillRect(7, 7, 498, 114);
  c.fillStyle = '#094aaa'; c.fillRect(7, 7, 51, 114);
  c.fillStyle = 'white'; c.font = 'bold 24px Arial'; c.fillText('TR', 15, 105);
  c.fillStyle = '#10161e'; c.font = 'bold italic 88px Arial'; c.textAlign = 'center'; c.fillText('V İ R A J', 278, 97);
 });
 part(new T.PlaneGeometry(0.525, 0.137), new T.MeshBasicMaterial({ map: plate }), 0, 0.385, 2.307);

 const shadowTex = texture(128, 128, c => {
  const g = c.createRadialGradient(64, 64, 15, 64, 64, 64);
  g.addColorStop(0, '#000e'); g.addColorStop(0.55, '#000a'); g.addColorStop(1, '#0000');
  c.fillStyle = g; c.fillRect(0, 0, 128, 128);
 });
 const contactMat = new T.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.25, depthWrite: false });
 const contact = part(new T.PlaneGeometry(2.9, 5.5), contactMat, 0.14, 0.031, -0.06);
 contact.rotation.x = -PI / 2;

 // Minato-yama (66,59 km² Japonya) Akışlı Chunk Motoru & Efektler
 if (JP && japanRoads) {
  japanStreamer = JP.createChunkStreamer({
   scene,
   images,
   roads: japanRoads,
   vehiclePose,
   clockUniform: waves,
   nightUniform: uNightGlow,
   existingTerrainFn: baseIslandsTerrain,
   isLowMem: isLowMemDevice
  });
 }
 const effects = window.createVirajEffects({ T, scene, height, terrain, crossings, beaconPos: beacon });
 const audioEngine = window.createVirajAudio();

 // Oyuncuyu takip eden akıllı gölge kamerası (Minato-yama'da 220m keskin gölge, İki Ada'da tam kapsam)
 let lastShadowSnapX = 1e9, lastShadowSnapZ = 1e9, shadowInJapan = false;
 function updateShadowTracking(p) {
  const preset = TIME_PRESETS[settings.timeIndex];
  const inJP = p.z < -650;
  if (inJP) {
   const sx = Math.round(p.x / 20) * 20;
   const sz = Math.round(p.z / 20) * 20;
   if (!shadowInJapan || sx !== lastShadowSnapX || sz !== lastShadowSnapZ) {
    shadowInJapan = true;
    lastShadowSnapX = sx;
    lastShadowSnapZ = sz;
    const sh = sun.shadow.camera;
    sh.left = -220; sh.right = 220; sh.top = 220; sh.bottom = -220; sh.near = 120; sh.far = 2600;
    sh.updateProjectionMatrix();
    sun.target.position.set(sx, p.y, sz);
    sun.position.set(sx + preset.sunDir.x * 1100, p.y + preset.sunDir.y * 1100, sz + preset.sunDir.z * 1100);
    sun.target.updateMatrixWorld();
    sun.shadow.needsUpdate = true;
   }
  } else if (shadowInJapan) {
   shadowInJapan = false;
   const sh = sun.shadow.camera;
   sh.left = -1500; sh.right = 1500; sh.top = 950; sh.bottom = -950; sh.near = 300; sh.far = 4400;
   sh.updateProjectionMatrix();
   sun.target.position.set(-820, 20, 0);
   sun.position.copy(preset.sunPos);
   sun.target.updateMatrixWorld();
   sun.shadow.needsUpdate = true;
  }
 }

 // Atmosfer uygulama (Gündüz / Altın Saat / Gece)
 function applyTimeOfDay(idx, silent) {
  settings.timeIndex = ((idx % TIME_PRESETS.length) + TIME_PRESETS.length) % TIME_PRESETS.length;
  const preset = TIME_PRESETS[settings.timeIndex];
  writeStore('viraj.time', settings.timeIndex);

  atmosphere.uSunset.value = preset.sunset;
  atmosphere.uNight.value = preset.night;
  atmosphere.uSunDir.value.copy(preset.sunDir);
  atmosphere.baseSunIntensity = high ? preset.sunIntHigh : preset.sunInt;
  atmosphere.baseAmbientIntensity = high ? preset.ambIntHigh : preset.ambInt;

  sun.position.copy(preset.sunPos);
  sun.color.setHex(high ? preset.sunColorHigh : preset.sunColor);
  sun.intensity = atmosphere.baseSunIntensity;
  sun.shadow.needsUpdate = true;

  ambient.color.setHex(preset.ambSky);
  ambient.groundColor.setHex(preset.ambGround);
  ambient.intensity = atmosphere.baseAmbientIntensity;

  scene.fog.color.setHex(high ? preset.fogColorHigh : preset.fogColor);
  scene.fog.density = high ? preset.fogDensityHigh : preset.fogDensity;
  if (lake.material.uniforms.fogDensity) lake.material.uniforms.fogDensity.value = scene.fog.density;

  cityWindowMat.emissiveIntensity = preset.night ? 1.55 : preset.sunset ? 0.55 : 0;
  uNightGlow.value = preset.night ? 1.0 : preset.sunset ? 0.5 : 0;
  document.body.style.background = preset.night ? '#0d1a2c' : preset.sunset ? '#c2876d' : '#89c9ec';
  lastShadowSnapX = 1e9;

  const tBtn = $('opt-time');
  if (tBtn) tBtn.textContent = preset.label;
  const navTime = $('time');
  if (navTime) navTime.classList.toggle('on', preset.id !== 'day');

  if (ready) refreshReflection(car.position);
  if (!silent) toast('Atmosfer: ' + preset.label);
 }

 // Oyun durumu
 const keys = new Set();
 const dynamics = new window.VirajDriving.Dynamics();
 const nitro = new window.VirajDriving.Nitro();
 const motion = {speed:0, yaw:0, heading:0, steer:0};
 function transmission() {
  const info = window.computeVirajGearAndRpm(speed);
  if(settings.realistic) {
   if(speed>.11) info.gear=String(dynamics.gear+1);
   info.rpm=dynamics.rpm;
  }
  return info;
 }
 let view = 0, speed = 0, steer = 0, yaw = 0, heading = 0, started = false, dist = 0, wheelSpin = 0;
 let camDist = 6.85, toastTimer = null, wide = false, lastBorderToast = 0;
 // Takip durumu sürüşten bağımsız. Açıyı en kısa yay üzerinden takip et.
 const driftEl = $('drift-pill');
 const chase={angle:0,rate:0,pitch:0,slip:0,snap:true};
 function chaseAngle(dt,instant) {
  const slide=atan2(sin(yaw-heading),cos(yaw-heading));
  const fraction=smooth((abs(slide)-.045)/.45)*smooth(abs(speed)/13);
  chase.slip+=(fraction-chase.slip)*(instant?1:1-Math.exp(-dt*6));
  const target=heading+clamp(slide,-.8,.8)*(.64-.36*chase.slip);
  if(instant){chase.angle=target;chase.rate=0;return target;}
  // Kritik sönümlü yayın kapalı çözümü, değişken kare sürelerinde de kararlı.
  const omega=19-5*chase.slip;
  const delta=atan2(sin(chase.angle-target),cos(chase.angle-target));
  const v=chase.rate+omega*delta, decay=Math.exp(-omega*dt);
  chase.angle=target+(delta+v*dt)*decay;
  chase.rate=(chase.rate-omega*v*dt)*decay;
  return chase.angle;
 }
 let driftScore = 0, driftTime = 0, driftCombo = 1, driftIdle = 0;
 const tmpCamPos = new V(), tmpLookAt = new V(), tmpUp = new V(), UP_AXIS = new V(0, 1, 0);

 function slope(x, z, a) {
  const u = sin(a) * 2, v = cos(a) * 2;
  return Math.atan((height(x - u, z - v) - height(x + u, z + v)) / 4);
 }

 function syncVisuals(frameDt, near, stop, lock) {
  const p = car.position;
  p.y = height(p.x, p.z) - (near.seg && near.seg.route.highway ? 0 : 0.11) * smooth((near.d - 5.7) / 1.15);
  car.rotation.set(
   slope(p.x, p.z, yaw) + (settings.realistic ? clamp(dynamics.ax*.003,-.037,.03) : 0),
   yaw,
   slope(p.x, p.z, yaw - PI / 2) - (settings.realistic ? clamp(dynamics.ay*.004,-.055,.055) : steer * min(abs(speed) * 0.001, 0.032)),
   'YXZ'
  );
  brake.color.set(stop || lock ? 0xff9999 : 0xff1633);
  const offBlend = near.seg && near.seg.route.highway ? 0 : smooth((near.d - 5.4) / 1.4);
  contactMat.opacity = (high ? 0.15 : 0.22) + 0.62 * offBlend;

  wheelSpin = (wheelSpin - (speed * frameDt) / 0.42) % tau;
  for (let i = 0; i < wheels.length; i++) {
   wheels[i].spinGroup.rotation.x = wheelSpin;
   if (wheels[i].front) wheels[i].steerGroup.rotation.y = settings.realistic ? dynamics.wheel : steer * 0.32;
  }
 }

 function toast(t) {
  const el = $('toast');
  el.textContent = t;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
   el.hidden = true;
  }, 1900);
 }

 // İki daireli kapsül + normal boyunca yumuşak kayma (isteğe bağlı mod)
 function resolveSlideCollision(p, prevX, prevZ) {
  const fx = -sin(yaw) * 1.18, fz = -cos(yaw) * 1.18, carR = 0.96;
  let hit = false, hitBorder = false, pushX = 0, pushZ = 0, hitNx = 0, hitNz = 0;
  const centers = [[p.x + fx, p.z + fz], [p.x - fx, p.z - fz]];

  for (let c = 0; c < 2; c++) {
   const cx = centers[c][0], cz = centers[c][1];
   const cc = crossingCollision(cx, cz);
   if (cc) {
    if (cc.hard) {
     p.x = prevX; p.z = prevZ;
     return { hit: true, border: false, hardStop: true, impact: abs(speed) / 30 };
    }
    if (cc.hit) {
     pushX += (cc.nx || 0) * cc.pen;
     pushZ += (cc.nz || 0) * cc.pen;
     hitNx += cc.nx || 0;
     hitNz += cc.nz || 0;
     hit = true;
    }
    continue;
   }

   if (isWorldOutOfBounds(cx, cz)) {
    p.x = prevX; p.z = prevZ;
    return { hit: true, border: true, hardStop: true, impact: abs(speed) / 30 };
   }
   const list = queryAllObstacles(cx, cz);
   for (let i = 0; i < list.length; i++) {
    const o = list[i];
    const dx = cx - o.p.x, dz = cz - o.p.z;
    const dSq = dx * dx + dz * dz, minD = o.r + carR;
    if (dSq < minD * minD) {
     const d = Math.sqrt(dSq) || 0.001;
     const pen = minD - d, nx = dx / d, nz = dz / d;
     pushX += nx * pen; pushZ += nz * pen;
     hitNx += nx; hitNz += nz;
     hit = true;
    }
   }
  }
  if (!hit) return { hit: false, border: false, hardStop: false, impact: 0 };

  p.x += pushX; p.z += pushZ;
  const ccPost = crossingCollision(p.x, p.z);
  if ((!ccPost && isWorldOutOfBounds(p.x, p.z)) || (ccPost && ccPost.hard)) {
   p.x = prevX; p.z = prevZ;
   return { hit: true, border: true, hardStop: true, impact: abs(speed) / 30 };
  }

  const nLen = Math.hypot(hitNx, hitNz);
  let impact = abs(speed) / 36;
  if (nLen > 0.001) {
   const nx = hitNx / nLen, nz = hitNz / nLen;
   const vx = -sin(heading) * speed, vz = -cos(heading) * speed;
   const vn = vx * nx + vz * nz;
   if (vn < 0) {
    impact = min(1, abs(vn) / 28);
    const tx = vx - vn * nx, tz = vz - vn * nz;
    const tSpd = Math.hypot(tx, tz);
    const sgn = speed >= 0 ? 1 : -1;
    speed = sgn * tSpd * 0.88;
    if (tSpd > 0.8) {
     const slideAngle = atan2(-tx * sgn, -tz * sgn);
     heading += atan2(sin(slideAngle - heading), cos(slideAngle - heading)) * 0.45;
    }
   }
  }
  return { hit: true, border: hitBorder, hardStop: false, impact };
 }

 function teleportTo(x, z, customYaw, labelText) {
  car.position.set(x, 0, z);
  yaw = heading = customYaw;
  chase.snap=true;
  speed = steer = 0;
  dynamics.reset(0);
  nitro.active = false;
  nitro.level = 0;
  camDist = view === 1 ? 10 : 6.85;
  driftScore = driftTime = driftIdle = 0;
  driftCombo = 1;
  if (driftEl) driftEl.hidden = true;
  effects.clearSkids();
  if (japanStreamer && z < -650) japanStreamer.warmAround(car.position, 22);
  const n = nearest(x, z, true);
  syncVisuals(0, n, false, false);
  updateShadowTracking(car.position);
  refreshReflection(car.position);
  if (labelText) toast(labelText);
  return n;
 }

 function reset(all = false) {
  if (all) {
   dist = 0;
   nitro.reset();
   started = false;
  }
  if (all && japanRoads) {
   const start=LANDMARKS[0];
   return teleportTo(start.x,start.z,start.yaw,null);
  }
  const n = all ? nearest(-470, 0) : nearest(car.position.x, car.position.z, true);
  const d = n.seg.d;
  const a = atan2(-d.x, -d.z);
  const targetYaw = all ? PI / 2 : a + (cos(yaw - a) < 0 ? PI : 0);
  const lane = n.seg.route.bayLink || n.seg.route.japan ? 0 : n.seg.route.highway ? (sin(targetYaw) > 0 ? -3 : 3) : 0;
  const rx = n.seg.route.bayLink ? n.x + (cos(targetYaw) > 0 ? 3 : -3) : n.x;
  return teleportTo(rx, all ? -3 : n.z + lane, targetYaw, null);
 }

 function roadStart(name,routeId,x,z,reverse=false) {
  const r=japanRoads.routes.find(r=>r.id===routeId);
  let best=Infinity, index=0;
  for(let i=1;i<r.pts.length-1;i++) {
   const p=r.pts[i], d=(p.x-x)**2+(p.z-z)**2;
   if(d<best){best=d; index=i;}
  }
  const p=r.pts[index], d=r.pts[index+1].clone().sub(r.pts[index-1]);
  return {name,x:p.x,z:p.z,yaw:atan2(-d.x,-d.z)+(reverse?PI:0)};
 }
 const LANDMARKS = [
  ...(japanRoads ? [
   roadStart('Akagi Firkete Tırmanışı',125,555,-5770),
   roadStart('Kuroshio Touge',115,514,-6940,true),
   roadStart('Aso Orman İnişi',127,1050,-6800,true),
   roadStart('Sakura Yamaçları',112,-1265,-4100),
   roadStart('Falez Kıyısı',122,-4730,-3030),
   roadStart('Tapınak ve Bambu',114,2590,-3620),
   roadStart('Minato Merkez',105,0,-3130),
   roadStart('Shitamachi Çarşı',102,2240,-2570),
   roadStart('Minato Limanı',101,240,-1920),
  ] : []),
  {name:'Dağ Adası', x:-470,z:-3,yaw:PI/2},
  { name: 'Minato-Dağ Köprüsü', x: -33, z: -900, yaw: 0 },
  { name: 'Aqua-Line Tüneli', x: 484, z: -1020, yaw: 0 },
  { name: 'Avrasya Tüneli', x: -485, z: -3, yaw: PI / 2 },
  { name: '15 Temmuz Köprüsü', x: -510, z: -231, yaw: PI / 2 },
  { name: 'Mercan Deniz Feneri', x: -2055, z: 0, yaw: PI / 2 }
 ];

 let currentNear = reset(true);

 function setQuality(enabled) {
  if (enabled && !graphics) {
   graphics = createHighGraphics({
    T, scene, camera, renderer, sun, ambient, sky, lake, earth, images,
    crossings, approach, deck, buildings, structures, pavements, standardOnly, oldBody, car,
    enamel, windowTint, trim, brake, alloy, contact, vehiclePose, noiseGLSL, box, quad, tri, bake, texture,
    atmosphere, getPaintPreset
   });
  }
  high = enabled;
  settings.high = high;
  if (graphics) graphics.setEnabled(high);
  applyTimeOfDay(settings.timeIndex, true);
  applyPaint(settings.paintIndex);
  resize();
  face = 0;
  lastProbe.set(1e6, 0, 0);
  $('quality').setAttribute('aria-checked', String(high));
  $('qualityInfo').textContent = high ? 'Açık · GT gövde, su yansıması ve SSAO' : 'Kapalı · G tuşuyla değiştir';
  writeStore('viraj.high', high ? '1' : '0');
 }

 applyPaint(settings.paintIndex);
 applyTimeOfDay(settings.timeIndex, true);
 if (settings.high) setQuality(true);

 const touchBtns = Array.from(document.querySelectorAll('[data-k]'));
 function clearTouchHeld() {
  for (let i = 0; i < touchBtns.length; i++) touchBtns[i].classList.remove('held');
 }

 const totalRouteCount = routes.length + (japanRoads ? japanRoads.routes.length + japanRoads.BAY_LINKS.length : 0);
 function updateDiscoveryUi() {
  const el = $('disc-info');
  if (el) el.textContent = `Keşfedilen güzergâh: ${discoveredRoutes.size} / ${totalRouteCount}  ·  En iyi drift: ${bestDriftScore}`;
 }
 updateDiscoveryUi();

 function syncModeButtons() {
  $('mode-classic').setAttribute('aria-pressed',String(!settings.realistic));
  $('mode-realistic').setAttribute('aria-pressed',String(settings.realistic));
  $('mode-info').textContent = settings.realistic
   ? 'Lastik tutuşu, ağırlık transferi ve yol eğimi sürüşü etkiler. Virajdan önce frenle.'
   : 'Hızlı direksiyon tepkisi ve kolay drift.';
  const cBtn = $('opt-collision');
  if (cBtn) {
   cBtn.textContent = settings.slideCollision ? 'Akıcı kayma' : 'Tam duruş';
   cBtn.classList.toggle('on', settings.slideCollision);
   cBtn.setAttribute('aria-pressed', String(settings.slideCollision));
  }
  const dBtn = $('opt-drift');
  if (dBtn) {
   dBtn.textContent = settings.powerDrift ? 'Güçlü drift' : 'Standart';
   dBtn.classList.toggle('on', settings.powerDrift);
   dBtn.setAttribute('aria-pressed', String(settings.powerDrift));
  }
  const trialBtn = $('opt-trial');
  if (trialBtn) {
   const best = effects.getBestTrial();
   trialBtn.textContent = effects.isTrialActive()
    ? 'Zaman Turunu Durdur'
    : best !== null
      ? `Boğaz Zaman Turu (Rekor: ${formatTime(best)})`
      : 'Boğaz Zaman Turunu Başlat';
   trialBtn.classList.toggle('on', effects.isTrialActive());
  }
 }
 syncModeButtons();

 function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const t = Math.floor((sec * 10) % 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${t}`;
 }

 function pause() {
  paused = !paused;
  keys.clear();
  clearTouchHeld();
  $('overlay').hidden = !paused;
  audioEngine.setPaused(paused);
  if (paused) {
   updateDiscoveryUi();
   syncModeButtons();
   $('overlay').querySelector('section').scrollTop = 0;
   $(settings.realistic?'mode-realistic':'mode-classic').focus({preventScroll:true});
  }
 }

 function bindClick(id, fn) {
  const el = $(id);
  if (!el) return;
  el.addEventListener('click', () => {
   fn();
   el.blur();
  });
 }

 function setDriveMode(realistic) {
  if (settings.realistic === realistic) return;
  settings.realistic = realistic;
  writeStore('viraj.driveMode',realistic ? 'realistic' : 'classic');
  dynamics.reset(speed);
  syncModeButtons();
 }
 bindClick('mode-classic',()=>setDriveMode(false));
 bindClick('mode-realistic',()=>setDriveMode(true));
 bindClick('quality', () => {
  setQuality(!high);
  if (!paused) toast('Yüksek Grafik Modu ' + (high ? 'açık' : 'kapalı'));
 });
 bindClick('pause', pause);
 bindClick('go', pause);
 bindClick('resume-top',pause);
 bindClick('restart', () => {
  effects.stopTrial();
  currentNear = reset(true);
  pause();
 });
 bindClick('cam', () => {
  view = (view + 1) % 3;
  chase.snap=true;
  toast(['Takip kamerası', 'Uzak kamera', 'Kaput kamerası'][view]);
 });
 bindClick('reset', () => {
  currentNear = reset(false);
  toast('Yola döndün');
 });
 bindClick('time', () => applyTimeOfDay(settings.timeIndex + 1, false));
 bindClick('opt-time', () => applyTimeOfDay(settings.timeIndex + 1, false));
 bindClick('opt-paint', () => {
  applyPaint(settings.paintIndex + 1);
  toast('Boya: ' + getPaintPreset().name);
 });
 bindClick('opt-collision', () => {
  settings.slideCollision = !settings.slideCollision;
  writeStore('viraj.slide', settings.slideCollision ? '1' : '0');
  syncModeButtons();
  toast(settings.slideCollision ? 'Akıcı çarpışma (kapsül + kayma)' : 'Klasik çarpışma');
 });
 bindClick('opt-drift', () => {
  settings.powerDrift = !settings.powerDrift;
  writeStore('viraj.drift', settings.powerDrift ? '1' : '0');
  syncModeButtons();
  toast(settings.powerDrift ? 'Güçlü drift açık' : 'Güçlü drift kapalı');
 });
 bindClick('opt-trial', () => {
  if (effects.isTrialActive()) {
   effects.stopTrial();
   $('trial-hud').hidden = true;
   syncModeButtons();
   toast('Zaman turu durduruldu');
  } else {
   effects.startTrial();
   currentNear = teleportTo(-470, -3, PI / 2, 'Boğaz Zaman Turu başladı!');
   audioEngine.playChime(true);
   syncModeButtons();
   if (paused) pause();
  }
 });

 // Hızlı başlangıç / simge nokta düğmeleri
 const jumpWrap = $('landmarks');
 if (jumpWrap) {
  LANDMARKS.forEach(lm => {
   const b = document.createElement('button');
   b.type = 'button';
   b.textContent = lm.name;
   b.addEventListener('click', () => {
    effects.stopTrial();
    $('trial-hud').hidden = true;
    currentNear = teleportTo(lm.x, lm.z, lm.yaw, lm.name);
    if (paused) pause();
   });
   jumpWrap.appendChild(b);
  });
 }

 bindClick('sound', () => {
  const on = audioEngine.toggle();
  $('waves').setAttribute('d', on ? 'M16 8q4 4 0 8M19 5q7 7 0 14' : 'M16 9l6 6m0-6-6 6');
  $('sound').classList.toggle('on', on);
  $('sound').setAttribute('aria-pressed', String(on));
 });

 // Klavye kısayolları — Ctrl/Meta/Alt korunur!
 const shortcuts = {
  KeyG: 'quality',
  KeyH: 'map',
  KeyC: 'cam',
  KeyR: 'reset',
  KeyM: 'sound',
  KeyT: 'time',
  KeyB: 'opt-paint',
  Escape: 'pause',
  KeyP: 'pause'
 };
 window.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (paused && e.code === 'Space' && e.target && e.target.tagName === 'BUTTON') return;
  if (paused && e.code === 'Enter') return;
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (!e.repeat && shortcuts[e.code] && (!paused || ['KeyP', 'Escape', 'KeyG', 'KeyT', 'KeyB'].includes(e.code))) {
   const target = $(shortcuts[e.code]);
   if (target) target.click();
  }
  if (!paused && e.code !== 'Escape' && e.code !== 'KeyP') keys.add(e.code);
 });
 window.addEventListener('keyup', e => keys.delete(e.code));
 window.addEventListener('blur', () => {
  keys.clear();
  clearTouchHeld();
  if (started && !paused) pause();
 });

 touchBtns.forEach(b => {
  const ptrs = new Set();
  const rel = id => {
   if (id !== undefined) ptrs.delete(id);
   else ptrs.clear();
   if (ptrs.size === 0) {
    keys.delete(b.dataset.k);
    b.classList.remove('held');
   }
  };
  b.addEventListener('pointerdown', e => {
   e.preventDefault();
   try { b.setPointerCapture(e.pointerId); } catch (_) {}
   if (paused) return;
   ptrs.add(e.pointerId);
   keys.add(b.dataset.k);
   b.classList.add('held');
  });
  b.addEventListener('pointerup', e => rel(e.pointerId));
  b.addEventListener('pointercancel', e => rel(e.pointerId));
  b.addEventListener('lostpointercapture', e => rel(e.pointerId));
 });

 const pressed = (a, b) => keys.has(a) || keys.has(b);

 function driveStep(dt, gas, stop, lock, turn, approxDist) {
  if (gas || stop) started = true;
  const prevX = car.position.x, prevZ = car.position.z;
  const old = speed;

  const boost=nitro.step(dt,pressed('ShiftLeft','ShiftRight'),gas && !stop && !lock && speed>=0);
  if (settings.realistic) {
   const road=currentNear.seg?.route;
   const half=road?.halfW ?? (road?.highway ? 10.4 : 5.8);
   const loose=smooth((approxDist-half+.55)/1.9);
   const grade=slope(prevX,prevZ,yaw);
   const bank=slope(prevX,prevZ,yaw+PI/2);
   Object.assign(motion,{speed,yaw,heading,steer});
   dynamics.step(dt,motion,gas,stop,lock,turn,loose,grade,bank,boost,settings.powerDrift);
   ({speed,yaw,heading,steer}=motion);
  } else {
   if (settings.powerDrift && lock && gas && !stop && speed > 5) {
    const slip = abs(sin(yaw - heading));
    speed += (3.2 * (1 - speed / 54) - 2.6 - slip * 5.5) * dt;
   } else if (lock || (gas && stop)) {
    speed = Math.sign(speed) * max(0, abs(speed) - dt * 13);
   } else if (gas) {
    speed += (speed < 0 ? 16 : 9.8 * (1 - speed / 61)) * dt;
   } else if (stop) {
    speed -= (speed > 0 ? 17 : 5 * (1 + speed / 15)) * dt;
   } else {
    speed = Math.sign(speed) * max(0, abs(speed) - dt * (1.1 + speed * speed * 0.0019));
   }

   if (settings.powerDrift) {
    const slip = abs(sin(yaw - heading));
    if (slip > 0.12 && abs(speed) > 4) speed = Math.sign(speed) * max(0, abs(speed) - slip * slip * abs(speed) * 0.45 * dt);
    if (approxDist > 7.5 && abs(speed) > 12) speed = Math.sign(speed) * max(12, abs(speed) - (abs(speed) - 12) * 0.35 * dt);
   }

   if (old * speed < 0) speed = 0;

   steer += (turn - steer) * (1 - Math.exp(-dt * 10));
   yaw += ((steer * speed * dt * 0.205) / (1 + 0.095 * abs(speed) + 0.0028 * speed * speed)) * (lock ? 1.65 : 1);
   heading += atan2(sin(yaw - heading), cos(yaw - heading)) * (1 - Math.exp(-dt * (lock ? 2.7 : 13)));
   if (boost) speed += boost*9.8*max(0,1-(speed/80)**4)*dt;
  }

  const p = car.position;
  p.x -= sin(heading) * speed * dt;
  p.z -= cos(heading) * speed * dt;

  if (settings.slideCollision) {
   const res = resolveSlideCollision(p, prevX, prevZ);
   if (res.hit) {
    if (res.hardStop) speed = 0;
    if (res.border && performance.now() - lastBorderToast > 2200) {
     lastBorderToast = performance.now();
     toast('Bölge sınırı');
    }
    if (res.impact > 0.08) audioEngine.playImpact(res.impact);
   }
  } else {
   const res = blockedClassic(p.x, p.z);
   if (res.hit) {
    const impact = min(1, abs(speed) / 30);
    p.x = prevX;
    p.z = prevZ;
    speed = 0;
    if (res.border && performance.now() - lastBorderToast > 2200) {
     lastBorderToast = performance.now();
     toast('Bölge sınırı');
    }
    if (impact > 0.08) audioEngine.playImpact(impact);
   }
  }
  if (settings.realistic && speed===0 && old!==0) {
   heading=yaw;
   dynamics.rate=0;
   dynamics.gear=0;
   dynamics.shift=0;
  }
  dist += abs(speed) * dt;
 }

 // HUD (offscreen önbellekli hız göstergesi + 1440x600 optimize harita atlası)
 const mapCanvas = $('map');
 const map = mapCanvas.getContext('2d');
 const dial = $('dial').getContext('2d');
 map.scale(2, 2);
 map.translate(105, 105);
 dial.scale(2, 2);
 dial.translate(120, 120);

 function circle(c, r, col, width = 0, a = 0, b = tau) {
  c.beginPath();
  c.arc(0, 0, r, a, b);
  c.fillStyle = c.strokeStyle = col;
  c.lineWidth = width || 1;
  if (width) c.stroke();
  else c.fill();
 }
 function label(c, t, x, y, font, color = '#fff') {
  c.fillStyle = color;
  c.textAlign = 'center';
  c.font = font;
  c.fillText(t, x, y);
 }
 const orange = '#ffb334';

 // Statik kadran arka planı bir kez çizilir
 const dialBg = document.createElement('canvas');
 dialBg.width = 480;
 dialBg.height = 480;
 const bg = dialBg.getContext('2d');
 bg.scale(2, 2);
 bg.translate(120, 120);
 circle(bg, 112, '#0b1925de');
 circle(bg, 111, '#ffffff66', 1.4);
 const arcA = PI * 0.76, arcB = PI * 2.24;
 circle(bg, 99, '#ffffff45', 6, arcA, arcB);
 for (let i = 0; i <= 44; i++) {
  const t = arcA + ((arcB - arcA) * i) / 44, r = i % 4 ? 87 : 81;
  bg.beginPath();
  bg.moveTo(cos(t) * r, sin(t) * r);
  bg.lineTo(cos(t) * 92, sin(t) * 92);
  bg.strokeStyle = i >= 38 ? '#ff6646' : '#fff';
  bg.lineWidth = i % 4 ? 1 : 2.4;
  bg.stroke();
 }
 label(bg, 'KM/H', 0, 42, 'bold 13px Arial', '#cbd6db');

 // Genişletilmiş tüm dünya haritası atlası (İki Ada + 66,59 km² Minato-yama: x ∈ [-5500,5500], z ∈ [-8500,700])
 const atlas = document.createElement('canvas');
 atlas.width = 1100;
 atlas.height = 920;
 const actx = atlas.getContext('2d');
 actx.fillStyle = '#144766';
 actx.fillRect(0, 0, 1100, 920);
 const toMapX = x => (x + 5500) * 0.1;
 const toMapY = z => (z + 8500) * 0.1;
 for (let x = -5480; x <= 5480; x += 40) {
  for (let z = -8460; z <= 640; z += 40) {
   const h = terrain(x, z);
   if (h < -5) continue;
   if (z < -620 && JP) {
    const distInfo = JP.terrain.getDistrict(x, z,h);
    actx.fillStyle = distInfo ? distInfo.color : '#588262';
    const relief = JP.terrain.roadLevel(x-32,z-32)-JP.terrain.roadLevel(x+32,z+32);
    actx.fillRect(toMapX(x),toMapY(z),4.4,4.4);
    actx.fillStyle = relief>0 ? 'rgba(24,42,40,'+min(.43,relief*.044)+')' :
     'rgba(251,240,199,'+min(.27,-relief*.032)+')';
   } else {
    actx.fillStyle = 'hsl(150,24%,' + (22 + h * 0.18) + '%)';
   }
   actx.fillRect(toMapX(x), toMapY(z), 4.4, 4.4);
  }
 }
 const localBase=atlas.cloneNode(false);
 // Yakın ölçekte atlası büyütmek yerine görünür yolları vektör olarak çiz.
 const localPaths=new Map();
 function drawLocalRoads(c,p) {
  const nearby=[];
  for(let x=Math.floor((p.x-255)/256); x<=Math.floor((p.x+255)/256);x++) {
   for(let z=Math.floor((p.z-255)/256); z<=Math.floor((p.z+255)/256);z++) {
    const k=x+','+z, segs=japanRoads.chunkRoads.get(k);
    if(!segs) continue;
    if(!localPaths.has(k)) {
     const paths=new Map();
     for(const s of segs){
      const type=s.route.type;
      if(!paths.has(type))paths.set(type,new Path2D());
      const line=paths.get(type);
      line.moveTo(s.ax,s.az); line.lineTo(s.bx,s.bz);
     }
     localPaths.set(k,paths);
    }
    nearby.push(localPaths.get(k));
   }
  }
  c.lineCap='round';
  for(const outline of [true,false]) for(const paths of nearby) for(const [type,line] of paths){
   c.strokeStyle=outline ? '#273b3b' : type==='expressway' ? orange : type==='touge' ? '#ffdb84' : '#faf6ed';
   c.lineWidth=(type==='expressway'?18:12)+(outline?5:0);
   c.stroke(line);
  }
 }
 function strokeMapPts(pts, col, lw) {
  actx.beginPath();
  for (let i = 0; i < pts.length; i++) {
   const px = toMapX(pts[i].x), py = toMapY(pts[i].z);
   if (i === 0) actx.moveTo(px, py); else actx.lineTo(px, py);
  }
  actx.strokeStyle = col;
  actx.lineWidth = lw;
  actx.stroke();
 }
 for (const r of routes) {
  strokeMapPts(r.pts, '#152b32', 2.4);
  strokeMapPts(r.pts, r.highway ? (r.tunnel ? '#44e5ed' : '#ff755e') : r.loop ? orange : '#edf3ed', 1.4);
 }
 if (japanRoads) {
  for (const lk of japanRoads.BAY_LINKS) {
   const pts = [{ x: lk.x, z: lk.zSouth }, { x: lk.x, z: lk.zNorth }];
   strokeMapPts(pts, '#152b32', 3.0);
   strokeMapPts(pts, lk.tunnel ? '#44e5ed' : '#ff755e', 1.8);
  }
  localBase.getContext('2d').drawImage(atlas,0,0);
  for (const r of japanRoads.routes) {
   strokeMapPts(r.pts, '#20383a', r.type === 'expressway' ? 8 : 5.3);
   const col = r.type === 'expressway' ? orange : r.type === 'touge' ? '#ffd97d' : '#f2f7f2';
   strokeMapPts(r.pts, col, r.type === 'expressway' ? 4.8 : 2.9);
  }
 }

 function toggleMap() {
  wide = !wide;
  mapCanvas.classList.toggle('wide', wide);
  mapCanvas.setAttribute('aria-pressed', String(wide));
  toast(wide ? 'Bölge haritası' : 'Yakın harita');
 }
 mapCanvas.addEventListener('click', toggleMap);
 mapCanvas.addEventListener('keydown', e => {
  if (e.code === 'Enter' || e.code === 'Space') {
   e.preventDefault();
   toggleMap();
  }
 });

 let lastRouteText = '', lastRegionTitle = '';
 const lapEl = $('lap');
 const regionTitleEl = $('region-title');
 const pillEl = $('route-pill');
 const trialHudEl = $('trial-hud');

 function updateDriftHud(dt, slipAmount, onRoad) {
  const absSpd = abs(speed);
  if (slipAmount > 0.16 && absSpd > 8 && onRoad) {
   driftIdle = 0;
   driftTime += dt;
   driftCombo = min(5, 1 + Math.floor(driftTime / 1.5));
   driftScore += Math.round(slipAmount * absSpd * dt * 14 * driftCombo);
   if (driftTime > 0.45 && driftEl) {
    driftEl.textContent = `DRİFT +${driftScore}${driftCombo > 1 ? '  ×' + driftCombo : ''}`;
    driftEl.hidden = false;
   }
  } else if (driftScore > 0) {
   driftIdle += dt;
   if (driftIdle > 1.25) {
    if (driftScore > bestDriftScore && driftScore >= 120) {
     bestDriftScore = driftScore;
     writeStore('viraj.bestDrift', bestDriftScore);
     toast(`Yeni drift rekoru: ${bestDriftScore}!`);
     audioEngine.playChime(true);
    }
    driftScore = driftTime = driftIdle = 0;
    driftCombo = 1;
    if (driftEl) driftEl.hidden = true;
   }
  }
 }

 function hud(near, trialState) {
  const p = car.position;
  const maxRoadDist = near.seg ? (near.seg.route.highway ? 12 : (near.seg.route.halfW || 6) + 2.6) : 8;
  const onNamed = near.seg && near.d < maxRoadDist;
  const jpDist = p.z < -950 && JP && !near.seg?.route.bayLink ? JP.terrain.getDistrict(p.x,p.z,onNamed && near.seg.route.japan ? p.y : undefined) : null;
  const regionName = jpDist ? `Minato-yama · ${jpDist.name}` : p.z < -620 || near.seg?.route.bayLink ? 'Minato-yama Körfezi' : 'İki Ada';
  if (regionName !== lastRegionTitle) {
   lastRegionTitle = regionName;
   if (regionTitleEl) regionTitleEl.textContent = regionName;
  }
  const routeName = onNamed ? near.seg.route.name : jpDist ? jpDist.name : 'Arazi';

  if (onNamed && !discoveredRoutes.has(routeName)) {
   discoveredRoutes.add(routeName);
   writeStore('viraj.discovered', JSON.stringify([...discoveredRoutes]));
   if (started) {
    toast(`Keşfedildi: ${routeName} (${discoveredRoutes.size}/${totalRouteCount})`);
    audioEngine.playChime(false);
   }
  }

  const routeText = `${routeName}  •  ${Math.round(p.y + 5)} m`;
  if (routeText !== lastRouteText) {
   lastRouteText = routeText;
   if (lapEl) lapEl.textContent = routeText;
   if (pillEl) pillEl.textContent = routeText;
  }

  if (trialHudEl) {
   if (trialState && trialState.active) {
    trialHudEl.hidden = false;
    trialHudEl.textContent = `TUR ${trialState.index + 1}/${trialState.total}  •  ${formatTime(trialState.time)}  •  ${trialState.target.name}`;
   } else if (!trialHudEl.hidden) {
    trialHudEl.hidden = true;
   }
  }

  // Mini harita
  const c = map;
  c.clearRect(-105, -105, 210, 210);
  circle(c, 99, '#091e2ad9');
  circle(c, 98, '#ffffff88', 1.5);
  c.save();
  c.beginPath();
  c.arc(0, 0, 94, 0, tau);
  c.clip();
  const targetCp = effects.getActiveTarget();
  if (wide) {
   c.imageSmoothingQuality = 'high';
   c.fillStyle='#144766';
   c.fillRect(-95,-95,190,190);
   c.drawImage(atlas, -88, -73.6, 176, 147.2);
   label(c, 'TOUGE', 6, -61, 'bold 8px Arial');
   label(c, 'TAPINAK', 42, -16, 'bold 7.5px Arial');
   label(c, 'MERKEZ', 2, 4, 'bold 8px Arial');
   label(c, 'FALEZ', -60, -2, 'bold 7.5px Arial');
   label(c, 'MİNATO', -2, 26, 'bold 7.5px Arial');
   label(c, 'MERCAN', -28, 62, 'bold 7px Arial');
   label(c, 'DAĞ', 12, 62, 'bold 7px Arial');
   if (targetCp) {
    c.beginPath();
    c.arc((targetCp.x + 5500) * 0.016 - 88, (targetCp.z + 8500) * 0.016 - 73.6, 4.2, 0, tau);
    c.fillStyle = '#3bf0d0';
    c.fill();
   }
   c.translate((p.x + 5500) * 0.016 - 88, (p.z + 8500) * 0.016 - 73.6);
   c.rotate(-yaw);
   c.scale(0.62, 0.62);
  } else {
   c.rotate(yaw);
   c.scale(0.38, 0.38);
   c.translate(-p.x, -p.z);
   const local=japanRoads && p.z< -710;
   c.drawImage(local?localBase:atlas, -5500, -8500, 11000, 9200);
   if(local) drawLocalRoads(c,p);
   if (targetCp) {
    c.beginPath();
    c.arc(targetCp.x, targetCp.z, 24, 0, tau);
    c.fillStyle = '#3bf0d0';
    c.fill();
   }
   c.restore();
   c.save();
   c.beginPath();
   c.arc(0, 0, 94, 0, tau);
   c.clip();
  }
  c.beginPath();
  c.moveTo(0, -14); c.lineTo(10, 11); c.lineTo(0, 6); c.lineTo(-10, 11);
  c.closePath();
  c.strokeStyle = '#182631';
  c.lineWidth = 4;
  c.stroke();
  c.fillStyle = 'white';
  c.fill();
  c.restore();
  label(c, 'K', wide ? 0 : 84 * sin(yaw), wide ? -80 : -84 * cos(yaw) + 4, 'bold 12px Arial');

  // Hız göstergesi (önbellekli statik zemin + dinamik veriler)
  const d = dial;
  d.clearRect(-120, -120, 240, 240);
  d.drawImage(dialBg, -120, -120, 240, 240);
  const { km, gear } = transmission();
  circle(d, 99, orange, 6, arcA, arcA + (arcB - arcA) * min(1, max(0.018, km / 220)));
  label(d, settings.realistic ? 'GERÇEKÇİ' : 'KLASİK',0,-65,'bold 11px Arial','#c5d9e6');
  const ice=nitro.active ? '#d4fcff' : '#55dcff';
  const units=16;
  for(let j=0;j<units;j++) {
   const start=(.71-j*.42/units)*PI;
   circle(d,98,'#446171',7,start-.066,start);
   const cell=clamp(nitro.charge*units-j,0,1);
   if(cell>0) circle(d,98,ice,7,start-.066*cell,start);
  }
  label(d,'NİTRO  '+Math.round(nitro.charge*100)+'%',0,62,'italic bold 12px Arial',ice);
  label(d, gear, 0, -42, 'italic bold 21px Arial', orange);
  label(d, km, 0, 20, 'italic 900 68px Arial');
  label(d, (dist / 1000).toFixed(2).replace('.', ',') + ' km', 0, 79, 'bold 15px Arial');
 }

 ready = true;
 let last = performance.now();
 let loopFailed = false;

 function frame(now) {
  if (loopFailed) return;
  requestAnimationFrame(frame);
  let dt = min(0.1, (now - last) / 1000);
  last = now;
  if (paused || contextLost) return;

  try {
   const frameDt = dt;
   const gas = pressed('KeyW', 'ArrowUp');
   const stop = pressed('KeyS', 'ArrowDown');
   const lock = keys.has('Space');
   const turn = +pressed('KeyA', 'ArrowLeft') - +pressed('KeyD', 'ArrowRight');
   const approxDist = currentNear ? currentNear.d : 0;

   while (dt > 0) {
    const step = min(dt, settings.realistic ? 1/120 : 0.012);
    driveStep(step, gas, stop, lock, turn, approxDist);
    dt -= step;
   }

   const p = car.position;
   currentNear = nearest(p.x, p.z);
   syncVisuals(frameDt, currentNear, stop, lock);

   // Kamera (gövdeye bağlı kaput + engel korumalı takip + tünel sınırı + üst sınırlı FOV)
   const far = view === 1, hood = view === 2;
   const desiredNear = hood ? 0.25 : 0.35;
   if (hood) {
    car.updateMatrixWorld();
    tmpCamPos.set(0, 1.37, -1.06).applyMatrix4(car.matrixWorld);
    tmpLookAt.set(0, 1.13, -14).applyMatrix4(car.matrixWorld);
    camera.position.copy(tmpCamPos);
    tmpUp.set(sin(-car.rotation.z * 0.45), cos(-car.rotation.z * 0.45), 0).applyAxisAngle(UP_AXIS, yaw);
    camera.up.copy(tmpUp);
    camera.lookAt(tmpLookAt);
    camera.up.set(0, 1, 0);
   } else {
    const a=chaseAngle(frameDt,chase.snap);
    const baseDist = (far ? 10 : 6.85)+chase.slip*.85;
    const hOff = (far ? 5 : 2.93)+.27*chase.slip;
    const look=3.2+min(4,abs(speed)*.115);
    const ahead=height(p.x-sin(a)*look,p.z-cos(a)*look);
    const back=height(p.x+sin(a)*look,p.z+cos(a)*look);
    const roadPitch=clamp(Math.atan2(ahead-back,look*2),-.38,.38);
    chase.pitch+=(roadPitch-chase.pitch)*(chase.snap?1:1-Math.exp(-frameDt*10));
    const pitch=chase.pitch;
    let safeDist = baseDist;
    const dirX = sin(a), dirZ = cos(a);
    const closeObjects=p.z < -920 && japanStreamer ? queryAllObstacles(p.x,p.z) : null;
    for (let s = 1; s <= 5; s++) {
     const d = (baseDist * s) / 5;
     const sx = p.x + dirX * d, sz = p.z + dirZ * d;
     const list = closeObjects || queryAllObstacles(sx, sz);
     for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (o.kind === 'sign') continue;
      const rad = o.r + 0.85;
      const dx = sx - o.p.x, dz = sz - o.p.z;
      if (dx * dx + dz * dz < rad * rad) {
       safeDist = min(safeDist, max(3.2, d - rad * 0.7));
       break;
      }
     }
    }
    camDist += (safeDist - camDist) * (chase.snap?1:1 - Math.exp(-frameDt * (safeDist < camDist ? 21 : 5)));
    camDist=min(camDist,safeDist+.45);
    const cx = p.x + dirX * camDist, cz = p.z + dirZ * camDist;
    const ratio = camDist / baseDist;
    const cy = max(height(cx, cz) + 0.9, p.y + hOff * (0.55 + 0.45 * ratio) - Math.tan(pitch) * camDist);
    camera.position.set(cx, cy, cz);
    if (approach(p.x) > 0 && abs(p.z) < 12) {
     camera.position.z = clamp(camera.position.z, -9.8, 9.8);
     camera.position.y = min(camera.position.y, deck(approach(camera.position.x), true) + 7.5);
    } else if (japanRoads && japanRoads.bayLinkTunnelFactor(p.x, p.z) > 0.1) {
     camera.position.x = clamp(camera.position.x, 480 - 9.8, 480 + 9.8);
     camera.position.y = min(camera.position.y, height(480, camera.position.z) + 7.4);
    }
    const lookYaw=a+clamp(atan2(sin(heading-a),cos(heading-a)),-.32,.32)*.18;
    camera.rotation.set(pitch + (far ? -0.315 : high ? -0.142 : -0.174), lookYaw, 0, 'YXZ');
   }

   const targetFov=min(78,(hood?72:56+chase.slip*2)+min(9,abs(speed)*.22)+max(0,1-camera.aspect)*24+nitro.level*(hood?4:7));
   const desiredFov=camera.fov+(targetFov-camera.fov)*(chase.snap?1:1-Math.exp(-frameDt*6));
   chase.snap=false;
   if (abs(targetFov - camera.fov) > 0.015 || abs(desiredNear - camera.near) > 0.001) {
    camera.fov = desiredFov;
    camera.near = desiredNear;
    camera.updateProjectionMatrix();
   }

   // Tünel içi far + akustik faktörü (Avrasya + Körfez Aqua-Line)
   const avrasyaFactor = abs(p.z) < 11 ? T.MathUtils.smoothstep(approach(p.x), 48, 64) : 0;
   const aquaFactor = japanRoads ? japanRoads.bayLinkTunnelFactor(p.x, p.z) : 0;
   const tunnelFactor = max(avrasyaFactor, aquaFactor);
   const nightAmt = atmosphere.uNight.value;
   const sunsetAmt = atmosphere.uSunset.value;
   const lampPower = max(nightAmt, tunnelFactor * 0.85, sunsetAmt * 0.3);
   headLamp.intensity = lampPower * 8.5;
   coneBeamMat.opacity = max(nightAmt * 0.055, tunnelFactor * 0.025);
   const showCones = coneBeamMat.opacity > 0.01 && !hood;
   headCones[0].visible = headCones[1].visible = showCones;

   const slipAmount = min(1, abs(sin(yaw - heading)) * min(1, abs(speed) / 14));
   const onRoad = currentNear.d < (currentNear.seg ? (currentNear.seg.route.highway ? 11.5 : (currentNear.seg.route.halfW || 6) + 1.2) : 6.8);

   if (japanStreamer) japanStreamer.update(p, frameDt, 1);
   updateShadowTracking(p);
   lake.position.set(Math.round(p.x / 64) * 64, -5, Math.round(p.z / 64) * 64);

   effects.update(frameDt, now * 0.001, p, yaw, speed, slipAmount, lock, onRoad, nightAmt, sunsetAmt);
   const trialState = effects.updateTrial(frameDt, p, {
    onCheckpoint: (idx, total, nextCp) => {
     audioEngine.playChime(false);
     toast(`Kapı ${idx}/${total}  •  Sıradaki: ${nextCp.name}`);
    },
    onFinish: (finished, isRecord) => {
     audioEngine.playChime(true);
     syncModeButtons();
     toast(`Boğaz Turu tamamlandı: ${formatTime(finished)}${isRecord ? ' (YENİ REKOR!)' : ''}`);
    }
   });
   updateDriftHud(frameDt, slipAmount, onRoad);

   sky.position.copy(camera.position);
   vehiclePose.set(p.x, p.z, sin(yaw), cos(yaw));
   waves.value = now * 0.001;
   updateJets(now);
   reflectScene(p);

   if (high && graphics) graphics.render();
   else renderer.render(scene, camera);

   audioEngine.update(speed, gas, slipAmount, onRoad, tunnelFactor,transmission(),nitro.level);
   hud(currentNear, trialState);

   if (loadingEl && loadingEl.isConnected) loadingEl.remove();
  } catch (err) {
   loopFailed = true;
   console.error(err);
   const t = $('toast');
   if (t) {
    t.textContent = 'Beklenmeyen bir grafik hatası oluştu. Sayfayı yenile.';
    t.hidden = false;
   }
  }
 }

 requestAnimationFrame(frame);
}

startDrive().catch(e => {
 console.error(e);
 const el = document.getElementById('loading');
 if (el) el.textContent = 'Oyun yüklenemedi. Sayfayı yenile.';
});


'use strict';
(function (root) {
 const JP = (root.VIRAJ_JAPAN = root.VIRAJ_JAPAN || {});
 const { sin, cos, PI } = Math;

 function makeFloraBuilder() {
  const T = root.THREE;
  const pos = [], col = [], sway = [], glow = [];
  const tmpC = new T.Color();
  const v = new T.Vector3();

  function push(x, y, z, c, sw, gl) {
   pos.push(x, y, z);
   col.push(c.r, c.g, c.b);
   sway.push(sw);
   glow.push(gl);
  }

  function addGeo(geo, x, y, z, sx, sy, sz, hex, swayMul, glowVal, rx = 0, ry = 0, rz = 0) {
   const a = geo.attributes.position;
   const idx = geo.index;
   const cnt = idx ? idx.count : a.count;
   const m = new T.Matrix4().compose(
    new T.Vector3(x, y, z),
    new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)),
    new T.Vector3(sx, sy, sz)
   );
   tmpC.setHex(hex);
   for (let i = 0; i < cnt; i++) {
    const k = idx ? idx.getX(i) : i;
    v.fromBufferAttribute(a, k).applyMatrix4(m);
    const sw = Math.max(0, v.y) * (swayMul || 0);
    push(v.x, v.y, v.z, tmpC, sw, glowVal || 0);
   }
  }

  const boxG = new T.BoxGeometry(1, 1, 1);
  const icoG = new T.IcosahedronGeometry(1, 1);
  const coneG = new T.ConeGeometry(1, 1, 7);
  const cylG = new T.CylinderGeometry(0.72, 1, 1, 7);

  function box(x, y, z, w, h, d, hex, sw = 0, gl = 0, rx = 0, ry = 0, rz = 0) {
   addGeo(boxG, x, y, z, w, h, d, hex, sw, gl, rx, ry, rz);
  }
  function blob(x, y, z, rx, ry, rz, hex, sw = 0.08, gl = 0) {
   addGeo(icoG, x, y, z, rx, ry, rz, hex, sw, gl);
  }
  function cone(x, y, z, r, h, hex, sw = 0.06) {
   addGeo(coneG, x, y, z, r, h, r, hex, sw, 0);
  }
  function trunk(x, y, z, r, h, hex, sw = 0.02, rx = 0, rz = 0) {
   addGeo(cylG, x, y, z, r, h, r, hex, sw, 0, rx, 0, rz);
  }
  // Gerçek 3B eğimli çimen bıçağı (2 segmentli kıvrık 3B üçgen şerit)
  function blade(ox, oz, rotY, h, w, lean, cBase, cTip) {
   const cs = cos(rotY), sn = sin(rotY);
   const nx = -sn, nz = cs;
   const mx = ox + cs * lean * 0.45, mz = oz + sn * lean * 0.45, my = h * 0.55;
   const tx = ox + cs * lean, tz = oz + sn * lean, ty = h;
   const cb = new T.Color(cBase), ct = new T.Color(cTip);
   const cm = cb.clone().lerp(ct, 0.55);

   const bL = [ox - nx * w * 0.5, 0, oz - nz * w * 0.5];
   const bR = [ox + nx * w * 0.5, 0, oz + nz * w * 0.5];
   const mL = [mx - nx * w * 0.34, my, mz - nz * w * 0.34];
   const mR = [mx + nx * w * 0.34, my, mz + nz * w * 0.34];
   const tip = [tx, ty, tz];

   push(bL[0], bL[1], bL[2], cb, 0, 0);
   push(bR[0], bR[1], bR[2], cb, 0, 0);
   push(mR[0], mR[1], mR[2], cm, 0.45, 0);
   push(bL[0], bL[1], bL[2], cb, 0, 0);
   push(mR[0], mR[1], mR[2], cm, 0.45, 0);
   push(mL[0], mL[1], mL[2], cm, 0.45, 0);

   push(mL[0], mL[1], mL[2], cm, 0.45, 0);
   push(mR[0], mR[1], mR[2], cm, 0.45, 0);
   push(tip[0], tip[1], tip[2], ct, 1.0, 0);
  }

  function finish() {
   const g = new T.BufferGeometry();
   g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
   g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
   g.setAttribute('aSway', new T.Float32BufferAttribute(sway, 1));
   g.setAttribute('aGlow', new T.Float32BufferAttribute(glow, 1));
   g.computeVertexNormals();
   g.computeBoundingSphere();
   boxG.dispose(); icoG.dispose(); coneG.dispose(); cylG.dispose();
   return g;
  }

  return { box, blob, cone, trunk, blade, finish };
 }

 // 8 ÖZGÜN TEMEL AĞAÇ / 3B BİTKİ MODELİ
 const FLORA_CATALOG = [
  {
   id: 'sakura', name: 'Sakura (Kiraz Ağacı)', kind: 'tree', radius: 0.45,
   build(b) {
    b.trunk(0, 1.8, 0, 0.36, 3.8, 0x523c32, 0.015);
    b.trunk(1.0, 3.9, 0.5, 0.22, 2.8, 0x523c32, 0.02, 0.28, -0.45);
    b.trunk(-1.0, 3.8, -0.4, 0.2, 2.6, 0x523c32, 0.02, -0.22, 0.48);
    b.blob(0, 6.2, 0, 3.4, 1.9, 3.2, 0xffbdd4, 0.09);
    b.blob(2.2, 5.2, 1.1, 2.4, 1.5, 2.3, 0xffd0e2, 0.1);
    b.blob(-2.1, 5.3, -1.0, 2.5, 1.5, 2.2, 0xf7a8c6, 0.1);
    b.blob(0.4, 5.1, -2.0, 2.1, 1.3, 2.0, 0xffc6da, 0.1);
   }
  },
  {
   id: 'sugi', name: 'Sugi (Japon Sediri)', kind: 'tree', radius: 0.42,
   build(b) {
    b.trunk(0, 6.5, 0, 0.42, 13.5, 0x5e3c28, 0.012);
    b.cone(0, 5.4, 0, 3.2, 4.8, 0x264f33, 0.05);
    b.cone(0, 8.2, 0, 2.7, 4.6, 0x2c5c3b, 0.06);
    b.cone(0, 10.8, 0, 2.2, 4.4, 0x326843, 0.07);
    b.cone(0, 13.2, 0, 1.6, 4.0, 0x3b764d, 0.08);
    b.cone(0, 15.4, 0, 0.95, 3.2, 0x458558, 0.09);
   }
  },
  {
   id: 'bamboo', name: 'Moso Bambu Korusu', kind: 'tree', radius: 0.45,
   build(b) {
    const stalks = [[0, 0, 11.5, 0.04, 0.02], [0.65, 0.45, 10.2, -0.05, 0.06], [-0.55, 0.52, 9.6, 0.06, -0.05], [0.42, -0.62, 11.0, -0.04, -0.04], [-0.62, -0.45, 8.8, 0.05, 0.05]];
    for (const [sx, sz, h, rx, rz] of stalks) {
     b.trunk(sx, h * 0.5, sz, 0.12, h, 0x6ea644, 0.045, rx, rz);
     b.blob(sx + rz * h * 0.4, h * 0.88, sz - rx * h * 0.4, 1.45, 0.65, 1.45, 0x599438, 0.11);
     b.blob(sx + rz * h * 0.5, h * 0.98, sz - rx * h * 0.5, 1.1, 0.55, 1.1, 0x72b048, 0.12);
    }
   }
  },
  {
   id: 'momiji', name: 'Momiji (Kızıl Akçaağaç)', kind: 'tree', radius: 0.38,
   build(b) {
    b.trunk(0, 1.6, 0, 0.28, 3.4, 0x4f3e34, 0.015);
    b.trunk(0.75, 3.2, 0.3, 0.16, 2.2, 0x4f3e34, 0.02, 0.22, -0.42);
    b.trunk(-0.7, 3.1, -0.35, 0.16, 2.1, 0x4f3e34, 0.02, -0.25, 0.4);
    b.blob(0, 5.2, 0, 2.7, 1.15, 2.6, 0xc93524, 0.1);
    b.blob(1.8, 4.3, 0.9, 2.0, 0.9, 1.9, 0xe05a28, 0.11);
    b.blob(-1.7, 4.4, -0.8, 2.1, 0.9, 1.8, 0xb5241c, 0.11);
    b.blob(0.2, 6.1, 0.3, 1.7, 0.85, 1.6, 0xeb7830, 0.12);
   }
  },
  {
   id: 'kuro_matsu', name: 'Kuromatsu (Kıyı Çamı)', kind: 'tree', radius: 0.45,
   build(b) {
    b.trunk(0, 2.2, 0, 0.38, 4.6, 0x594234, 0.012, 0.08, -0.18);
    b.trunk(0.95, 4.8, 0.2, 0.26, 3.4, 0x594234, 0.018, -0.05, 0.22);
    b.blob(2.2, 4.2, 0.5, 2.4, 0.72, 2.1, 0x2c593c, 0.07);
    b.blob(-1.2, 5.6, -0.4, 2.5, 0.78, 2.2, 0x254f34, 0.08);
    b.blob(0.8, 6.9, 0.2, 2.9, 0.88, 2.5, 0x326644, 0.08);
   }
  },
  {
   id: 'ginkgo', name: 'Ginkgo (Şehir Ağacı)', kind: 'tree', radius: 0.35,
   build(b) {
    b.trunk(0, 2.4, 0, 0.28, 5.0, 0x6b5c4d, 0.015);
    b.blob(0, 5.2, 0, 2.1, 2.4, 2.1, 0xe5b82e, 0.08);
    b.blob(0, 7.6, 0, 1.65, 2.2, 1.65, 0xf2ca3c, 0.09);
    b.blob(0, 9.6, 0, 1.05, 1.5, 1.05, 0xffd954, 0.1);
   }
  },
  {
   id: 'azalea_shrub', name: '3B Açelya Çalısı', kind: 'shrub', radius: 0.2,
   build(b) {
    b.blob(0, 0.52, 0, 0.95, 0.62, 0.9, 0x3b7840, 0.14);
    b.blob(0.55, 0.42, 0.35, 0.65, 0.48, 0.62, 0x488c4a, 0.15);
    b.blob(-0.48, 0.44, -0.32, 0.62, 0.46, 0.58, 0x2f6835, 0.15);
    b.blob(0.25, 0.82, -0.1, 0.28, 0.22, 0.26, 0xf06292, 0.18);
    b.blob(-0.32, 0.72, 0.28, 0.24, 0.2, 0.24, 0xff8ab4, 0.18);
   }
  },
  {
   id: 'roadside_grass_3d', name: 'Gerçek 3B Çimen Kümesi', kind: 'grass', radius: 0,
   build(b) {
    // Her kümede 9 gerçek 3B kıvrık çimen bıçağı (farklı açı, boy ve eğim)
    for (let i = 0; i < 9; i++) {
     const a = (i * 2 * PI) / 9 + (i % 2) * 0.22;
     const dist = i === 0 ? 0 : 0.14 + (i % 3) * 0.11;
     const h = 0.42 + (i % 4) * 0.13;
     const w = 0.095 + (i % 2) * 0.03;
     const lean = 0.16 + (i % 3) * 0.11;
     b.blade(cos(a) * dist, sin(a) * dist, a, h, w, lean, 0x2c5a27, i % 3 === 0 ? 0x89b84c : 0x6da33e);
    }
   }
  }
 ];

 // 6 YOL KENARI 3B ÇEVRE ÖĞESİ (bariyer, sokak lambası, viraj aynası, otomat, kaya taşı, taş fener)
 const PROP_CATALOG = [
  {
   id: 'streetlamp', name: 'Japon Sokak Lambası',
   build(b) {
    b.trunk(0, 3.6, 0, 0.12, 7.2, 0x5c6975, 0);
    b.box(0.85, 7.1, 0, 1.9, 0.14, 0.16, 0x5c6975, 0, 0, 0, 0.12);
    b.box(1.65, 7.18, 0, 0.65, 0.16, 0.36, 0xffe4a0, 0, 1.0);
   }
  },
  {
   id: 'convex_mirror', name: 'Viraj Aynası',
   build(b) {
    b.trunk(0, 1.5, 0, 0.08, 3.0, 0xf2b738, 0);
    b.box(0, 3.05, 0.08, 0.88, 0.88, 0.12, 0xd8432e, 0);
    b.box(0, 3.05, 0.16, 0.72, 0.72, 0.06, 0xd8ecff, 0, 0.2);
   }
  },
  {
   id: 'vending_machine', name: 'İçecek Otomatı',
   build(b) {
    b.box(0, 1.05, 0, 1.15, 2.1, 0.78, 0xd83b2d, 0);
    b.box(0, 1.25, 0.41, 0.92, 1.15, 0.05, 0xe8fbff, 0, 1.0);
    b.box(0, 0.38, 0.41, 0.85, 0.32, 0.06, 0x26323d, 0);
   }
  },
  {
   id: 'guardrail', name: 'W-Profil Çelik Bariyer',
   build(b) {
    b.box(-1.6, 0.42, 0, 0.12, 0.86, 0.12, 0x8a959e, 0);
    b.box(1.6, 0.42, 0, 0.12, 0.86, 0.12, 0x8a959e, 0);
    b.box(0, 0.66, 0.08, 4.0, 0.32, 0.1, 0xdce2e6, 0);
    b.box(0, 0.66, 0.14, 0.22, 0.12, 0.04, 0xffaa34, 0, 0.8);
   }
  },
  {
   id: 'stone_3d', name: 'Yol Kenarı Kayası',
   build(b) {
    b.blob(0, 0.32, 0, 0.85, 0.55, 0.72, 0x7c8488, 0);
    b.blob(0.45, 0.22, 0.3, 0.45, 0.32, 0.42, 0x6b7378, 0);
   }
  },
  {
   id: 'stone_lantern', name: 'Toro Taş Feneri',
   build(b) {
    b.box(0, 0.35, 0, 0.95, 0.7, 0.95, 0x8a8e8c, 0);
    b.trunk(0, 1.15, 0, 0.24, 1.1, 0x929694, 0);
    b.box(0, 1.92, 0, 0.66, 0.54, 0.66, 0xffe08a, 0, 0.95);
    b.cone(0, 2.42, 0, 0.78, 0.52, 0x7c827e, 0);
   }
  }
 ];

 const geomCache = new Map();
 function getFloraGeometry(id) {
  if (!geomCache.has(id)) {
   const entry = FLORA_CATALOG.find(e => e.id === id) || PROP_CATALOG.find(e => e.id === id);
   const b = makeFloraBuilder();
   entry.build(b);
   geomCache.set(id, b.finish());
  }
  return geomCache.get(id);
 }

 // Rüzgâr salınımlı + mesafe LOD geçişli gerçek 3B bitki materyali
 function createWindFloraMaterial(clockUniform, fadeNear, fadeFar) {
  const T = root.THREE;
  const mat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
  mat.onBeforeCompile = shader => {
   shader.uniforms.uClock = clockUniform;
   shader.uniforms.uFadeNear = { value: fadeNear };
   shader.uniforms.uFadeFar = { value: fadeFar };
   shader.vertexShader =
    'attribute float aSway;\nuniform float uClock, uFadeNear, uFadeFar;\n' +
    shader.vertexShader.replace(
     '#include <begin_vertex>',
     `
     #include <begin_vertex>
     vec3 instOrigin = vec3(0.0);
     #ifdef USE_INSTANCING
      instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
     #endif
     float camDist = distance(cameraPosition, instOrigin);
     float lodScale = 1.0 - smoothstep(uFadeNear, uFadeFar, camDist);
     transformed *= lodScale;
     float gust = sin(uClock * 2.1 + instOrigin.x * 0.09 + instOrigin.z * 0.07)
                + 0.45 * cos(uClock * 3.7 + instOrigin.x * 0.21 - instOrigin.z * 0.17);
     transformed.x += aSway * gust * 0.16 * lodScale;
     transformed.z += aSway * gust * 0.11 * lodScale;
    `
    );
  };
  mat.customProgramCacheKey = () => `jp_wind_${fadeNear}_${fadeFar}`;
  return mat;
 }

 // Gece parlayan yol kenarı çevre öğesi materyali (sokak lambası, otomat, fener)
 function createPropMaterial(nightUniform) {
  const T = root.THREE;
  const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.18 });
  mat.onBeforeCompile = shader => {
   shader.uniforms.uNightGlow = nightUniform;
   shader.vertexShader =
    'attribute float aGlow;\nvarying float vGlow;\n' +
    shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
   shader.fragmentShader =
    'uniform float uNightGlow;\nvarying float vGlow;\n' +
    shader.fragmentShader.replace(
     '#include <emissivemap_fragment>',
     '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow * (0.2 + uNightGlow * 2.1);'
    );
  };
  return mat;
 }

 // Bölgeye özgü ağaç ve bitki tür dağılımı
 const DISTRICT_TREES = {
  port: ['kuro_matsu', 'ginkgo'],
  cbd: ['ginkgo', 'sakura'],
  shitamachi: ['sakura', 'ginkgo', 'momiji'],
  hillside: ['sakura', 'momiji', 'sugi', 'ginkgo'],
  shrine: ['bamboo', 'momiji', 'sugi', 'sakura'],
  touge: ['sugi', 'momiji', 'kuro_matsu', 'bamboo'],
  coast: ['kuro_matsu', 'sakura', 'sugi']
 };

 JP.flora = {
  CATALOG: FLORA_CATALOG,
  PROPS: PROP_CATALOG,
  DISTRICT_TREES,
  getGeometry: getFloraGeometry,
  createWindFloraMaterial,
  createPropMaterial
 };
})(window);


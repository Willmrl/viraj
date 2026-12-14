'use strict';
(function (root) {
 const VIRAJ = (root.VIRAJ = root.VIRAJ || {});

 function makeCanvasTexture(w, h, draw) {
  const T = root.THREE;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
 }

 // Aynı materyali paylaşan geometrileri tek BufferGeometry'de birleştirerek draw call sayısını düşürür.
 function mergeBufferGeometries(entries) {
  const T = root.THREE;
  const converted = [];
  let totalVerts = 0;

  for (let i = 0; i < entries.length; i++) {
   const { geom, matrix } = entries[i];
   const g = geom.index ? geom.toNonIndexed() : geom.clone();
   if (matrix) g.applyMatrix4(matrix);
   if (!g.attributes.normal) g.computeVertexNormals();
   totalVerts += g.attributes.position.count;
   converted.push(g);
   if (entries[i].dispose !== false) geom.dispose();
  }

  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  let offset = 0;
  for (let i = 0; i < converted.length; i++) {
   const g = converted[i];
   const pArr = g.attributes.position.array;
   const nArr = g.attributes.normal.array;
   pos.set(pArr, offset);
   norm.set(nArr, offset);
   offset += pArr.length;
   g.dispose();
  }

  const merged = new T.BufferGeometry();
  merged.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  merged.setAttribute('normal', new T.Float32BufferAttribute(norm, 3));
  return merged;
 }

 function buildCar(scene, renderer, profile) {
  const T = root.THREE;
  const V = T.Vector3;
  const { sin, cos, abs } = Math;
  const PI = Math.PI;
  const tau = 2 * PI;
  const { height } = VIRAJ.state;

  const car = new T.Group();
  scene.add(car);

  // Dinamik ortam yansıması (uyarlanabilir çözünürlük ve adım aralığı)
  const env = new T.WebGLCubeRenderTarget(profile.cubeSize, {
   generateMipmaps: true,
   minFilter: T.LinearMipmapLinearFilter
  });
  const probe = new T.CubeCamera(0.25, 1600, env);
  probe.position.set(-470, height(-470, 0) + 1.8, 0);
  probe.update(renderer, scene);

  let face = 0;
  let frameTick = 0;
  const lastProbe = probe.position.clone();

  function refreshReflection(p) {
   probe.position.set(p.x, p.y + 1.65, p.z);
   probe.updateMatrixWorld();
   car.visible = false;
   env.texture.generateMipmaps = true;
   probe.update(renderer, scene);
   car.visible = true;
   lastProbe.copy(p);
   face = 0;
  }

  function reflectScene(p) {
   frameTick++;
   if (profile.cubeInterval > 1 && frameTick % profile.cubeInterval !== 0) return;
   if (face === 0 && lastProbe.distanceToSquared(p) < profile.cubeDistSq) return;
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

  function finish(color, reflectivity, shine) {
   const mat = new T.MeshPhongMaterial({
    color,
    envMap: env.texture,
    reflectivity,
    combine: T.MixOperation,
    specular: 0x989898,
    shininess: shine === undefined ? 70 : shine,
    side: T.DoubleSide
   });
   mat.onBeforeCompile = shader => {
    shader.vertexShader =
     'varying vec3 localPos;\n' +
     shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nlocalPos=position;');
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
  const trim = finish(0x090d13, 0.045, 70);
  const alloy = finish(0x87919e, 0.55, 70);
  const rubber = new T.MeshLambertMaterial({ color: 0x111317 });
  const brake = new T.MeshBasicMaterial({ color: 0xff1834 });
  const led = new T.MeshBasicMaterial({ color: 0xffc2af });
  const tailDark = new T.MeshBasicMaterial({ color: 0x8d0016 });
  const headlight = new T.MeshBasicMaterial({ color: 0xe1fcff });
  const exhaustHole = new T.MeshBasicMaterial({ color: 0x040509 });

  enamel.emissive.setHex(0x721500);
  windowTint.specular.setHex(0x333b45);
  trim.specular.setHex(0x1b2227);

  // Statik araç parçalarını materyal bazında gruplayıp birleştir
  const buckets = new Map();
  function queuePart(geom, mat, matrix) {
   let list = buckets.get(mat);
   if (!list) {
    list = [];
    buckets.set(mat, list);
   }
   list.push({ geom, matrix });
  }

  function makeMat4(x, y, z, rx, ry, rz, sx, sy, sz) {
   const m = new T.Matrix4();
   const q = new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0));
   m.compose(new V(x || 0, y || 0, z || 0), q, new V(sx || 1, sy || 1, sz || 1));
   return m;
  }

  function body(rows, mat, n, bulge) {
   const exp = 2 / (n || 4);
   const b = bulge || 0;
   const points = [];
   const faces = [];
   const steps = 96;
   for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const [y, w, front, rear] = rows[rIdx];
    for (let k = 0; k < steps; k++) {
     const a = (tau * k) / steps;
     const f = v => Math.sign(v) * abs(v) ** exp;
     const z = (rear + front) / 2 + (rear - front) * 0.5 * f(cos(a));
     const x = w * f(sin(a)) * (1 + b * Math.exp(-((abs(z) - 1.41) ** 2) / 0.32));
     points.push(x, y, z);
    }
   }
   for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < steps; j++) {
     const a = i * steps + j;
     const bIdx = i * steps + ((j + 1) % steps);
     faces.push(a, bIdx, a + steps, bIdx, bIdx + steps, a + steps);
    }
   }
   const g = new T.BufferGeometry();
   g.setAttribute('position', new T.Float32BufferAttribute(points, 3));
   g.setIndex(faces);
   g.computeVertexNormals();
   queuePart(g, mat, null);
  }

  function line(points, r, mat) {
   const path = new T.CatmullRomCurve3(points.map(p => new V(p[0], p[1], p[2])));
   queuePart(new T.TubeGeometry(path, points.length * 4, r, 8, false), mat, null);
  }

  const unitSphere = new T.SphereGeometry(1, 24, 14);
  function oval(x, y, z, w, h, d, mat) {
   queuePart(unitSphere.clone(), mat, makeMat4(x, y, z, 0, 0, 0, w, h, d));
  }

  function tail(x, y) {
   return 2.223 - 0.38 * abs(x) ** 6 + 0.045 * (0.8 - y);
  }

  body([[0.14, 0.95, -2.24, 2.19], [0.18, 1, -2.26, 2.24], [0.28, 0.99, -2.21, 2.2], [0.52, 1, -2.15, 2.21]], trim, 5, 0.04);
  body(
   [
    [0.25, 0.981, -2.22, 2.14], [0.31, 0.997, -2.24, 2.21], [0.44, 1, -2.255, 2.25],
    [0.56, 0.99, -2.26, 2.26], [0.62, 0.993, -2.24, 2.225], [0.68, 1.01, -2.22, 2.193],
    [0.84, 1.018, -2.11, 2.175], [0.91, 1.013, -1.97, 2.205], [0.956, 0.99, -1.85, 2.16],
    [0.985, 0.94, -1.62, 1.995], [1, 0.84, -1.31, 1.85], [1.01, 0.61, -1, 1.65], [1.013, 0, 0.3, 0.3]
   ],
   enamel,
   5,
   0.065
  );
  body(
   [
    [0.956, 0.963, -1.36, 1.86], [1.04, 0.927, -1.22, 1.71], [1.21, 0.835, -0.89, 1.31],
    [1.335, 0.748, -0.58, 0.96], [1.394, 0.681, -0.398, 0.685], [1.411, 0.619, -0.28, 0.51]
   ],
   windowTint,
   3.35,
   0
  );
  body(
   [[1.357, 0.733, -0.517, 0.856], [1.396, 0.695, -0.43, 0.746], [1.431, 0.605, -0.338, 0.62], [1.449, 0.43, -0.22, 0.46], [1.456, 0, 0.1, 0.1]],
   enamel,
   3.4,
   0
  );

  // Arka panel
  const panel = [];
  const indices = [];
  for (let i = 0; i <= 80; i++) {
   const x = (i - 40) * 0.024;
   const e = (abs(x) / 0.96) ** 8;
   for (const y of [0.669 + 0.116 * e, 0.87 + 0.009 * e]) panel.push(x, y, tail(x, y));
   const a = i * 2;
   if (i) indices.push(a - 2, a, a - 1, a, a + 1, a - 1);
  }
  const fascia = new T.BufferGeometry();
  fascia.setAttribute('position', new T.Float32BufferAttribute(panel, 3));
  fascia.setIndex(indices);
  fascia.computeVertexNormals();
  queuePart(fascia, trim, null);

  for (const s of [-1, 1]) {
   const rail = (pts, r, m) => line(pts.map(([x, y, z]) => [s * x, y, z]), r, m);
   rail([[0.92, 0.961, -1.06], [0.843, 1.145, -0.85], [0.718, 1.33, -0.49], [0.644, 1.392, -0.29]], 0.032, enamel);
   rail([[0.608, 1.384, 0.58], [0.667, 1.325, 0.79], [0.77, 1.16, 1.14], [0.846, 1.014, 1.5], [0.884, 0.99, 1.76]], 0.084, enamel);
   rail([[0.907, 1, -0.63], [0.89, 1.05, -0.56], [1.085, 1.106, -0.52]], 0.027, trim);
   oval(1.105 * s, 1.112, -0.53, 0.147, 0.067, 0.126, enamel);
   oval(1.109 * s, 1.11, -0.477, 0.139, 0.056, 0.085, trim);
   rail([[0.958, 0.969, -1.66], [0.976, 0.978, -1.39], [0.927, 0.989, -0.82]], 0.015, trim);
   rail([[0.972, 0.971, 0.95], [0.991, 0.977, 1.36], [0.928, 0.98, 1.76], [0.77, 0.969, 2.01]], 0.025, enamel);
   rail([[0.997, 0.207, -1.05], [1.027, 0.19, 0], [1.034, 0.216, 1.1]], 0.046, trim);

   const light = (points, r, m, lift) => rail(points.map(([x, y]) => [x, y, tail(x, y) + lift]), r, m);
   const outline = [[0.07, 0.812], [0.39, 0.812], [0.69, 0.82], [0.91, 0.845], [0.849, 0.775], [0.74, 0.752], [0.45, 0.749]];
   light(outline, 0.034, tailDark, 0.012);
   light(outline, 0.021, brake, 0.037);
   light(outline.slice(0, 4), 0.0055, led, 0.058);
   for (let j = 0; j < 4; j++) {
    const x = 0.505 + j * 0.061;
    light([[x, 0.748], [x + 0.036, 0.81]], 0.009, brake, 0.033);
   }
   rail([[0.43, 0.75, -2.188], [0.709, 0.791, -2.13], [0.88, 0.819, -1.988]], 0.048, trim);
   rail([[0.43, 0.774, -2.222], [0.709, 0.819, -2.16], [0.88, 0.842, -2.025]], 0.018, headlight);
   oval(0.704 * s, 0.397, 2.155, 0.276, 0.143, 0.106, trim);

   for (const x of [0.607, 0.797]) {
    const z = 2.307 - (x - 0.607) * 0.22;
    queuePart(new T.CylinderGeometry(0.089, 0.093, 0.22, 24), trim, makeMat4(s * x, 0.364, z - 0.115, PI / 2, 0, 0));
    queuePart(new T.TorusGeometry(0.079, 0.009, 8, 24), alloy, makeMat4(s * x, 0.364, z));
    queuePart(new T.CircleGeometry(0.074, 24), exhaustHole, makeMat4(s * x, 0.364, z + 0.001));
   }

   for (const z of [-1.44, 1.43]) {
    const lip = [];
    for (let j = 0; j <= 20; j++) {
     const a = (PI * j) / 20;
     lip.push([1.015 + 0.071 * sin(a), 0.324 + 0.469 * sin(a), z + 0.426 * cos(a)]);
    }
    rail(lip, 0.036, enamel);
   }
  }

  line([[-0.912, 0.976, 1.946], [-0.75, 1.01, 2.09], [0, 1.016, 2.158], [0.75, 1.01, 2.09], [0.912, 0.976, 1.946]], 0.028, trim);
  line([[-0.22, 1.378, 0.839], [0, 1.384, 0.862], [0.22, 1.378, 0.839]], 0.012, brake);
  line([[-0.052, 0.809, 2.249], [0, 0.734, 2.251], [0.052, 0.809, 2.249]], 0.011, alloy);
  queuePart(new T.BoxGeometry(0.974, 0.22, 0.18), trim, makeMat4(0, 0.329, 2.196));
  for (let j = -3; j <= 3; j++) {
   queuePart(new T.BoxGeometry(0.025, 0.162, 0.33), trim, makeMat4(j * 0.143, 0.221, 2.151, -0.23, 0, 0));
  }
  unitSphere.dispose();

  for (const [mat, list] of buckets.entries()) {
   const merged = mergeBufferGeometries(list);
   car.add(new T.Mesh(merged, mat));
  }

  // Plaka
  const plateTex = makeCanvasTexture(512, 128, c => {
   c.fillStyle = '#10121a';
   c.fillRect(0, 0, 512, 128);
   c.fillStyle = '#eff2f4';
   c.fillRect(7, 7, 498, 114);
   c.fillStyle = '#094aaa';
   c.fillRect(7, 7, 51, 114);
   c.fillStyle = 'white';
   c.font = 'bold 24px Arial';
   c.fillText('TR', 15, 105);
   c.fillStyle = '#10161e';
   c.font = 'bold italic 88px Arial';
   c.textAlign = 'center';
   c.fillText('V İ R A J', 278, 97);
  });
  const plateMesh = new T.Mesh(new T.PlaneGeometry(0.525, 0.137), new T.MeshBasicMaterial({ map: plateTex }));
  plateMesh.position.set(0, 0.548, 2.274);
  car.add(plateMesh);

  // Temas gölgesi (asfaltta SDF gölgesiyle çakışmaması için dinamik opaklık, arazide sıkı footprint)
  const shadowTex = makeCanvasTexture(128, 128, c => {
   const g = c.createRadialGradient(64, 64, 15, 64, 64, 64);
   g.addColorStop(0, '#000e');
   g.addColorStop(0.55, '#000a');
   g.addColorStop(1, '#0000');
   c.fillStyle = g;
   c.fillRect(0, 0, 128, 128);
  });
  const contactShadowMat = new T.MeshBasicMaterial({
   map: shadowTex,
   transparent: true,
   opacity: 0.22,
   depthWrite: false
  });
  const contactShadow = new T.Mesh(new T.PlaneGeometry(2.8, 5.4), contactShadowMat);
  contactShadow.position.set(0.14, 0.032, -0.06);
  contactShadow.rotation.x = -PI / 2;
  car.add(contactShadow);

  // Paylaşımlı tekerlek geometrileri + ayrı direksiyon üst grubu (steerGroup) ve yuvarlanma alt grubu (spinGroup)
  const tireGeo = new T.CylinderGeometry(0.374, 0.374, 0.292, 40);
  tireGeo.rotateZ(PI / 2);
  const drumGeo = new T.CylinderGeometry(0.288, 0.288, 0.3, 32);
  drumGeo.rotateZ(PI / 2);

  function buildAlloyRimGeo(side) {
   const entries = [];
   for (const r of [0.29, 0.081]) {
    entries.push({
     geom: new T.TorusGeometry(r, 0.012, 8, 36),
     matrix: makeMat4(side * 0.158, 0, 0, 0, PI / 2, 0)
    });
   }
   for (let j = 0; j < 10; j++) {
    const a = (tau * j) / 10;
    entries.push({
     geom: new T.BoxGeometry(0.023, 0.22, 0.026),
     matrix: makeMat4(side * 0.16, 0.174 * cos(a), 0.174 * sin(a), a + 0.21, 0, 0)
    });
   }
   return mergeBufferGeometries(entries);
  }

  const leftRimGeo = buildAlloyRimGeo(-1);
  const rightRimGeo = buildAlloyRimGeo(1);

  const wheels = [];
  for (const s of [-1, 1]) {
   const rimGeo = s < 0 ? leftRimGeo : rightRimGeo;
   for (const z of [-1.44, 1.43]) {
    const steerGroup = new T.Group();
    steerGroup.position.set(s * 0.96, 0.374, z);
    const spinGroup = new T.Group();
    steerGroup.add(spinGroup);

    spinGroup.add(new T.Mesh(tireGeo, rubber));
    spinGroup.add(new T.Mesh(drumGeo, trim));
    spinGroup.add(new T.Mesh(rimGeo, alloy));
    car.add(steerGroup);

    wheels.push({ steerGroup, spinGroup, front: z < 0 });
   }
  }

  return {
   car,
   wheels,
   brake,
   contactShadowMat,
   reflectScene,
   refreshReflection
  };
 }

 VIRAJ.buildCar = buildCar;
})(window);


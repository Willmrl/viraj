'use strict';
(function (root) {
 const JP = (root.VIRAJ_JAPAN = root.VIRAJ_JAPAN || {});
 const { sin, cos, abs, max, min, hypot, floor, ceil } = Math;

 const CHUNK_SIZE = 256;
 const LOD0_RADIUS = 430;
 const LOD1_RADIUS = 1040;
 const LOD2_RADIUS = 1770;
 const EVICT_RADIUS = 1930;

 function chunkRng(cx, cz) {
  let s = (Math.imul(cx + 4096, 73856093) ^ Math.imul(cz + 4096, 19349663) ^ 0x5f3759df) >>> 0;
  if (s === 0) s = 1337;
  return function () {
   s ^= s << 13;
   s ^= s >>> 17;
   s ^= s << 5;
   return (s >>> 0) / 4294967296;
  };
 }

 // Bir chunk içindeki tüm bina / ağaç / prop örneklerini tek draw call'da birleştirir (position+normal+color+aGlow/aSway)
 function mergeInstancesToMesh(items, geoGetter, mat, castShadow, hasGlow, hasSway) {
  const T = root.THREE;
  if (!items.length) return null;
  let totalVerts = 0;
  const geos = [];
  for (let i = 0; i < items.length; i++) {
   const g = geoGetter(items[i].id);
   geos.push(g);
   totalVerts += g.attributes.position.count;
  }
  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const col = new Float32Array(totalVerts * 3);
  const glow = hasGlow ? new Float32Array(totalVerts) : null;
  const sway = hasSway ? new Float32Array(totalVerts) : null;
  const v = new T.Vector3();
  const n = new T.Vector3();
  const nMat = new T.Matrix3();
  let vOff = 0;

  for (let i = 0; i < items.length; i++) {
   const item = items[i];
   const g = geos[i];
   const pA = g.attributes.position.array;
   const nA = g.attributes.normal.array;
   const cA = g.attributes.color.array;
   const gA = hasGlow && g.attributes.aGlow ? g.attributes.aGlow.array : null;
   const sA = hasSway && g.attributes.aSway ? g.attributes.aSway.array : null;
   const count = g.attributes.position.count;
   const m = item.matrix;
   nMat.getNormalMatrix(m);
   const tr = item.tint ? item.tint.r : 1;
   const tg = item.tint ? item.tint.g : 1;
   const tb = item.tint ? item.tint.b : 1;

   for (let k = 0; k < count; k++) {
    const k3 = k * 3;
    const o3 = (vOff + k) * 3;
    v.set(pA[k3], pA[k3 + 1], pA[k3 + 2]).applyMatrix4(m);
    pos[o3] = v.x; pos[o3 + 1] = v.y; pos[o3 + 2] = v.z;
    n.set(nA[k3], nA[k3 + 1], nA[k3 + 2]).applyMatrix3(nMat).normalize();
    norm[o3] = n.x; norm[o3 + 1] = n.y; norm[o3 + 2] = n.z;
    col[o3] = cA[k3] * tr; col[o3 + 1] = cA[k3 + 1] * tg; col[o3 + 2] = cA[k3 + 2] * tb;
    if (glow) glow[vOff + k] = gA ? gA[k] : 0;
    if (sway) sway[vOff + k] = sA ? sA[k] : 0;
   }
   vOff += count;
  }

  const merged = new T.BufferGeometry();
  merged.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  merged.setAttribute('normal', new T.Float32BufferAttribute(norm, 3));
  merged.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  if (glow) merged.setAttribute('aGlow', new T.Float32BufferAttribute(glow, 1));
  if (sway) merged.setAttribute('aSway', new T.Float32BufferAttribute(sway, 1));
  merged.computeBoundingSphere();

  const mesh = new T.Mesh(merged, mat);
  mesh.castShadow = Boolean(castShadow);
  mesh.receiveShadow = true;
  return { mesh, geo: merged };
 }

 function createChunkStreamer({ scene, images, vehiclePose, roads, clockUniform, nightUniform, existingTerrainFn, isLowMem }) {
  const T = root.THREE;
  const V = T.Vector3;
  const { BOUNDS, japanTerrain, getDistrict, smooth } = JP.terrain;
  const { byDistrict, getGeometry: getBldgGeo, getLod1Geometry: getBldgLod1Geo, createBuildingMaterial } = JP.buildings;
  const { DISTRICT_TREES, getGeometry: getFloraGeo, createWindFloraMaterial, createPropMaterial } = JP.flora;

  const rootGroup = new T.Group();
  rootGroup.name = 'MinatoYamaWorld';
  scene.add(rootGroup);

  const terrainMat = new T.MeshLambertMaterial({ vertexColors: true, map: images.grass, side: T.DoubleSide });
  terrainMat.onBeforeCompile = shader => {
   shader.uniforms.rockTex = { value: images.rock };
   shader.vertexShader = 'varying vec3 landPos,landNorm;\n'+shader.vertexShader.replace(
    '#include <begin_vertex>', '#include <begin_vertex>\nlandPos=position; landNorm=normal;');
   shader.fragmentShader = 'uniform sampler2D rockTex; varying vec3 landPos,landNorm;\n'+shader.fragmentShader.replace(
    '#include <color_fragment>', `
     #include <color_fragment>
     vec3 slope=abs(normalize(landNorm));
     vec3 stone=mix(texture2D(rockTex,landPos.xy*.094).rgb,
       texture2D(rockTex,landPos.zy*.094).rgb,slope.x/(slope.x+slope.z+.001));
     float ridge=smoothstep(.055,.38,1.-slope.y);
     diffuseColor.rgb=mix(diffuseColor.rgb*1.56,stone*vec3(.89,.91,.95),ridge);
    `);
  };
  const roadMat = new T.MeshStandardMaterial({
   map: images.asphalt, normalMap: images.roadN, normalScale: new T.Vector2(.78,.78),
   roughness: .78, vertexColors: true, side: T.DoubleSide
  });
  // UV metre cinsinden. R kavşak maskesi, G yol yarı genişliği, B viraj uyarısı.
  roadMat.onBeforeCompile = shader => {
   shader.uniforms.vehiclePose={value:vehiclePose};
   shader.vertexShader='varying vec2 groundXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\ngroundXZ=position.xz;');
   shader.fragmentShader='varying vec2 groundXZ;uniform vec4 vehiclePose;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
    vec2 m=vMapUv/.135;
    float x=abs(m.x), w=vColor.g, turn=vColor.b;
    float aa=clamp(.66*fwidth(m.x),.006,.18);
    float grit=diffuseColor.r;
    float lane=w>7. ? abs(x-w*.5) : x;
    float groove=1.-smoothstep(.0,.48,abs(abs(lane-w*.24)-.84));
    vec3 asphalt=clamp((diffuseColor.rgb-.068)*2.5+.068,.015,.23);
    asphalt*=vec3(.93,1.,1.09)*(.66+grit*5.)*(1.-.23*groove);
    float dash=1.-smoothstep(3.85,4.,mod(m.y,10.));
    float edge=1.-smoothstep(.079-aa,.079+aa,abs(x-w+.46));
    float centre=1.-smoothstep(.082-aa,.082+aa,x);
    float divider=w>7. ? (1.-smoothstep(.075-aa,.075+aa,lane))*dash : 0.;
    float grip=smoothstep(.60,.95,turn)*(1.-smoothstep(.55,.74,mod(m.y,3.5)))*
     (1.-smoothstep(w-.94,w-.64,x))*(1.-smoothstep(.4,2.,fwidth(m.y)));
    asphalt=mix(asphalt,asphalt*vec3(2.2,.68,.54),grip);
    asphalt=mix(asphalt,asphalt*1.75+.03,smoothstep(w-.32,w-.25,x));
    float paint=vColor.r*clamp(.45+grit*7.,.35,1.);
    vec3 white=vec3(.70,.70,.63), gold=vec3(.98,.41,.035);
    vec3 line = w>5.2 && w<7. ? white*dash : gold;
    vec2 local=mat2(vehiclePose.w,vehiclePose.z,-vehiclePose.z,vehiclePose.w)*(groundXZ-vehiclePose.xy);
    float shadow=1.-smoothstep(.08,.96,length(max(abs(local)-vec2(.83,2.08),0.)));
    diffuseColor.rgb=(asphalt+paint*(white*(edge+divider)+line*centre))*(1.-shadow*.64);
   `);
  };
  const fittingMat = new T.MeshLambertMaterial({vertexColors:true, side:T.DoubleSide});
  const pineMat = new T.MeshLambertMaterial({map:images.pines, vertexColors:true, alphaTest:.42, side:T.DoubleSide});
  pineMat.onBeforeCompile=shader=>{
   shader.vertexShader=shader.vertexShader.replace('#include <defaultnormal_vertex>',
    '#include <defaultnormal_vertex>\ntransformedNormal=normalMatrix*vec3(0.,1.,0.);');
   shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',
    '#include <normal_fragment_maps>\nnormal*=faceDirection;');
  };
  const buildingMat = createBuildingMaterial(nightUniform);
  // Birleştirilmiş ağaçlarda rüzgâr salınımı (dünya koordinatlı)
  const treeMat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
  treeMat.onBeforeCompile = shader => {
   shader.uniforms.uClock = clockUniform;
   shader.vertexShader =
    'attribute float aSway;\nuniform float uClock;\n' +
    shader.vertexShader.replace(
     '#include <begin_vertex>',
     `
     #include <begin_vertex>
     float gust = sin(uClock * 1.8 + position.x * 0.06 + position.z * 0.05);
     transformed.x += aSway * gust * 0.14;
     transformed.z += aSway * gust * 0.09;
    `
    );
  };
  const grassMat = createWindFloraMaterial(clockUniform, 56, 114);
  const propMat = createPropMaterial(nightUniform);

  const DISTRICT_TINTS = {
   port: [0xf4f6f8, 0xe8eff2, 0xf2ece4, 0xdde8f0],
   cbd: [0xf5f8fc, 0xe6eff8, 0xf2f0eb, 0xdce6f0, 0xebf4f8],
   shitamachi: [0xf8f0e4, 0xeee4d6, 0xf4e8dc, 0xe6dfd6],
   hillside: [0xf8f6f0, 0xeeeae0, 0xf2e8de, 0xe8efe8],
   shrine: [0xf6efe6, 0xede6dc, 0xf2e4d8],
   touge: [0xf0eee8, 0xe6eae4, 0xeee8dc],
   coast: [0xf5f2ec, 0xe8eef0, 0xf2ebe0]
  };

  // ================= 1. 3 KUZEY KÖRFEZ BAĞLANTISI & SHİNKANSEN VİYADÜĞÜ =================
  const staticGroup = new T.Group();
  rootGroup.add(staticGroup);

  function buildBayLinks() {
   const deckPos = [], deckCol = [], deckUv = [];
   const strPos = [], strCol = [];
   const glowPos = [], glowCol = [];
   const tmpC = new T.Color();
   const unitBox = new T.BoxGeometry(1, 1, 1);

   function pushBox(arrP, arrC, x, y, z, w, h, d, hex, slope=0) {
    const a = unitBox.attributes.position, idx = unitBox.index;
    const cnt = idx ? idx.count : a.count;
    tmpC.setHex(hex);
    for (let i = 0; i < cnt; i++) {
     const k = idx ? idx.getX(i) : i;
     arrP.push(x + a.getX(k) * w, y + a.getY(k)*h + a.getZ(k)*d*slope, z + a.getZ(k)*d);
     arrC.push(tmpC.r, tmpC.g, tmpC.b);
    }
   }
   function pushQuad(arrP, arrC, arrUv, p0, p1, p2, p3, hex, u0, v0, u1, v1) {
    tmpC.setHex(hex);
    for (const p of [p0, p1, p2, p0, p2, p3]) {
     arrP.push(p[0], p[1], p[2]);
     arrC.push(tmpC.r, tmpC.g, tmpC.b);
    }
    if (arrUv) arrUv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
   }

   for (const lk of roads.BAY_LINKS) {
    const zS = lk.zSouth, zN = lk.zNorth, x0 = lk.x;
    const step = 12;
    for (let z = zS; z > zN; z -= step) {
     const zb = max(zN, z - step);
     const y0 = roads.bayLinkHeight(lk, z, existingTerrainFn);
     const y1 = roads.bayLinkHeight(lk, zb, existingTerrainFn);
     const endPoint=(dir,zz)=>[x0+dir*10.4,roads.queryBayLink(x0+dir*10.4,zz,existingTerrainFn).y+.04,zz];
     pushQuad(deckPos,deckCol,deckUv,endPoint(-1,z),endPoint(1,z),endPoint(1,zb),endPoint(-1,zb),0xffffff,-10.4,z,10.4,zb);
     for(let k=deckCol.length-18;k<deckCol.length;k+=3) {
      deckCol[k]=smooth(min(zS-z,zb-zN)/15);
      deckCol[k+1]=10.4;
      deckCol[k+2]=0;
     }
     const zm = (z + zb) * 0.5, ym = (y0 + y1) * 0.5;
     const grade=(y0-y1)/(z-zb), depth=z-zb+.04;
     const beam=(x,y,w,h,col)=>pushBox(strPos,strCol,x0+x,ym+y,zm,w,h,depth,col,grade);
     if(zm<zS-15 && zm>zN+15) beam(0,.45,.85,.9,0x9aa6b0);
     for (const s of [-1,1]) beam(s*10.7,.35,.8,2.2,0x7e8d99);
     beam(0,-1.45,21.4,1.5,0x3b4d5e);
     if (lk.tunnel) {
      const tMid=(zS-zm)/(zS-zN);
      if(tMid>.14 && tMid<.86) {
       beam(0,8.3,22.8,1,0x39485b);
       for (const s of [-1,1]) {
        beam(s*10.7,4.4,.8,8.2,0x647484);
        pushBox(glowPos,glowCol,x0+s*10.26,ym+1.55,zm,.14,.14,depth,0x5cf0f5,grade);
        if(Math.round((zS-z)/step)%2===0) pushBox(glowPos,glowCol,x0+s*5.8,ym+7.7,zm,.9,.16,4.5,0xfff0c2,grade);
       }
      }
     } else if (Math.abs(Math.round(zm)) % 48 < step) {
      pushBox(strPos, strCol, x0, ym + 4.2, zm, 0.24, 7.6, 0.24, 0x384654);
      pushBox(glowPos, glowCol, x0, ym + 7.9, zm, 3.6, 0.22, 0.32, 0xffe6aa);
     }
    }

    if (!lk.tunnel) {
     const span = zS - zN;
     for (const frac of [0.32, 0.68]) {
      const tz = zS - span * frac;
      const ty = roads.bayLinkHeight(lk, tz, existingTerrainFn);
      const topY = ty + 78;
      for (const s of [-1, 1]) {
       pushBox(strPos, strCol, x0 + s * 11.4, (topY - 12) * 0.5, tz, 3.6, topY + 12, 5.2, 0xe4e9ed);
       pushBox(strPos, strCol, x0 + s * 11.4, topY - 4, tz, 4.2, 7.5, 5.8, lk.accent);
       pushBox(glowPos, glowCol, x0 + s * 11.4, topY + 2.5, tz, 1.1, 1.1, 1.1, 0xff3224);
      }
      pushBox(strPos, strCol, x0, topY - 10, tz, 24, 4.2, 4.4, lk.accent);
      pushBox(strPos, strCol, x0, ty + 22, tz, 24, 3.4, 3.8, 0xcad3da);
      for (let k = 1; k <= 7; k++) {
       for (const dir of [-1, 1]) {
        const dz = dir * k * 28, cz = tz + dz;
        if (cz > zS - 30 || cz < zN + 30) continue;
        const cy = roads.bayLinkHeight(lk, cz, existingTerrainFn) + 1.2;
        const ay = topY - 6 - k * 2.5;
        for(const side of [-1,1]) {
         pushBox(strPos,strCol,x0+side*11.2,(ay+cy)/2,(cz+tz)/2,.25,.34,abs(dz),lk.accent,(cy-ay)/dz);
        }
       }
      }
     }
    } else {
     for (const frac of [0.14, 0.86]) {
      const pz = zS - (zS - zN) * frac;
      const py = roads.bayLinkHeight(lk, pz, existingTerrainFn);
      pushBox(strPos, strCol, x0, py + 8.9, pz, 24, 2.2, 4.5, 0x26b5c4);
      pushBox(glowPos, glowCol, x0, py + 8.9, pz + (frac < 0.5 ? 2.4 : -2.4), 16, 0.8, 0.2, 0x62f5ff);
     }
    }
   }

   function addBaked(pArr, cArr, uArr, mat, cast) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pArr, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(cArr, 3));
    if (uArr) g.setAttribute('uv', new T.Float32BufferAttribute(uArr, 2));
    g.computeVertexNormals();
    const m = new T.Mesh(g, mat);
    m.receiveShadow = true;
    m.castShadow = Boolean(cast);
    staticGroup.add(m);
   }
   addBaked(deckPos, deckCol, deckUv, roadMat, false);
   addBaked(strPos, strCol, null, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), true);
   addBaked(glowPos, glowCol, null, new T.MeshBasicMaterial({ vertexColors: true }), false);

   const railPts = roads.railSpline.getSpacedPoints(640);
   const rPos = [], rCol = [];
   for (let i = 0; i < railPts.length - 1; i++) {
    const a = railPts[i], b = railPts[i + 1];
    const d = b.clone().sub(a), len = d.length();
    const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5, mz = (a.z + b.z) * 0.5;
    const dx = d.x / len, dz = d.z / len;
    const nx = -dz * 4.4, nz = dx * 4.4;
    pushQuad(rPos, rCol, null, [a.x - nx, a.y, a.z - nz], [a.x + nx, a.y, a.z + nz], [b.x + nx, b.y, b.z + nz], [b.x - nx, b.y, b.z - nz], 0xd2dadf);
    for(const side of [-1,1]){
     const x=nx*side,z=nz*side;
     pushQuad(rPos,rCol,null,[a.x+x,a.y+.58,a.z+z],[b.x+x,b.y+.58,b.z+z],[b.x+x,b.y-1.3,b.z+z],[a.x+x,a.y-1.3,a.z+z],0x90989e);
    }
    if (i % 2 === 0 && roads.nearestJapanRoad(mx,mz,12).d>11 && !roads.queryBayLink(mx,mz,existingTerrainFn)) {
     const gy = japanTerrain(mx, mz);
     const ph = max(4, my - gy + 2);
     pushBox(rPos, rCol, mx, my - ph * 0.5, mz, 2.4, ph, 2.4, 0x9aa4ad);
    }
   }
   addBaked(rPos, rCol, null, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), false);
   unitBox.dispose();
  }
  buildBayLinks();

  // Hareketli Shinkansen Hızlı Treni (5 vagon)
  const trainGroup = new T.Group();
  const trainWhite = new T.MeshStandardMaterial({ color: 0xf4f7fa, roughness: 0.25, metalness: 0.2 });
  const trainBlue = new T.MeshBasicMaterial({ color: 0x1664c0 });
  const trainWin = new T.MeshBasicMaterial({ color: 0xffe49c });
  const cars = [];
  for (let i = 0; i < 5; i++) {
   const g = new T.Group();
   const body = new T.Mesh(new T.BoxGeometry(3.2, 3.0, 17.5), trainWhite);
   body.position.y = 2.0;
   const stripe = new T.Mesh(new T.BoxGeometry(3.28, 0.55, 17.55), trainBlue);
   stripe.position.y = 1.65;
   const win = new T.Mesh(new T.BoxGeometry(3.26, 0.72, 15.2), trainWin);
   win.position.y = 2.55;
   g.add(body, stripe, win);
   trainGroup.add(g);
   cars.push(g);
  }
  rootGroup.add(trainGroup);
  let trainT = 0.2;
  const tmpPt = new V(), tmpTan = new V();

  function updateTrain(dt) {
   trainT = (trainT + dt * 0.0085) % 1;
   for (let i = 0; i < cars.length; i++) {
    const u = (trainT - i * 18.2 / roads.railSpline.getLength() + 1) % 1;
    roads.railSpline.getPointAt(u, tmpPt);
    roads.railSpline.getTangentAt(u, tmpTan);
    cars[i].position.copy(tmpPt);
    cars[i].rotation.y = Math.atan2(tmpTan.x, tmpTan.z);
   }
  }

  // ================= 2. 256m CHUNK STREAMING & LOD0 / LOD1 / LOD2 =================
  const activeChunks = new Map();
  const chunkObstacles = new Map();
  const tmpQ = new T.Quaternion();
  const tmpEuler = new T.Euler();
  const tmpPos = new V();
  const tmpScale = new V();
  const tmpColor = new T.Color();

  function chunkHasLand(cx, cz) {
   const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
   if (x0 + CHUNK_SIZE < BOUNDS.minX - 100 || x0 > BOUNDS.maxX + 100 || z0 + CHUNK_SIZE < BOUNDS.minZ - 100 || z0 > BOUNDS.maxZ + 100) {
    return false;
   }
   for (let dx = 0; dx <= CHUNK_SIZE; dx += 64) {
    for (let dz = 0; dz <= CHUNK_SIZE; dz += 64) {
     if (japanTerrain(x0 + dx, z0 + dz) > -5.5) return true;
    }
   }
   return roads.chunkRoads.has(cx + ',' + cz);
  }

  function buildChunkTerrainMesh(x0, z0, step) {
   const cells = CHUNK_SIZE / step;
   const verts = [], cols = [], uvs = [], idx = [];
   const row = cells + 1;
   for (let iz = 0; iz <= cells; iz++) {
    const z = z0 + iz * step;
    for (let ix = 0; ix <= cells; ix++) {
     const x = x0 + ix * step;
     const h = japanTerrain(x, z);
     const tunnel=roads.BAY_LINKS[2];
     const bore=abs(x-tunnel.x)<=14 && z>tunnel.zNorth && z<tunnel.zSouth;
     const ground=bore ? min(h,roads.bayLinkHeight(tunnel,z,existingTerrainFn)-.37) : h;
     verts.push(x, ground - 0.14, z);
     uvs.push(x / 6.5, z / 6.5);
     const d = getDistrict(x, z, h);
     tmpColor.setHex(d ? d.groundHex : 0x8ea088);
     if (h > 140) tmpColor.lerp(new T.Color(0x647858), smooth((h - 140) / 110));
     else if (h < 1.5) tmpColor.lerp(new T.Color(0xb8aa8c), smooth((1.5 - h) / 6));
     const v = 0.92 + 0.08 * sin(x * 0.03) * cos(z * 0.03);
     cols.push(tmpColor.r * v, tmpColor.g * v, tmpColor.b * v);
    }
   }
   for (let iz = 0; iz < cells; iz++) {
    for (let ix = 0; ix < cells; ix++) {
     const a = iz * row + ix, b = a + 1, c = a + row, d = c + 1;
     idx.push(a, c, b, b, c, d);
    }
   }
   const g = new T.BufferGeometry();
   g.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
   g.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
   g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
   g.setIndex(idx);
   g.computeVertexNormals();
   const m = new T.Mesh(g, terrainMat);
   m.receiveShadow = true;
   return { mesh: m, geo: g };
  }

  function buildChunkRoads(cx,cz,segs,lod) {
   const pos=[],col=[],uv=[], trim=[],colors=[], out=[];
   const tint=new T.Color();
   function quad(a,b,c,d,hex) {
    tint.setHex(hex);
    for(const p of [a,b,c,a,c,d]) {
     trim.push(...p);
     colors.push(tint.r,tint.g,tint.b);
    }
   }
   for (const s of segs) {
    const mx=(s.ax+s.bx)*.5, mz=(s.az+s.bz)*.5;
    if(floor(mx/256)!==cx || floor(mz/256)!==cz) continue;
    const w=s.route.halfW;
    const bridge=JP.terrain.landMask(mx,mz)<.98;
    const rural=s.route.type==='touge'||s.route.type==='scenic';
    const turn=smooth((abs(s.bank)-.012)/.027);
    const clear=min(s.junction,s.nextJunction)>w+7;
    function edge(end,offset,lift=0) {
     const x=end ? s.bx-offset*s.dbz : s.ax-offset*s.daz;
     const z=end ? s.bz+offset*s.dbx : s.az+offset*s.dax;
     const nr={seg:s,x:end?s.bx:s.ax,z:end?s.bz:s.az};
     const y=min(s.junction,s.nextJunction)<18
      ? roads.japanHeightAt(x,z,existingTerrainFn) : roads.pavement(nr,x,z);
     return [x,y+.014+lift,z];
    }
    // Aynı enkesiti lastikler ve kaplama için kullan. Ortadaki ek dikiş
    // dar virajlarda üçgenlerin tekerleklerin altından yükselmesini önler.
    const a=[edge(false,-w),edge(false,0),edge(false,w)];
    const b=[edge(true,-w),edge(true,0),edge(true,w)];
    for(let j=0;j<2;j++) {
     for(const key of [j,j+1,j+4,j,j+4,j+3]) {
      const end=key>=3,k=key%3;
      pos.push(...(end?b:a)[k]);
      const junction=end?s.nextJunction:s.junction;
      col.push(smooth((junction-7)/5),w,turn);
      uv.push((k-1)*w,s.start+(end?s.route.length/(s.route.pts.length-1):0));
     }
    }
    for (const side of [-1,1]) {
     const u=w*side;
     const p=(e,h,dx=0)=>edge(e,u+side*dx,h);
     quad(p(false,0),p(true,0),p(true,bridge?-1.15:-.46),p(false,bridge?-1.15:-.46),0x687077);
     if(!clear) continue;
     if(!rural && !bridge && s.route.type!=='expressway') {
      // Kentsel drenaj oluğu ve kaldırım.
      quad(p(false,0),p(true,0),p(true,.10,.13),p(false,.10,.13),0xc7c8c1);
      quad(p(false,.1,.13),p(true,.1,.13),p(true,.09,2),p(false,.09,2),0x9d9c95);
      quad(p(false,.09,2),p(true,.09,2),p(true,-.7,2),p(false,-.7,2),0x73746e);
     }
     const outside=side*s.bank<0;
     if(!(bridge || s.route.type==='expressway' || (rural && (s.level>100 || outside)))) continue;
     const h=bridge ? .94 : .79;
     quad(p(false,h,.29),p(true,h,.29),p(true,h-.27,.29),p(false,h-.27,.29),0xb5c0c4);
     quad(p(false,h,.29),p(true,h,.29),p(true,h+.04,.45),p(false,h+.04,.45),0xe2e5df);
     if(lod===0) {
      const post=(dx,y)=>[s.ax-s.daz*(u+side*.4)+s.dax*dx,a[side+1][1]+y,s.az+s.dax*(u+side*.4)+s.daz*dx];
      quad(post(-.085,-.3),post(.085,-.3),post(.085,h),post(-.085,h),0x717e83);
      if(s.index%2===0) quad(post(-.07,h),post(.07,h),post(.07,h+.15),post(-.07,h+.15),0xffaa28);
      if(rural && outside && turn>.48 && s.index%5===0) {
       // Her iki yönden görülen reflektörlü viraj levhası.
       const sign=(x,y,d=.85)=>[s.ax-s.daz*side*(w+.94-x)+s.dax*(d-.85),
        a[side+1][1]+y,s.az+s.dax*side*(w+.94-x)+s.daz*(d-.85)];
       quad(sign(-.05,-.24),sign(.05,-.24),sign(.05,2),sign(-.05,2),0x686e72);
       quad(sign(-.61,1.32),sign(.61,1.32),sign(.61,2.19),sign(-.61,2.19),0xffb620);
       for(const d of [.825,.875]) {
        quad(sign(-.45,1.39,d),sign(-.04,1.39,d),sign(.43,1.75,d),sign(.02,1.75,d),0x212425);
        quad(sign(.02,1.75,d),sign(.43,1.75,d),sign(-.04,2.12,d),sign(-.45,2.12,d),0x212425);
       }
      }
     }
    }
    if(bridge) {
     const bot=s.level-japanTerrain(mx,mz)+2;
     quad(edge(false,-w,-1.15),edge(true,-w,-1.15),edge(true,w,-1.15),edge(false,w,-1.15),0x495566);
     if(s.index%7===0 && bot>2) {
      const pier=(x,z,y)=>[mx+x,s.level-y,mz+z];
      const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
      for(let k=0;k<4;k++){
       const c=corners[k],d=corners[(k+1)%4];
       quad(pier(...c,.9),pier(...d,.9),pier(...d,bot),pier(...c,bot),0x89949a);
      }
     }
    }
   }
   function add(verts,cols,tex,mat) {
    if(!verts.length) return;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(verts,3));
    g.setAttribute('color',new T.Float32BufferAttribute(cols,3));
    if(tex) g.setAttribute('uv',new T.Float32BufferAttribute(tex,2));
    g.computeVertexNormals();
    const mesh=new T.Mesh(g,mat);
    mesh.receiveShadow=true;
    out.push({mesh,geo:g});
   }
   add(pos,col,uv,roadMat);
   add(trim,colors,null,fittingMat);
   return out;
  }

  function addInstanced(group, mapOfLists, geoGetter, mat) {
   for (const [id, list] of mapOfLists.entries()) {
    if (!list.length) continue;
    const im = new T.InstancedMesh(geoGetter(id), mat, list.length);
    im.receiveShadow = true;
    for (let i = 0; i < list.length; i++) {
     im.setMatrixAt(i, list[i].matrix);
     if (list[i].color) im.setColorAt(i, list[i].color);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
   }
  }

  function buildChunk(cx, cz, lod) {
   const k = cx + ',' + cz;
   const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
   const rng = chunkRng(cx, cz);
   const group = new T.Group();
   const disposedGeos = [];
   const obs = [];

   const tStep = lod === 0 ? (roads.chunkRoads.has(k) || (cx===1 && cz>=-7) ? 4 : 8) : lod === 1 ? 16 : 32;
   const tRes = buildChunkTerrainMesh(x0, z0, tStep);
   group.add(tRes.mesh);
   disposedGeos.push(tRes.geo);

   const segs = roads.chunkRoads.get(k);
   if (lod <= 1 && segs) {
    for (const r of buildChunkRoads(cx, cz, segs, lod)) {
     group.add(r.mesh);
     disposedGeos.push(r.geo);
    }
   }

   function localOverlap(x, z, r) {
    for (let i = 0; i < obs.length; i++) {
     const o = obs[i], sum = r + o.r + 1.2;
     const dx = x - o.p.x, dz = z - o.p.z;
     if (dx * dx + dz * dz < sum * sum) return true;
    }
    return false;
   }

   function makeMatrix(x, y, z, ry, sx, sy, sz) {
    tmpEuler.set(0, ry, 0);
    tmpQ.setFromEuler(tmpEuler);
    tmpPos.set(x, y, z);
    tmpScale.set(sx, sy, sz);
    return new T.Matrix4().compose(tmpPos, tmpQ, tmpScale);
   }

   // 1. Binalar (tüm chunk binaları 1 TEK draw call'da birleştirilir!)
   const bldgItems = [];
   const bldgAttempts = lod === 2 ? 6 : 38;
   for (let i = 0; i < bldgAttempts; i++) {
    let bx = x0 + 14 + rng() * (CHUNK_SIZE - 28);
    let bz = z0 + 14 + rng() * (CHUNK_SIZE - 28);
    // Cepheleri yol doğrultusuna hizala, merkezde sıra halinde parseller kur.
    if (segs && segs.length && i<24) {
     const s=segs[floor((i+.5)/24*segs.length)];
     const lat=(s.route.halfW+19+rng()*6)*(i%2?1:-1);
     bx=s.ax-s.dz*lat; bz=s.az+s.dx*lat;
     if(bx<x0+10||bx>x0+246||bz<z0+10||bz>z0+246) continue;
    }
    const bh = japanTerrain(bx, bz);
    if (bh < 2.2) continue;
    const distInfo = getDistrict(bx, bz,bh);
    if (!distInfo) continue;

    if (distInfo.id === 'touge' && (rng() > .038 || i<24)) continue;
    if (roads.queryBayLink(bx,bz,existingTerrainFn)) continue;
    if (roads.BAY_LINKS.some(l=>abs(bx-l.x)<36 && bz>l.zNorth-24)) continue;
    if (abs(japanTerrain(bx+8,bz)-japanTerrain(bx-8,bz))>3 ||
        abs(japanTerrain(bx,bz+8)-japanTerrain(bx,bz-8))>3) continue;
    if (distInfo.id === 'shrine' && rng() > 0.16) continue;
    if (distInfo.id === 'coast' && rng() > 0.55) continue;

    const pool = byDistrict.get(distInfo.id);
    if (!pool || !pool.length) continue;
    let model=pool[floor(rng()*pool.length)];
    // Tekil kuleyi mahalle boyunca kopyalamadan merkezde bir simge olarak tut.
    if(model.id==='cbd_broadcast_spire' && (cx!==1 || cz!==-13 || bldgItems.some(b=>b.id===model.id))) {
     model=pool[floor(rng()*(pool.length-1))];
    }
    if(roads.besideRail(bx,bz,model.radius*1.24+8)) continue;
    if (lod === 2 && model.height < 22) continue;

    const nr = roads.nearestJapanRoad(bx, bz);
    const minRoadClr = model.radius * 1.2 + (nr.seg ? nr.seg.route.halfW + 4.5 : 10);
    if (nr.d < minRoadClr) continue;
    if (localOverlap(bx, bz, model.radius)) continue;

    const rotY = nr.seg && nr.d < 55 ? Math.atan2(nr.seg.dx, nr.seg.dz) + (nr.seg.dx*(bz-nr.z)-nr.seg.dz*(bx-nr.x)>0 ? Math.PI/2 : -Math.PI/2) : rng() * Math.PI * 2;
    const scXZ = 0.88 + rng() * 0.28;
    const scY = distInfo.id === 'cbd' ? 0.85 + rng() * 0.45 : 0.9 + rng() * 0.24;
    const tints = DISTRICT_TINTS[distInfo.id] || [0xffffff];
    const tint = new T.Color(tints[floor(rng() * tints.length)]);

    bldgItems.push({ id: model.id, matrix: makeMatrix(bx, bh - 0.85, bz, rotY, scXZ, scY, scXZ), tint });
    obs.push({ p: new V(bx, bh, bz), r: model.radius * scXZ * 0.82, kind: 'building' });
   }

   const bldgMerged = mergeInstancesToMesh(bldgItems, lod === 0 ? getBldgGeo : getBldgLod1Geo, buildingMat, lod === 0, true, false);
   if (bldgMerged) {
    group.add(bldgMerged.mesh);
    disposedGeos.push(bldgMerged.geo);
   }

   // 2. Bölgesel 3B Ağaçlar (tüm chunk ağaçları 1 TEK draw call'da birleştirilir!)
   if (lod <= 1) {
    const treeItems = [];
    const treeAttempts = lod === 0 ? (isLowMem ? 32 : 48) : 18;
    for (let i = 0; i < treeAttempts; i++) {
     const tx = x0 + 6 + rng() * (CHUNK_SIZE - 12);
     const tz = z0 + 6 + rng() * (CHUNK_SIZE - 12);
     if(roads.BAY_LINKS.some(l=>abs(tx-l.x)<16 && tz>l.zNorth-8)) continue;
     const th = japanTerrain(tx, tz);
     if (th < 1.2 || roads.besideRail(tx,tz,8)) continue;
     const distInfo = getDistrict(tx, tz, th);
     if (!distInfo) continue;

     if ((distInfo.id === 'port' || distInfo.id === 'cbd') && rng() > 0.35) continue;
     const nr = roads.nearestJapanRoad(tx, tz);
     if (nr.d < (nr.seg ? nr.seg.route.halfW + 3.2 : 8)) continue;
     if (localOverlap(tx, tz, 1.8)) continue;

     const tPool = DISTRICT_TREES[distInfo.id] || ['sugi', 'sakura'];
     const tId = tPool[floor(rng() * tPool.length)];
     const sc = 0.8 + rng() * 0.65;
     const tint = new T.Color(tId === 'sakura' ? 0xffeef4 : tId === 'momiji' ? (rng() > 0.5 ? 0xffd2b8 : 0xffb8a8) : 0xffffff);
     treeItems.push({ id: tId, matrix: makeMatrix(tx, th - 0.25, tz, rng() * Math.PI * 2, sc, sc * (0.9 + rng() * 0.28), sc), tint });
     if (lod === 0) obs.push({ p: new V(tx, th, tz), r: 0.45 * sc, kind: 'tree' });
    }
    const treeMerged = mergeInstancesToMesh(treeItems, getFloraGeo, treeMat, lod === 0, false, true);
    if (treeMerged) {
     group.add(treeMerged.mesh);
     disposedGeos.push(treeMerged.geo);
    }
   }

   // 3. YAKIN PLAN (LOD0): GPU-instanced 3B rüzgârlı çimen + 3B açelya çalısı + birleştirilmiş yol kenarı 3B çevre öğeleri!
   // Sık orman dokusu için düşük maliyetli, çapraz çam kümeleri. Yol
   // kenarındaki ağaçlar ile aynı açıklıkları ve çarpışma alanını kullanır.
   if(lod<=1) {
    const rand=chunkRng(cx+169,cz-883);
    const pos=[],uv=[],cols=[];
    const count=isLowMem ? 195 : 345;
    for(let i=0;i<count;i++) {
     const x=x0+rand()*256,z=z0+rand()*256;
     const height=9+rand()*17, rot=rand()*Math.PI, variant=floor(rand()*4);
     const color=.68+rand()*.38;
     if(lod===1 && i>count*.6) break;
     const field=JP.terrain.vnoise(x*.012,z*.012);
     if(field<.29 || JP.terrain.roadLevel(x,z)<65+field*30) continue;
     const nr=roads.nearestJapanRoad(x,z,17);
     if(nr.seg && nr.d<nr.seg.route.halfW+5+field*4) continue;
     const y=japanTerrain(x,z);
     if(y<4 || localOverlap(x,z,.62) || roads.besideRail(x,z,8)) continue;
     if(lod===0) obs.push({p:new V(x,y,z),r:.38,kind:'tree'});
     for(let j=0;j<2;j++){
      const a=rot+j*Math.PI/2, dx=cos(a)*height*.23,dz=sin(a)*height*.23;
      for(const k of [0,1,2,0,2,3]) {
       const s=k===1||k===2?1:-1, top=k>=2;
       pos.push(x+dx*s,y-(lod===0?1.2:2.7)+(top?height:0),z+dz*s);
       uv.push(variant*.25+(s>0?.248:.002),top?1:0);
       cols.push(color*.86,color,color*.92);
      }
     }
    }
    if(pos.length) {
     const g=new T.BufferGeometry();
     g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
     g.setAttribute('color',new T.Float32BufferAttribute(cols,3));
     g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
     g.computeVertexNormals();
     const mesh=new T.Mesh(g,pineMat);
     mesh.receiveShadow=true;
     group.add(mesh);
     disposedGeos.push(g);
    }
   }

   if (lod === 0 && segs && segs.length) {
    const grassBuckets = new Map();
    const propItems = [];
    const pushGrass = (id, mat4, hex) => {
     let arr = grassBuckets.get(id);
     if (!arr) { arr = []; grassBuckets.set(id, arr); }
     arr.push({ matrix: mat4, color: new T.Color(hex) });
    };

    const grassPerSeg = isLowMem ? 4 : 7;
    for (let i = 0; i < segs.length; i++) {
     const s = segs[i];
     const mx = (s.ax + s.bx) * 0.5, mz = (s.az + s.bz) * 0.5;
     if (mx < x0 || mx >= x0 + CHUNK_SIZE || mz < z0 || mz >= z0 + CHUNK_SIZE) continue;
     if (min(s.junction,s.nextJunction)<15 || JP.terrain.landMask(mx,mz)<.98) continue;

     const hw = s.route.halfW;
     const roadAng = Math.atan2(s.dx, s.dz);
     const distInfo = getDistrict(mx, mz);
     const dId = distInfo ? distInfo.id : 'hillside';

     const urban=dId==='cbd'||dId==='shitamachi'||dId==='port';
     for (let g = 0; g < (urban ? 1 : grassPerSeg); g++) {
      const side = rng() > 0.5 ? 1 : -1;
      const lat = hw + 2.35 + rng() * 5.8;
      const along = rng() * s.len;
      const gx = s.ax + s.dx * along - s.dz * side * lat;
      const gz = s.az + s.dz * along + s.dx * side * lat;
      const gh = japanTerrain(gx, gz);
      if (gh < 0.8) continue;
      const gSc = 0.75 + rng() * 0.85;
      pushGrass('roadside_grass_3d', makeMatrix(gx, gh - 0.12, gz, rng() * Math.PI * 2, gSc, gSc * (0.85 + rng() * 0.45), gSc), 0xeef6dc);
     }

     if (!urban && i % 2 === 0) {
      const side = rng() > 0.5 ? 1 : -1;
      const lat = hw + 2.1 + rng() * 4.5;
      const px = mx - s.dz * side * lat, pz = mz + s.dx * side * lat;
      const ph = japanTerrain(px, pz);
      if (ph > 1.0) {
       if (rng() > 0.38) {
        const sc = 0.75 + rng() * 0.7;
        pushGrass('azalea_shrub', makeMatrix(px, ph - 0.14, pz, rng() * Math.PI * 2, sc, sc, sc), 0xf2f8ea);
       } else {
        const sc = 0.7 + rng() * 1.1;
        propItems.push({ id: 'stone_3d', matrix: makeMatrix(px, ph - 0.15, pz, rng() * Math.PI * 2, sc, sc * 0.85, sc), tint: new T.Color(0xe8ecee) });
       }
      }
     }

     if (s.index % 7 === 0 && dId !== "touge") {
      for (const side of [-1, 1]) {
       const lx = mx - s.dz * side * (hw + 1.15), lz = mz + s.dx * side * (hw + 1.15);
       const lh = japanTerrain(lx, lz);
       if (lh < 1.2) continue;
       if (side === 1) {
        propItems.push({
         id: dId === 'shrine' ? 'stone_lantern' : 'streetlamp',
         matrix: makeMatrix(lx, lh - 0.1, lz, roadAng + (dId === 'shrine' ? 0 : Math.PI), 1, 1, 1),
         tint: null
        });
       } else if ((dId === 'cbd' || dId === 'shitamachi' || dId === 'hillside') && i % 12 === 0) {
        propItems.push({
         id: 'vending_machine',
         matrix: makeMatrix(lx - s.dz * side * 1.2, lh - 0.1, lz + s.dx * side * 1.2, roadAng + Math.PI * 0.5, 1, 1, 1),
         tint: new T.Color(rng() > 0.5 ? 0xffffff : 0xd0e8ff)
        });
       }
      }
     }

     if (i % 5 === 0 && (s.route.type === 'touge' || s.route.type === 'street')) {
      const bend = s.dax * s.dbz - s.daz * s.dbx;
      if (abs(bend) > 0.085 && s.junction>20) {
       const outSide = bend > 0 ? -1 : 1;
       const mx2 = mx - s.dz * outSide * (hw + 1.3), mz2 = mz + s.dx * outSide * (hw + 1.3);
       const mh = japanTerrain(mx2, mz2);
       if (mh > 1.2) propItems.push({ id: 'convex_mirror', matrix: makeMatrix(mx2, mh - 0.1, mz2, roadAng, 1, 1, 1), tint: null });
      }
     }
    }

    addInstanced(group, grassBuckets, getFloraGeo, grassMat);
    const propMerged = mergeInstancesToMesh(propItems, getFloraGeo, propMat, false, true, false);
    if (propMerged) {
     group.add(propMerged.mesh);
     disposedGeos.push(propMerged.geo);
    }
   }

   rootGroup.add(group);
   if (lod === 0) chunkObstacles.set(k, obs);
   else chunkObstacles.delete(k);

   return { cx, cz, lod, group, obstacles: obs, disposedGeos };
  }

  function disposeChunk(entry) {
   rootGroup.remove(entry.group);
   for (let i = 0; i < entry.disposedGeos.length; i++) entry.disposedGeos[i].dispose();
   entry.group.traverse(o => {
    if (o.isInstancedMesh) o.dispose();
   });
   chunkObstacles.delete(entry.cx + ',' + entry.cz);
  }

  function update(playerPos, dt, maxBudget = 2) {
   updateTrain(dt);
   const pcx = floor(playerPos.x / CHUNK_SIZE);
   const pcz = floor(playerPos.z / CHUNK_SIZE);
   const rChunks = ceil(LOD2_RADIUS / CHUNK_SIZE);

   for (const [k, ch] of activeChunks.entries()) {
    const cxCenter = (ch.cx + 0.5) * CHUNK_SIZE;
    const czCenter = (ch.cz + 0.5) * CHUNK_SIZE;
    if (hypot(cxCenter - playerPos.x, czCenter - playerPos.z) > EVICT_RADIUS) {
     disposeChunk(ch);
     activeChunks.delete(k);
    }
   }

   const needed = [];
   for (let dz = -rChunks; dz <= rChunks; dz++) {
    const cz = pcz + dz;
    const czCenter = (cz + 0.5) * CHUNK_SIZE;
    if (czCenter > BOUNDS.maxZ + 200 || czCenter < BOUNDS.minZ - 200) continue;
    for (let dx = -rChunks; dx <= rChunks; dx++) {
     const cx = pcx + dx;
     const cxCenter = (cx + 0.5) * CHUNK_SIZE;
     if (cxCenter < BOUNDS.minX - 200 || cxCenter > BOUNDS.maxX + 200) continue;
     const dist = hypot(cxCenter - playerPos.x, czCenter - playerPos.z);
     if (dist > LOD2_RADIUS) continue;
     const wantLod = dist <= LOD0_RADIUS ? 0 : dist <= LOD1_RADIUS ? 1 : 2;
     const k = cx + ',' + cz;
     const cur = activeChunks.get(k);
     if (!cur || cur.lod > wantLod || (cur.lod < wantLod && dist > (cur.lod===0?LOD0_RADIUS:LOD1_RADIUS)+95)) {
      if (chunkHasLand(cx, cz)) needed.push({ cx, cz, k, dist, wantLod, cur });
     }
    }
   }

   needed.sort((a, b) => a.dist - b.dist);
   let built = 0;
   for (let i = 0; i < needed.length && built < maxBudget; i++) {
    const item = needed[i];
    if (item.cur) disposeChunk(item.cur);
    const ch = buildChunk(item.cx, item.cz, item.wantLod);
    activeChunks.set(item.k, ch);
    built++;
   }
  }

  function warmAround(pos, count = 16) {
   update(pos, 0, count);
  }

  function queryObstaclesNear(x, z) {
   const cx = floor(x / CHUNK_SIZE), cz = floor(z / CHUNK_SIZE);
   const out = [];
   for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
     const arr = chunkObstacles.get((cx + dx) + ',' + (cz + dz));
     if (arr) for (let i = 0; i < arr.length; i++) out.push(arr[i]);
    }
   }
   return out;
  }

  function getStats() {
   let lod0 = 0, lod1 = 0, lod2 = 0;
   for (const ch of activeChunks.values()) {
    if (ch.lod === 0) lod0++;
    else if (ch.lod === 1) lod1++;
    else lod2++;
   }
   return { total: activeChunks.size, lod0, lod1, lod2 };
  }

  return { rootGroup, update, warmAround, queryObstaclesNear, getStats };
 }

 JP.createChunkStreamer = createChunkStreamer;
})(window);


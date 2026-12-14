'use strict';
(function (root) {
 function createVirajEffects({ T, scene, height, terrain, crossings, beaconPos }) {
  const V = T.Vector3;
  const { sin, cos, abs, min, max } = Math;
  const PI = Math.PI;
  const tau = 2 * PI;

  // 1. Kalıcı lastik izleri (ring buffer, tek draw call, sıfır GC)
  const MAX_SKIDS = 240;
  const skidPos = new Float32Array(MAX_SKIDS * 6 * 3);
  const skidAlpha = new Float32Array(MAX_SKIDS * 6);
  const skidAge = new Float32Array(MAX_SKIDS);
  const skidGeo = new T.BufferGeometry();
  const skidPosAttr = new T.BufferAttribute(skidPos, 3);
  const skidAlphaAttr = new T.BufferAttribute(skidAlpha, 1);
  skidPosAttr.setUsage(T.DynamicDrawUsage);
  skidAlphaAttr.setUsage(T.DynamicDrawUsage);
  skidGeo.setAttribute('position', skidPosAttr);
  skidGeo.setAttribute('aAlpha', skidAlphaAttr);

  const skidMat = new T.ShaderMaterial({
   transparent: true,
   depthWrite: false,
   polygonOffset: true,
   polygonOffsetFactor: -4,
   polygonOffsetUnits: -4,
   side: T.DoubleSide,
   vertexShader: `
    attribute float aAlpha;
    varying float vAlpha;
    void main() {
     vAlpha = aAlpha;
     gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
   fragmentShader: `
    varying float vAlpha;
    void main() {
     if (vAlpha <= 0.005) discard;
     gl_FragColor = vec4(0.05, 0.06, 0.07, vAlpha * 0.56);
    }`
  });
  const skidMesh = new T.Mesh(skidGeo, skidMat);
  skidMesh.frustumCulled = false;
  skidMesh.renderOrder = 2;
  scene.add(skidMesh);

  let skidHead = 0;
  const lastWheelPos = [null, null];

  function addSkidQuad(x0, y0, z0, x1, y1, z1, rx, rz, alpha) {
   const hw = 0.16;
   const ax = x0 - rx * hw, az = z0 - rz * hw;
   const bx = x0 + rx * hw, bz = z0 + rz * hw;
   const cx = x1 + rx * hw, cz = z1 + rz * hw;
   const dx = x1 - rx * hw, dz = z1 - rz * hw;
   const base = skidHead * 18;
   skidPos[base] = ax; skidPos[base + 1] = y0; skidPos[base + 2] = az;
   skidPos[base + 3] = bx; skidPos[base + 4] = y0; skidPos[base + 5] = bz;
   skidPos[base + 6] = cx; skidPos[base + 7] = y1; skidPos[base + 8] = cz;
   skidPos[base + 9] = ax; skidPos[base + 10] = y0; skidPos[base + 11] = az;
   skidPos[base + 12] = cx; skidPos[base + 13] = y1; skidPos[base + 14] = cz;
   skidPos[base + 15] = dx; skidPos[base + 16] = y1; skidPos[base + 17] = dz;
   const ab = skidHead * 6;
   for (let i = 0; i < 6; i++) skidAlpha[ab + i] = alpha;
   skidAge[skidHead] = 1.0;
   skidHead = (skidHead + 1) % MAX_SKIDS;
   skidPosAttr.needsUpdate = true;
   skidAlphaAttr.needsUpdate = true;
  }

  function clearSkids() {
   skidAlpha.fill(0);
   skidAge.fill(0);
   skidAlphaAttr.needsUpdate = true;
   lastWheelPos[0] = null;
   lastWheelPos[1] = null;
  }

  // 2. Havuzlu lastik dumanı ve arazi tozu (tek Points draw call)
  const MAX_PARTS = 96;
  const pPos = new Float32Array(MAX_PARTS * 3);
  const pVel = new Float32Array(MAX_PARTS * 3);
  const pLife = new Float32Array(MAX_PARTS);
  const pMaxLife = new Float32Array(MAX_PARTS);
  const pSize = new Float32Array(MAX_PARTS);
  const pColor = new Float32Array(MAX_PARTS * 3);
  const pAlpha = new Float32Array(MAX_PARTS);
  let pCursor = 0;
  let emitAcc = 0;

  const pGeo = new T.BufferGeometry();
  const pPosAttr = new T.BufferAttribute(pPos, 3);
  const pSizeAttr = new T.BufferAttribute(pSize, 1);
  const pColAttr = new T.BufferAttribute(pColor, 3);
  const pAlphaAttr = new T.BufferAttribute(pAlpha, 1);
  pPosAttr.setUsage(T.DynamicDrawUsage);
  pSizeAttr.setUsage(T.DynamicDrawUsage);
  pColAttr.setUsage(T.DynamicDrawUsage);
  pAlphaAttr.setUsage(T.DynamicDrawUsage);
  pGeo.setAttribute('position', pPosAttr);
  pGeo.setAttribute('aSize', pSizeAttr);
  pGeo.setAttribute('aColor', pColAttr);
  pGeo.setAttribute('aAlpha', pAlphaAttr);

  const pMat = new T.ShaderMaterial({
   transparent: true,
   depthWrite: false,
   vertexShader: `
    attribute float aSize;
    attribute vec3 aColor;
    attribute float aAlpha;
    varying vec3 vColor;
    varying float vAlpha;
    void main() {
     vColor = aColor;
     vAlpha = aAlpha;
     vec4 mv = modelViewMatrix * vec4(position, 1.0);
     gl_PointSize = aSize * (280.0 / max(1.0, -mv.z));
     gl_Position = projectionMatrix * mv;
    }`,
   fragmentShader: `
    varying vec3 vColor;
    varying float vAlpha;
    void main() {
     if (vAlpha <= 0.005) discard;
     float d = length(gl_PointCoord - 0.5) * 2.0;
     float soft = smoothstep(1.0, 0.1, d);
     gl_FragColor = vec4(vColor, soft * soft * vAlpha);
    }`
  });
  const particleMesh = new T.Points(pGeo, pMat);
  particleMesh.frustumCulled = false;
  particleMesh.renderOrder = 3;
  scene.add(particleMesh);

  function spawnPuff(x, y, z, vx, vy, vz, isDust, nightFactor) {
   const i = pCursor;
   pCursor = (pCursor + 1) % MAX_PARTS;
   const i3 = i * 3;
   pPos[i3] = x; pPos[i3 + 1] = y; pPos[i3 + 2] = z;
   pVel[i3] = vx; pVel[i3 + 1] = vy; pVel[i3 + 2] = vz;
   pLife[i] = 0;
   pMaxLife[i] = isDust ? 0.55 + Math.random() * 0.35 : 0.75 + Math.random() * 0.45;
   pSize[i] = isDust ? 1.1 : 1.3;
   const dim = 1 - nightFactor * 0.55;
   if (isDust) {
    pColor[i3] = 0.74 * dim; pColor[i3 + 1] = 0.67 * dim; pColor[i3 + 2] = 0.52 * dim;
   } else {
    pColor[i3] = 0.88 * dim; pColor[i3 + 1] = 0.90 * dim; pColor[i3 + 2] = 0.93 * dim;
   }
   pAlpha[i] = isDust ? 0.34 : 0.42;
  }

  // 3. Dönen Mercan Adası Deniz Feneri Işığı
  const lighthousePivot = new T.Group();
  lighthousePivot.position.set(beaconPos.x, beaconPos.y + 36, beaconPos.z);
  scene.add(lighthousePivot);

  const beamMat = new T.ShaderMaterial({
   transparent: true,
   depthWrite: false,
   blending: T.AdditiveBlending,
   side: T.DoubleSide,
   uniforms: { uIntensity: { value: 0.14 } },
   vertexShader: `
    varying vec2 vUv;
    varying vec3 vNormal;
    varying vec3 vView;
    void main() {
     vUv = uv;
     vec4 mv = modelViewMatrix * vec4(position, 1.0);
     vNormal = normalize(normalMatrix * normal);
     vView = normalize(-mv.xyz);
     gl_Position = projectionMatrix * mv;
    }`,
   fragmentShader: `
    uniform float uIntensity;
    varying vec2 vUv;
    varying vec3 vNormal;
    varying vec3 vView;
    void main() {
     float edge = pow(abs(dot(vNormal, vView)), 1.6);
     float fade = smoothstep(0.0, 0.92, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
     float a = edge * fade * uIntensity;
     if (a < 0.002) discard;
     gl_FragColor = vec4(1.0, 0.86, 0.52, a);
    }`
  });

  const beamGeo = new T.ConeGeometry(28, 220, 20, 1, true);
  beamGeo.translate(0, -110, 0);
  beamGeo.rotateX(PI / 2);
  for (const dir of [-1, 1]) {
   const cone = new T.Mesh(beamGeo, beamMat);
   if (dir < 0) cone.rotation.y = PI;
   cone.rotation.x = 0.08;
   lighthousePivot.add(cone);
  }

  const lanternGlowMat = new T.MeshBasicMaterial({ color: 0xffdf82 });
  const lanternCore = new T.Mesh(new T.SphereGeometry(2.2, 12, 10), lanternGlowMat);
  lighthousePivot.add(lanternCore);

  // 4. Köprü Kuleleri Uçak İkaz Lambaları (yanıp sönen kırmızı ışıklar)
  const beaconSprites = [];
  const beaconMat = new T.MeshBasicMaterial({ color: 0xff3622, transparent: true, opacity: 0.85 });
  const beaconGeo = new T.SphereGeometry(1.15, 8, 8);
  for (const z of [crossings[0], crossings[2]]) {
   const topY = z < 0 ? 114 : 124;
   for (const x of [-664, -1176]) {
    for (const s of [-1, 1]) {
     const m = new T.Mesh(beaconGeo, beaconMat);
     m.position.set(x, topY, z + s * 13);
     scene.add(m);
     beaconSprites.push(m);
    }
   }
  }

  // 5. Boğaz'da Hareketli Vapur / Tekneler (yoldan tamamen bağımsız, köprü altlarından süzülür)
  const vessels = [];
  const hullMat = new T.MeshLambertMaterial({ color: 0xf4f6f7 });
  const trimMat = new T.MeshLambertMaterial({ color: 0x1e3c58 });
  const stackMat = new T.MeshLambertMaterial({ color: 0xd94b2b });
  const cabinLightMat = new T.MeshBasicMaterial({ color: 0xffe09c });
  const wakeMat = new T.MeshBasicMaterial({ color: 0xd8eef5, transparent: true, opacity: 0.34, depthWrite: false });

  function makeFerry(x, startZ, speedZ) {
   const g = new T.Group();
   const hull = new T.Mesh(new T.BoxGeometry(5.8, 2.2, 22), trimMat);
   hull.position.y = 0.4;
   const upper = new T.Mesh(new T.BoxGeometry(5.4, 2.4, 16), hullMat);
   upper.position.set(0, 2.5, -0.5);
   const bridge = new T.Mesh(new T.BoxGeometry(4.4, 1.8, 5.2), hullMat);
   bridge.position.set(0, 4.4, 3.2);
   const stack = new T.Mesh(new T.BoxGeometry(1.4, 2.6, 2.2), stackMat);
   stack.position.set(0, 4.9, -2.5);
   const windows = new T.Mesh(new T.BoxGeometry(5.55, 0.85, 13.5), cabinLightMat);
   windows.position.set(0, 2.6, -0.5);
   const wake = new T.Mesh(new T.PlaneGeometry(5.2, 26), wakeMat);
   wake.rotation.x = -PI / 2;
   wake.position.set(0, 0.14, -22);

   g.add(hull, upper, bridge, stack, windows, wake);
   g.position.set(x, -4.85, startZ);
   if (speedZ < 0) g.rotation.y = PI;
   scene.add(g);
   vessels.push({ group: g, baseX: x, z: startZ, speedZ, phase: Math.random() * tau });
  }
  makeFerry(-785, -360, 7.2);
  makeFerry(-920, 320, -6.4);
  makeFerry(-1055, -80, 5.8);

  // 6. İsteğe Bağlı Boğaz & Köprüler Zaman Turu (Checkpoint Kapıları)
  const CHECKPOINTS = [
   { x: -510, z: -3, name: 'Avrasya Tüneli Girişi' },
   { x: -920, z: -3, name: 'Avrasya Tüneli Ortası' },
   { x: -1370, z: 0, name: 'Mercan Çıkışı' },
   { x: -1660, z: 72, name: 'Fener Bulvarı' },
   { x: -2050, z: 0, name: 'Deniz Feneri Meydanı' },
   { x: -1980, z: -391, name: 'Kuzey Mercan Kıyısı' },
   { x: -1530, z: -381, name: 'Mercan Burnu' },
   { x: -1370, z: -228, name: '15 Temmuz Köprüsü Girişi' },
   { x: -920, z: -228, name: '15 Temmuz Köprüsü Zirve' },
   { x: -440, z: -227, name: 'Dağ Adası Bitiş' }
  ];

  const gateGroup = new T.Group();
  gateGroup.visible = false;
  scene.add(gateGroup);

  const gateMat = new T.MeshBasicMaterial({
   color: 0x3bf0d0,
   transparent: true,
   opacity: 0.72,
   side: T.DoubleSide,
   depthWrite: false
  });
  const gateRingMat = new T.MeshBasicMaterial({ color: 0xffc145 });
  const pillarGeo = new T.CylinderGeometry(0.45, 0.45, 24, 12);
  const leftPillar = new T.Mesh(pillarGeo, gateMat);
  leftPillar.position.set(-8, 12, 0);
  const rightPillar = new T.Mesh(pillarGeo, gateMat);
  rightPillar.position.set(8, 12, 0);
  const archBar = new T.Mesh(new T.BoxGeometry(16.8, 0.65, 0.65), gateRingMat);
  archBar.position.set(0, 7.6, 0);
  const beaconBeam = new T.Mesh(new T.CylinderGeometry(1.2, 5.5, 90, 14, 1, true), gateMat);
  beaconBeam.position.set(0, 45, 0);
  gateGroup.add(leftPillar, rightPillar, archBar, beaconBeam);

  let trialActive = false;
  let trialIndex = 0;
  let trialTime = 0;
  let bestTrialTime = null;
  try {
   const saved = root.localStorage && root.localStorage.getItem('viraj.bestTrial');
   if (saved) bestTrialTime = parseFloat(saved);
  } catch (_) {}

  function placeGate(idx) {
   const cp = CHECKPOINTS[idx];
   const next = CHECKPOINTS[(idx + 1) % CHECKPOINTS.length];
   const y = height(cp.x, cp.z);
   gateGroup.position.set(cp.x, y, cp.z);
   gateGroup.rotation.y = Math.atan2(next.x - cp.x, next.z - cp.z);
  }

  function startTrial() {
   trialActive = true;
   trialIndex = 0;
   trialTime = 0;
   placeGate(0);
   gateGroup.visible = true;
   return CHECKPOINTS[0];
  }

  function stopTrial() {
   trialActive = false;
   gateGroup.visible = false;
  }

  function updateTrial(dt, carPos, callbacks) {
   if (!trialActive) return null;
   trialTime += dt;
   const cp = CHECKPOINTS[trialIndex];
   const dx = carPos.x - cp.x;
   const dz = carPos.z - cp.z;
   const pulse = 0.55 + 0.25 * sin(trialTime * 6);
   gateMat.opacity = pulse;

   if (dx * dx + dz * dz < 16 * 16) {
    trialIndex++;
    if (trialIndex >= CHECKPOINTS.length) {
     const finished = trialTime;
     const isRecord = bestTrialTime === null || finished < bestTrialTime;
     if (isRecord) {
      bestTrialTime = finished;
      try {
       if (root.localStorage) root.localStorage.setItem('viraj.bestTrial', finished.toFixed(2));
      } catch (_) {}
     }
     stopTrial();
     if (callbacks && callbacks.onFinish) callbacks.onFinish(finished, isRecord, bestTrialTime);
     return null;
    }
    placeGate(trialIndex);
    if (callbacks && callbacks.onCheckpoint) callbacks.onCheckpoint(trialIndex, CHECKPOINTS.length, CHECKPOINTS[trialIndex]);
   }

   return {
    active: true,
    index: trialIndex,
    total: CHECKPOINTS.length,
    time: trialTime,
    target: CHECKPOINTS[trialIndex],
    best: bestTrialTime
   };
  }

  // Her karede tüm efektleri güncelle
  function update(dt, nowSec, carPos, yaw, speed, slipAmount, lock, onRoad, nightFactor, sunsetFactor) {
   // Deniz feneri dönüşü ve yoğunluğu
   lighthousePivot.rotation.y = nowSec * 0.62;
   beamMat.uniforms.uIntensity.value = 0.09 + sunsetFactor * 0.22 + nightFactor * 0.42;

   // Köprü ikaz lambaları
   const blink = 0.25 + 0.75 * (0.5 + 0.5 * sin(nowSec * 4.2));
   beaconMat.opacity = (0.35 + nightFactor * 0.65) * blink;

   // Vapurlar
   cabinLightMat.color.setHex(nightFactor > 0.35 ? 0xffdf88 : 0x526b7a);
   for (let i = 0; i < vessels.length; i++) {
    const v = vessels[i];
    v.z += v.speedZ * dt;
    if (v.z > 520) v.z = -520;
    if (v.z < -520) v.z = 520;
    v.group.position.z = v.z;
    v.group.position.y = -4.85 + sin(nowSec * 1.4 + v.phase) * 0.14;
    v.group.rotation.z = sin(nowSec * 1.1 + v.phase) * 0.025;
   }

   // Eski lastik izlerini yavaşça soldur
   let alphaDirty = false;
   for (let i = 0; i < MAX_SKIDS; i++) {
    if (skidAge[i] > 0) {
     skidAge[i] = max(0, skidAge[i] - dt * 0.045);
     const ab = i * 6;
     for (let k = 0; k < 6; k++) skidAlpha[ab + k] = skidAge[i];
     alphaDirty = true;
    }
   }
   if (alphaDirty) skidAlphaAttr.needsUpdate = true;

   // Arka tekerleklerden lastik izi ve duman/toz üret
   const absSpd = abs(speed);
   const skidding = (slipAmount > 0.14 || (lock && absSpd > 6)) && absSpd > 4.5;
   const rightX = cos(yaw);
   const rightZ = -sin(yaw);
   const backX = sin(yaw) * 1.17;
   const backZ = cos(yaw) * 1.17;

   if (skidding && onRoad) {
    for (let w = 0; w < 2; w++) {
     const side = w === 0 ? -0.71 : 0.71;
     const wx = carPos.x + backX + rightX * side;
     const wz = carPos.z + backZ + rightZ * side;
     const wy = height(wx, wz) + 0.08;
     const prev = lastWheelPos[w];
     if (prev) {
      const distSq = (wx - prev[0]) ** 2 + (wz - prev[2]) ** 2;
      if (distSq > 0.12 && distSq < 9) {
       addSkidQuad(prev[0], prev[1], prev[2], wx, wy, wz, rightX, rightZ, min(1, 0.35 + slipAmount * 0.85));
       lastWheelPos[w] = [wx, wy, wz];
      } else if (distSq >= 9) {
       lastWheelPos[w] = [wx, wy, wz];
      }
     } else {
      lastWheelPos[w] = [wx, wy, wz];
     }
    }
   } else {
    lastWheelPos[0] = null;
    lastWheelPos[1] = null;
   }

   // Duman (drift) veya toz (arazi) parçacıkları
   const shouldEmitSmoke = skidding && onRoad;
   const shouldEmitDust = !onRoad && absSpd > 8;
   if (shouldEmitSmoke || shouldEmitDust) {
    emitAcc += dt * (shouldEmitSmoke ? 28 : 16);
    while (emitAcc >= 1) {
     emitAcc -= 1;
     const side = Math.random() > 0.5 ? 0.72 : -0.72;
     const px = carPos.x + backX + rightX * side + (Math.random() - 0.5) * 0.25;
     const pz = carPos.z + backZ + rightZ * side + (Math.random() - 0.5) * 0.25;
     const py = carPos.y + 0.22;
     spawnPuff(
      px, py, pz,
      (Math.random() - 0.5) * 1.4,
      0.8 + Math.random() * 1.1,
      (Math.random() - 0.5) * 1.4,
      shouldEmitDust,
      nightFactor
     );
    }
   }

   // Parçacık simülasyonu
   let pDirty = false;
   for (let i = 0; i < MAX_PARTS; i++) {
    if (pAlpha[i] <= 0.004) continue;
    pLife[i] += dt;
    const t = pLife[i] / pMaxLife[i];
    if (t >= 1) {
     pAlpha[i] = 0;
     pDirty = true;
     continue;
    }
    const i3 = i * 3;
    pPos[i3] += pVel[i3] * dt;
    pPos[i3 + 1] += pVel[i3 + 1] * dt;
    pPos[i3 + 2] += pVel[i3 + 2] * dt;
    pVel[i3] *= 0.96;
    pVel[i3 + 2] *= 0.96;
    pSize[i] = 1.2 + t * 3.8;
    pAlpha[i] = (1 - t) * (1 - t) * 0.36;
    pDirty = true;
   }
   if (pDirty) {
    pPosAttr.needsUpdate = true;
    pSizeAttr.needsUpdate = true;
    pColAttr.needsUpdate = true;
    pAlphaAttr.needsUpdate = true;
   }
  }

  return {
   update,
   clearSkids,
   startTrial,
   stopTrial,
   updateTrial,
   isTrialActive: () => trialActive,
   getBestTrial: () => bestTrialTime,
   getActiveTarget: () => (trialActive ? CHECKPOINTS[trialIndex] : null)
  };
 }

 root.createVirajEffects = createVirajEffects;
})(window);


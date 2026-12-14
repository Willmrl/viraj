'use strict';
(function (root) {
 const VIRAJ = (root.VIRAJ = root.VIRAJ || {});

 function createPhysics(world, carRig, settings, callbacks) {
  const T = root.THREE;
  const V = T.Vector3;
  const { sin, cos, abs, min, max, atan2 } = Math;
  const PI = Math.PI;
  const tau = 2 * PI;
  const { smooth, height, slope } = VIRAJ.state;
  const { car, wheels, brake, contactShadowMat } = carRig;

  let speed = 0;
  let steer = 0;
  let yaw = 0;
  let heading = 0;
  let dist = 0;
  let started = false;
  let wheelSpin = 0;
  let camDist = 6.85;
  let lastBorderToast = 0;

  const tmpCamPos = new V();
  const tmpLookAt = new V();
  const tmpUp = new V();
  const UP_AXIS = new V(0, 1, 0);

  function notifyBorder() {
   const now = performance.now();
   if (callbacks && callbacks.onBorder && now - lastBorderToast > 2200) {
    lastBorderToast = now;
    callbacks.onBorder();
   }
  }

  function isOutOfBounds(x, z) {
   return x < -507 || x > 555 || abs(z) > 550 || height(x, z) < -4.6;
  }

  function blockedClassic(x, z) {
   if (isOutOfBounds(x, z)) return { hit: true, border: true };
   const list = world.queryObjectsNear(x, z);
   for (let i = 0; i < list.length; i++) {
    const o = list[i];
    const sum = o.r + 1.35;
    const dx = x - o.p.x;
    const dz = z - o.p.z;
    if (dx * dx + dz * dz < sum * sum) return { hit: true, border: false };
   }
   return { hit: false, border: false };
  }

  // İki daireli kapsül + normal boyunca yumuşak kayma (isteğe bağlı mod)
  function resolveSlideCollision(p, prevX, prevZ) {
   const fx = -sin(yaw) * 1.2;
   const fz = -cos(yaw) * 1.2;
   const carR = 0.98;
   let hit = false;
   let hitBorder = false;
   let pushX = 0;
   let pushZ = 0;
   let hitNx = 0;
   let hitNz = 0;

   const centers = [
    [p.x + fx, p.z + fz],
    [p.x - fx, p.z - fz]
   ];

   for (let c = 0; c < 2; c++) {
    const cx = centers[c][0];
    const cz = centers[c][1];

    if (cx < -507) { pushX = max(pushX, -507 - cx); hitNx = 1; hit = hitBorder = true; }
    if (cx > 555) { pushX = min(pushX, 555 - cx); hitNx = -1; hit = hitBorder = true; }
    if (cz < -550) { pushZ = max(pushZ, -550 - cz); hitNz = 1; hit = hitBorder = true; }
    if (cz > 550) { pushZ = min(pushZ, 550 - cz); hitNz = -1; hit = hitBorder = true; }

    if (height(cx, cz) < -4.6) {
     p.x = prevX;
     p.z = prevZ;
     return { hit: true, border: true, hardStop: true, impact: abs(speed) / 30 };
    }

    const list = world.queryObjectsNear(cx, cz);
    for (let i = 0; i < list.length; i++) {
     const o = list[i];
     const dx = cx - o.p.x;
     const dz = cz - o.p.z;
     const distSq = dx * dx + dz * dz;
     const minD = o.r + carR;
     if (distSq < minD * minD) {
      const d = Math.sqrt(distSq) || 0.001;
      const pen = minD - d;
      const nx = dx / d;
      const nz = dz / d;
      pushX += nx * pen;
      pushZ += nz * pen;
      hitNx += nx;
      hitNz += nz;
      hit = true;
     }
    }
   }

   if (!hit) return { hit: false, border: false, hardStop: false, impact: 0 };

   p.x += pushX;
   p.z += pushZ;

   // İtme sonrası hâlâ göl/sınır içine giriyorsa güvenli geri al
   if (isOutOfBounds(p.x, p.z)) {
    p.x = prevX;
    p.z = prevZ;
    return { hit: true, border: true, hardStop: true, impact: abs(speed) / 30 };
   }

   const nLen = Math.hypot(hitNx, hitNz);
   let impact = abs(speed) / 36;
   if (nLen > 0.001) {
    const nx = hitNx / nLen;
    const nz = hitNz / nLen;
    const vx = -sin(heading) * speed;
    const vz = -cos(heading) * speed;
    const vn = vx * nx + vz * nz;
    if (vn < 0) {
     impact = min(1, abs(vn) / 28);
     const tx = vx - vn * nx;
     const tz = vz - vn * nz;
     const tangentSpeed = Math.hypot(tx, tz);
     const dirSign = speed >= 0 ? 1 : -1;
     speed = dirSign * tangentSpeed * 0.88;
     if (tangentSpeed > 0.8) {
      const slideAngle = atan2(-tx * dirSign, -tz * dirSign);
      heading += atan2(sin(slideAngle - heading), cos(slideAngle - heading)) * 0.45;
     }
    }
   }
   return { hit: true, border: hitBorder, hardStop: false, impact };
  }

  function step(dt, input, approxRoadDist) {
   const { gas, stop, lock, turn } = input;
   if (gas || stop) started = true;

   const prevX = car.position.x;
   const prevZ = car.position.z;
   const old = speed;
   const powerDrift = Boolean(settings.powerDrift);

   if (powerDrift && lock && gas && !stop && speed > 5) {
    // İsteğe bağlı güçlü drift: gaz + el freni hızı sıfıra çakmadan kontrollü güç kayması sağlar.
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

   if (powerDrift) {
    const slip = abs(sin(yaw - heading));
    if (slip > 0.12 && abs(speed) > 4) {
     speed = Math.sign(speed) * max(0, abs(speed) - slip * slip * abs(speed) * 0.45 * dt);
    }
    if (approxRoadDist > 7.2 && abs(speed) > 12) {
     speed = Math.sign(speed) * max(12, abs(speed) - (abs(speed) - 12) * 0.35 * dt);
    }
   }

   if (old * speed < 0) speed = 0;

   steer += (turn - steer) * (1 - Math.exp(-dt * 10));
   yaw +=
    ((steer * speed * dt * 0.205) / (1 + 0.095 * abs(speed) + 0.0028 * speed * speed)) *
    (lock ? 1.65 : 1);
   heading += atan2(sin(yaw - heading), cos(yaw - heading)) * (1 - Math.exp(-dt * (lock ? 2.7 : 13)));

   const p = car.position;
   p.x -= sin(heading) * speed * dt;
   p.z -= cos(heading) * speed * dt;

   if (settings.slideCollision) {
    const res = resolveSlideCollision(p, prevX, prevZ);
    if (res.hit) {
     if (res.hardStop) speed = 0;
     if (res.border) notifyBorder();
     if (callbacks && callbacks.onImpact && res.impact > 0.08) callbacks.onImpact(res.impact);
    }
   } else {
    const res = blockedClassic(p.x, p.z);
    if (res.hit) {
     const impact = min(1, abs(speed) / 30);
     p.x = prevX;
     p.z = prevZ;
     speed = 0;
     if (res.border) notifyBorder();
     if (callbacks && callbacks.onImpact && impact > 0.08) callbacks.onImpact(impact);
    }
   }

   dist += abs(speed) * dt;
  }

  // Görsel yerleşim ve tekerlekler karede yalnızca 1 kez güncellenir (alt-adımlarda tekrarlanmaz).
  function syncVisuals(frameDt, near, input) {
   const p = car.position;
   const offroadBlend = smooth((near.d - 5.7) / 1.15);
   p.y = height(p.x, p.z) - 0.11 * offroadBlend;
   car.rotation.set(
    slope(p.x, p.z, yaw),
    yaw,
    slope(p.x, p.z, yaw - PI / 2) - steer * min(abs(speed) * 0.001, 0.032),
    'YXZ'
   );

   brake.color.set(input.stop || input.lock ? 0xff9999 : 0xff1633);
   // Asfaltta gölgelendirici temas gölgesi olduğundan düzlem gölgesi yumuşatılır, arazide güçlenir.
   contactShadowMat.opacity = 0.16 + 0.66 * smooth((near.d - 5.4) / 1.4);

   wheelSpin = (wheelSpin - (speed * frameDt) / 0.38) % tau;
   for (let i = 0; i < wheels.length; i++) {
    const w = wheels[i];
    w.spinGroup.rotation.x = wheelSpin;
    if (w.front) w.steerGroup.rotation.y = steer * 0.32;
   }
  }

  function updateCamera(camera, dt, view) {
   const p = car.position;
   const far = view === 1;
   const hood = view === 2;
   const desiredNear = hood ? 0.25 : 0.35;

   if (hood) {
    // Kaput kamerası araç gövdesine bağlıdır: driftte gövde kameranın altından kaymaz.
    car.updateMatrixWorld();
    tmpCamPos.set(0, 1.37, -0.99).applyMatrix4(car.matrixWorld);
    tmpLookAt.set(0, 1.12, -14).applyMatrix4(car.matrixWorld);
    camera.position.copy(tmpCamPos);
    // Yatmayı hafif sönümleyerek hem ufkun okunurluğunu hem kaput hizasını koru.
    tmpUp.set(sin(-car.rotation.z * 0.45), cos(-car.rotation.z * 0.45), 0).applyAxisAngle(UP_AXIS, yaw);
    camera.up.copy(tmpUp);
    camera.lookAt(tmpLookAt);
    camera.up.set(0, 1, 0);
   } else {
    const a = heading;
    const baseDist = far ? 10 : 6.85;
    const hOff = far ? 5 : 2.93;
    const pitch = slope(p.x, p.z, a);

    // Dış kamerada ağaç veya kaya görüşü kapatırsa kamera mesafesini yumuşakça kısalt.
    let safeDist = baseDist;
    const dirX = sin(a);
    const dirZ = cos(a);
    for (let s = 1; s <= 5; s++) {
     const d = (baseDist * s) / 5;
     const sx = p.x + dirX * d;
     const sz = p.z + dirZ * d;
     const list = world.queryObjectsNear(sx, sz);
     for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (o.kind === 'sign') continue;
      const rad = o.r + 0.85;
      const dx = sx - o.p.x;
      const dz = sz - o.p.z;
      if (dx * dx + dz * dz < rad * rad) {
       safeDist = min(safeDist, max(3.1, d - rad * 0.7));
       break;
      }
     }
    }

    const rate = safeDist < camDist ? 16 : 6.5;
    camDist += (safeDist - camDist) * (1 - Math.exp(-dt * rate));

    const cx = p.x + dirX * camDist;
    const cz = p.z + dirZ * camDist;
    const ratio = camDist / baseDist;
    const minY = height(cx, cz) + 0.95;
    const cy = max(minY, p.y + hOff * (0.55 + 0.45 * ratio) - Math.tan(pitch) * camDist);
    camera.position.set(cx, cy, cz);
    camera.rotation.set(pitch + (far ? -0.315 : -0.174), a, 0, 'YXZ');
   }

   // Dikey mobilde balık gözü bozulmasını önleyen üst sınırlı FOV + koşullu projeksiyon güncellemesi
   const desiredFov = min(
    78,
    (hood ? 72 : 56) + min(9, abs(speed) * 0.22) + max(0, 1 - camera.aspect) * 24
   );
   if (abs(desiredFov - camera.fov) > 0.015 || abs(desiredNear - camera.near) > 0.001) {
    camera.fov = desiredFov;
    camera.near = desiredNear;
    camera.updateProjectionMatrix();
   }
  }

  function reset(all) {
   if (all) {
    dist = 0;
    started = false;
   }
   const n = all ? world.nearest(-470, 0, false) : world.nearest(car.position.x, car.position.z, true);
   const d = n.seg.d;
   const a = atan2(-d.x, -d.z);
   yaw = heading = a + (!all && cos(yaw - a) < 0 ? PI : 0);
   car.position.set(n.x, 0, n.z);
   speed = steer = 0;
   camDist = 6.85;
   syncVisuals(0, n, { stop: false, lock: false });
   carRig.refreshReflection(car.position);
   return n;
  }

  function getSlipAmount() {
   const slipAngle = abs(sin(yaw - heading));
   return min(1, slipAngle * min(1, abs(speed) / 14));
  }

  return {
   step,
   syncVisuals,
   updateCamera,
   reset,
   getSlipAmount,
   getState: () => ({ speed, steer, yaw, heading, dist, started })
  };
 }

 VIRAJ.createPhysics = createPhysics;
})(window);


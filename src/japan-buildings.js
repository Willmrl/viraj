'use strict';
(function (root) {
 const JP = (root.VIRAJ_JAPAN = root.VIRAJ_JAPAN || {});
 const { sin, cos, PI } = Math;

 // Ortak bina geometri inşaatçısı: position, normal, color + aGlow (gece yanan pencere/neon)
 function createBuilder() {
  const T = root.THREE;
  const pos = [], col = [], glow = [];
  const tmpC = new T.Color();
  const vA = new T.Vector3(), vB = new T.Vector3(), vC = new T.Vector3();

  function pushV(x, y, z, c, g) {
   pos.push(x, y, z);
   col.push(c.r, c.g, c.b);
   glow.push(g);
  }
  function tri(ax, ay, az, bx, by, bz, cx, cy, cz, hex, g = 0) {
   tmpC.setHex(hex);
   pushV(ax, ay, az, tmpC, g);
   pushV(bx, by, bz, tmpC, g);
   pushV(cx, cy, cz, tmpC, g);
  }
  function quad(a, b, c, d, hex, g = 0) {
   tri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], hex, g);
   tri(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2], hex, g);
  }

  function addGeo(geo, x, y, z, sx, sy, sz, hex, g = 0, rx = 0, ry = 0, rz = 0) {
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
    vA.fromBufferAttribute(a, k).applyMatrix4(m);
    pushV(vA.x, vA.y, vA.z, tmpC, g);
   }
  }

  const unitBox = new T.BoxGeometry(1, 1, 1);
  const cylCache = new Map();
  function getCyl(segs, rTopRatio) {
   const k = segs + '_' + rTopRatio;
   if (!cylCache.has(k)) cylCache.set(k, new T.CylinderGeometry(rTopRatio, 1, 1, segs));
   return cylCache.get(k);
  }

  function box(x, y, z, w, h, d, hex, g = 0, rx = 0, ry = 0, rz = 0) {
   addGeo(unitBox, x, y, z, w, h, d, hex, g, rx, ry, rz);
  }
  function cyl(x, y, z, rTop, rBot, h, segs, hex, g = 0, rx = 0, rz = 0) {
   const r = Math.max(0.001, rBot);
   addGeo(getCyl(segs || 10, +(rTop / r).toFixed(2)), x, y, z, r, h, r, hex, g, rx, 0, rz);
  }
  // Japon kırma çatı (yosemune / irimoya)
  function hipRoof(x, yBase, z, w, h, d, topW, topD, hex) {
   const hw = w * 0.5, hd = d * 0.5, tw = topW * 0.5, td = topD * 0.5, yt = yBase + h;
   const b0 = [x - hw, yBase, z - hd], b1 = [x + hw, yBase, z - hd], b2 = [x + hw, yBase, z + hd], b3 = [x - hw, yBase, z + hd];
   const t0 = [x - tw, yt, z - td], t1 = [x + tw, yt, z - td], t2 = [x + tw, yt, z + td], t3 = [x - tw, yt, z + td];
   quad(b0, b1, t1, t0, hex);
   quad(b1, b2, t2, t1, hex);
   quad(b2, b3, t3, t2, hex);
   quad(b3, b0, t0, t3, hex);
   if (tw > 0.01 && td > 0.01) quad(t0, t1, t2, t3, hex);
   quad(b3, b2, b1, b0, hex);
  }
  // Beşik çatı (kirizuma)
  function gable(x, yBase, z, w, h, d, hex, wallHex) {
   hipRoof(x, yBase, z, w, h, d, 0.02, d, hex);
   const hw = w * 0.5, hd = d * 0.5;
   tri(x - hw, yBase, z + hd, x + hw, yBase, z + hd, x, yBase + h, z + hd, wallHex || hex);
   tri(x + hw, yBase, z - hd, x - hw, yBase, z - hd, x, yBase + h, z - hd, wallHex || hex);
  }
  // Çapraz kiriş / kafes çubuğu
  function strut(x1, y1, z1, x2, y2, z2, thick, hex, g = 0) {
   vA.set(x1, y1, z1);
   vB.set(x2, y2, z2);
   const len = vA.distanceTo(vB);
   if (len < 0.01) return;
   vC.copy(vA).add(vB).multiplyScalar(0.5);
   const dir = vB.clone().sub(vA).normalize();
   const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir);
   const e = new T.Euler().setFromQuaternion(q);
   box(vC.x, vC.y, vC.z, thick, len, thick, hex, g, e.x, e.y, e.z);
  }
  // Pencere şeritleri (gece otomatik parlar)
  function winBands(w, d, yStart, yEnd, step, hex, glowVal = 0.85, xOff = 0, zOff = 0) {
   for (let y = yStart; y <= yEnd; y += step) {
    box(xOff, y, zOff + d * 0.5 + 0.08, w * 0.82, step * 0.42, 0.14, hex, glowVal);
    box(xOff, y, zOff - d * 0.5 - 0.08, w * 0.82, step * 0.42, 0.14, hex, glowVal);
    box(xOff + w * 0.5 + 0.08, y, zOff, 0.14, step * 0.42, d * 0.82, hex, glowVal);
    box(xOff - w * 0.5 - 0.08, y, zOff, 0.14, step * 0.42, d * 0.82, hex, glowVal);
   }
  }
  // Dikey Japon neon tabelası
  function neonSign(x, y, z, h, hex) {
   box(x, y, z, 0.65, h, 1.35, hex, 1.0);
  }

  function finish() {
   const g = new T.BufferGeometry();
   g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
   g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
   g.setAttribute('aGlow', new T.Float32BufferAttribute(glow, 1));
   g.computeVertexNormals();
   g.computeBoundingBox();
   g.computeBoundingSphere();
   unitBox.dispose();
   for (const c of cylCache.values()) c.dispose();
   return g;
  }

  return { box, cyl, hipRoof, gable, strut, winBands, neonSign, finish };
 }

 // 68 ÖZGÜN TEMEL BİNA MODELİ (her biri benzersiz 3B yapısal geometriye sahip!)
 const BUILDING_CATALOG = [
  // ================= 1. MİNATO LİMANI (10 özgün model) =================
  {
   id: 'port_gantry_crane', district: 'port', radius: 13, height: 34,
   build(b) {
    for (const sx of [-7, 7]) for (const sz of [-5, 5]) b.box(sx, 14, sz, 1.4, 28, 1.4, 0xd8432e);
    for (const sx of [-7, 7]) {
     b.strut(sx, 2, -5, sx, 26, 5, 0.7, 0xd8432e);
     b.strut(sx, 2, 5, sx, 26, -5, 0.7, 0xd8432e);
     b.box(sx, 1.2, 0, 2.2, 2.4, 12.5, 0x3b4652);
    }
    b.box(0, 22, 0, 16, 2.2, 11, 0xd8432e);
    b.box(4, 26, 0, 34, 1.8, 3.2, 0xf2f4f6);
    b.strut(-7, 32, 0, 19, 26.5, 0, 0.45, 0x3b4652);
    b.strut(-7, 32, 0, -12, 26.5, 0, 0.45, 0x3b4652);
    b.box(-7, 30, 0, 2, 7, 10, 0xd8432e);
    b.box(10, 23.5, 0, 3.5, 2.4, 3.2, 0xffd15c, 0.9);
   }
  },
  {
   id: 'port_container_stack', district: 'port', radius: 10, height: 11,
   build(b) {
    const pal = [0xc23b2b, 0x1e5c8a, 0xd4882a, 0x2b7a5b, 0x455a6e];
    for (let x = -1; x <= 1; x++) {
     b.box(x * 4.4, 1.5, -3.4, 4, 3, 9.6, pal[(x + 2) % 5]);
     b.box(x * 4.4, 1.5, 6.8, 4, 3, 9.6, pal[(x + 4) % 5]);
     if (x !== 1) b.box(x * 4.4, 4.5, -3.4, 4, 3, 9.6, pal[(x + 3) % 5]);
    }
    b.box(-4.4, 7.5, -3.4, 4, 3, 9.6, 0xc23b2b);
    b.box(0, 4.5, 6.8, 4, 3, 9.6, 0x1e5c8a);
   }
  },
  {
   id: 'port_sawtooth_warehouse', district: 'port', radius: 14, height: 12,
   build(b) {
    b.box(0, 4, 0, 24, 8, 16, 0x9faab2);
    for (let i = -2; i <= 1; i++) {
     const x = i * 5.8 + 2.9;
     b.hipRoof(x, 8, 0, 5.8, 3.6, 16.2, 0.2, 16.2, 0x4f6170);
     b.box(x - 2.6, 9.4, 0, 0.25, 2.4, 15.2, 0xcfe8ff, 0.75);
    }
    for (let z = -5; z <= 5; z += 5) b.box(12.2, 2.4, z, 0.4, 4.4, 3.4, 0x35434f);
   }
  },
  {
   id: 'port_arched_hangar', district: 'port', radius: 14, height: 13,
   build(b) {
    b.box(0, 3, 0, 22, 6, 18, 0x8d9aa3);
    b.cyl(0, 6, 0, 9.1, 9.1, 22.4, 12, 0x627380, 0, 0, PI / 2);
    b.box(11.3, 3.5, 0, 0.5, 6.5, 11, 0x2f3b45);
    b.box(-11.3, 3.5, 0, 0.5, 6.5, 11, 0x2f3b45);
    b.box(0, 14.2, 0, 18, 0.9, 1.2, 0xffd56e, 0.9);
   }
  },
  {
   id: 'port_silo_twin', district: 'port', radius: 10, height: 24,
   build(b) {
    for (const sx of [-4.6, 4.6]) {
     b.cyl(sx, 10, 0, 4.2, 4.2, 20, 14, 0xd2d7dc);
     b.cyl(sx, 21.4, 0, 0.8, 4.4, 2.8, 14, 0x5c6d7a);
    }
    b.box(0, 22.5, 0, 12.5, 2.2, 3.4, 0x455664);
    b.box(0, 2.5, 5.4, 10, 5, 4, 0x8e99a2);
    b.box(0, 22.5, 1.8, 6, 0.8, 0.2, 0xffd470, 0.85);
   }
  },
  {
   id: 'port_oil_tank_dome', district: 'port', radius: 11, height: 15,
   build(b) {
    b.cyl(0, 6, 0, 9.2, 9.2, 12, 18, 0xe4e8ec);
    b.cyl(0, 13.4, 0, 3.2, 9.2, 2.8, 18, 0xcad2d9);
    b.box(0, 6, 9.3, 1.2, 12, 0.8, 0x4a5763);
    b.box(6.5, 12.6, 0, 6, 0.4, 1.5, 0xd8432e);
    b.cyl(9.6, 4, 0, 0.5, 0.5, 8, 8, 0xd8432e);
   }
  },
  {
   id: 'port_terminal_canopy', district: 'port', radius: 14, height: 14,
   build(b) {
    b.box(0, 4.5, 0, 22, 9, 12, 0xe8edf0);
    b.winBands(22, 12, 2.5, 7.5, 3, 0x88d4ff, 0.9);
    b.box(0, 10.6, 2.2, 26, 1.2, 16, 0x26547c, 0, 0.08, 0, 0);
    for (let x = -10; x <= 10; x += 5) b.cyl(x, 5, 8.8, 0.4, 0.55, 10, 8, 0xd5dde3);
    b.box(0, 12.2, -3, 10, 2.4, 4, 0x1a3a54);
   }
  },
  {
   id: 'port_control_tower', district: 'port', radius: 9, height: 32,
   build(b) {
    b.box(0, 3, 0, 13, 6, 13, 0xd4dbe0);
    b.cyl(0, 14, 0, 3.2, 4.2, 18, 8, 0xe6ebef);
    b.cyl(0, 25, 0, 6.2, 4.8, 4.5, 8, 0x243b4f);
    b.cyl(0, 25.2, 0, 6.35, 5.1, 2.1, 8, 0x8ce8ff, 0.95);
    b.cyl(0, 28, 0, 4.2, 6.4, 1.8, 8, 0xc93b2b);
    b.cyl(0, 31, 0, 0.25, 0.35, 5, 6, 0xeeeeee);
   }
  },
  {
   id: 'port_cold_storage', district: 'port', radius: 13, height: 14,
   build(b) {
    b.box(0, 6.5, 0, 21, 13, 15, 0xcbd8e0);
    for (let x = -9; x <= 9; x += 3) b.box(x, 6.5, 7.65, 0.5, 12.6, 0.4, 0x7c93a3);
    b.box(0, 13.8, -3, 12, 1.8, 5, 0x5c7080);
    b.box(0, 2.2, 8.8, 17, 0.5, 3, 0x455866);
    b.box(0, 11.4, 7.7, 9, 1.2, 0.2, 0x4ec8ff, 0.85);
   }
  },
  {
   id: 'port_pier_beacon', district: 'port', radius: 7, height: 22,
   build(b) {
    b.cyl(0, 2, 0, 5.5, 6.2, 4, 8, 0x828c94);
    b.cyl(0, 10, 0, 2.4, 3.8, 12, 10, 0xf2f4f6);
    b.cyl(0, 11, 0, 3.05, 3.25, 2.5, 10, 0xd43828);
    b.cyl(0, 16.5, 0, 3.4, 3.4, 1, 10, 0x354452);
    b.cyl(0, 18.6, 0, 1.9, 1.9, 3.2, 10, 0xffe484, 1.0);
    b.cyl(0, 21, 0, 0.1, 2.4, 2, 10, 0xd43828);
   }
  },

  // ================= 2. MERKEZ & GÖKDELENLER (12 özgün model) =================
  {
   id: 'cbd_setback_tower', district: 'cbd', radius: 12, height: 68,
   build(b) {
    b.box(0, 10, 0, 19, 20, 19, 0x7a8fa3);
    b.box(0, 30, 0, 15, 20, 15, 0x8ea4b8);
    b.box(0, 48, 0, 11, 16, 11, 0xa2b8cc);
    b.winBands(19, 19, 3, 18, 3.5, 0x9ce2ff, 0.85);
    b.winBands(15, 15, 22, 38, 3.5, 0xffe8aa, 0.85);
    b.winBands(11, 11, 42, 54, 3.5, 0x9ce2ff, 0.9);
    b.cyl(0, 62, 0, 0.25, 0.9, 12, 8, 0xd8e0e8);
    b.box(0, 68.2, 0, 0.9, 0.9, 0.9, 0xff3b2f, 1.0);
   }
  },
  {
   id: 'cbd_chamfer_monolith', district: 'cbd', radius: 11, height: 58,
   build(b) {
    b.cyl(0, 28, 0, 9.6, 10.2, 56, 8, 0x566c82);
    for (let y = 5; y <= 52; y += 4.2) b.cyl(0, y, 0, 9.85, 9.85, 1.6, 8, 0xa6dcff, 0.85);
    b.cyl(0, 56.6, 0, 7.6, 7.6, 1.2, 16, 0x33404d);
    b.cyl(0, 57.3, 0, 5.2, 5.2, 0.2, 16, 0xffd24c, 0.8);
   }
  },
  {
   id: 'cbd_twin_skybridge', district: 'cbd', radius: 14, height: 56,
   build(b) {
    for (const sx of [-7.2, 7.2]) {
     b.box(sx, 27, 0, 9.5, 54, 12, 0x708496);
     b.winBands(9.5, 12, 4, 51, 4, 0xffe6a6, 0.85, sx, 0);
    }
    b.box(0, 34, 0, 8, 4.5, 6.2, 0x2b4157);
    b.box(0, 34, 3.2, 6.5, 2.2, 0.2, 0x62f2ff, 1.0);
    b.box(0, 34, -3.2, 6.5, 2.2, 0.2, 0x62f2ff, 1.0);
   }
  },
  {
   id: 'cbd_cantilever_cube', district: 'cbd', radius: 13, height: 42,
   build(b) {
    b.box(-3.5, 10, 0, 11, 20, 13, 0x5c6773);
    b.box(2.5, 27, 0, 21, 14, 15, 0x8ea3b5);
    b.winBands(21, 15, 22, 32, 3.5, 0x9ee8ff, 0.9, 2.5, 0);
    b.box(-1.5, 38, 0, 13, 8, 12, 0xd8dee4);
    b.neonSign(13.2, 27, 6.5, 11, 0xff4fa8);
   }
  },
  {
   id: 'cbd_diagrid_tower', district: 'cbd', radius: 12, height: 64,
   build(b) {
    b.cyl(0, 31, 0, 7.2, 10.6, 62, 6, 0x4b6378);
    for (let y = 4; y < 58; y += 9) {
     for (let k = 0; k < 6; k++) {
      const a0 = (k * PI) / 3, a1 = ((k + 1) * PI) / 3;
      const r0 = 10.6 - (y / 62) * 3.4, r1 = 10.6 - ((y + 9) / 62) * 3.4;
      b.strut(cos(a0) * r0, y, sin(a0) * r0, cos(a1) * r1, y + 9, sin(a1) * r1, 0.55, 0xe8eef2);
      b.strut(cos(a1) * r0, y, sin(a1) * r0, cos(a0) * r1, y + 9, sin(a0) * r1, 0.55, 0xe8eef2);
     }
    }
    for (let y = 7; y <= 55; y += 6) b.cyl(0, y, 0, 8.5, 8.8, 1.5, 6, 0x7de6ff, 0.85);
   }
  },
  {
   id: 'cbd_curved_prow', district: 'cbd', radius: 12, height: 50,
   build(b) {
    b.cyl(0, 24, 0, 10.5, 10.5, 48, 3, 0x627c94);
    for (let y = 4; y <= 45; y += 3.8) b.cyl(0, y, 0, 10.7, 10.7, 1.4, 3, 0xffe49e, 0.85);
    b.box(0, 49.5, 0, 8, 3, 8, 0x3b4d5e);
    b.neonSign(0, 30, 10.8, 18, 0x3bf0d0);
   }
  },
  {
   id: 'cbd_podium_slab', district: 'cbd', radius: 14, height: 52,
   build(b) {
    b.box(0, 5.5, 0, 24, 11, 20, 0xcfd6dc);
    b.winBands(24, 20, 2.8, 8.5, 3.2, 0xffe296, 0.9);
    b.box(0, 30, -3.5, 19, 38, 8.5, 0x677e94);
    b.winBands(19, 8.5, 14, 46, 3.6, 0xa8e0ff, 0.85, 0, -3.5);
    b.box(0, 50.2, -3.5, 15, 2.4, 5, 0x3c4a58);
   }
  },
  {
   id: 'cbd_department_store', district: 'cbd', radius: 14, height: 34,
   build(b) {
    b.box(0, 14, 0, 23, 28, 20, 0xdfe4e8);
    b.winBands(23, 20, 3.5, 25, 4.2, 0xfff0c2, 0.9);
    b.box(0, 30.5, 8.5, 18, 5, 1.2, 0x1d2b3a);
    b.box(0, 30.5, 9.2, 16.5, 3.8, 0.3, 0xff5a6e, 1.0);
    b.neonSign(11.9, 16, 6, 18, 0x42e8ff);
    b.neonSign(-11.9, 18, 6, 15, 0xffc838);
   }
  },
  {
   id: 'cbd_capsule_stack', district: 'cbd', radius: 10, height: 40,
   build(b) {
    b.box(0, 20, 0, 7.5, 40, 7.5, 0x4f5a64);
    for (let y = 5; y <= 36; y += 4.2) {
     const rot = (Math.floor(y) % 2) * 0.25;
     b.box(5.6, y, 2, 4.6, 3.3, 4.4, 0xe8ecef, 0, 0, rot, 0);
     b.box(-5.6, y + 1.1, -2, 4.6, 3.3, 4.4, 0xdde3e8, 0, 0, -rot, 0);
     b.box(2, y + 0.6, 5.6, 4.4, 3.3, 4.6, 0xe2e7ec);
     b.cyl(5.6, y, 4.3, 1.0, 1.0, 0.3, 10, 0x9ce2ff, 0.9, PI / 2, 0);
     b.cyl(2, y + 0.6, 8.0, 1.0, 1.0, 0.3, 10, 0xffe094, 0.9, PI / 2, 0);
    }
   }
  },
  {
   id: 'cbd_stepped_terrace_hq', district: 'cbd', radius: 13, height: 44,
   build(b) {
    for (let i = 0; i < 4; i++) {
     const h = 10, w = 22 - i * 4, d = 18 - i * 3;
     const y = i * 10 + 5, z = -i * 1.4;
     b.box(0, y, z, w, h, d, 0xbecad4);
     b.winBands(w, d, y - 2.5, y + 2.5, 3.2, 0xa2e0ff, 0.85, 0, z);
     b.box(0, (i + 1) * 10 + 0.4, z + d * 0.5 - 1.2, w * 0.85, 0.8, 2.2, 0x4d8a52);
    }
   }
  },
  {
   id: 'cbd_cylindrical_tower', district: 'cbd', radius: 10, height: 60,
   build(b) {
    b.cyl(0, 29, 0, 8.5, 8.5, 58, 16, 0x6b849c);
    for (let k = 0; k < 8; k++) {
     const a = (k * PI) / 4;
     b.box(cos(a) * 8.6, 29, sin(a) * 8.6, 0.65, 58, 0.65, 0xd8e0e8, 0, 0, -a, 0);
    }
    for (let y = 5; y <= 54; y += 4.2) b.cyl(0, y, 0, 8.65, 8.65, 1.5, 16, 0x8be4ff, 0.85);
    b.cyl(0, 58.6, 0, 6.2, 8.2, 1.6, 16, 0x3b4d5e);
   }
  },
  {
   id: 'cbd_broadcast_spire', district: 'cbd', radius: 13, height: 96,
   build(b) {
    const pts = [[-9, 0, -9], [9, 0, -9], [9, 0, 9], [-9, 0, 9]];
    const mid = [[-4.2, 38, -4.2], [4.2, 38, -4.2], [4.2, 38, 4.2], [-4.2, 38, 4.2]];
    const top = [[-1.6, 72, -1.6], [1.6, 72, -1.6], [1.6, 72, 1.6], [-1.6, 72, 1.6]];
    for (let i = 0; i < 4; i++) {
     const j = (i + 1) % 4;
     b.strut(...pts[i], ...mid[i], 1.1, 0xe03c28);
     b.strut(...mid[i], ...top[i], 0.75, 0xf4f6f8);
     b.strut(...pts[i], ...mid[j], 0.55, 0xe03c28);
     b.strut(...mid[i], ...top[j], 0.4, 0xe03c28);
    }
    b.cyl(0, 40, 0, 7.2, 6.4, 5, 12, 0xe8edf2);
    b.cyl(0, 40, 0, 7.35, 6.8, 2.2, 12, 0x62f2ff, 1.0);
    b.cyl(0, 68, 0, 4.2, 3.8, 4, 12, 0xe03c28);
    b.cyl(0, 84, 0, 0.25, 1.1, 24, 8, 0xf2f4f6);
    b.box(0, 96, 0, 1.2, 1.2, 1.2, 0xff2f24, 1.0);
   }
  },

  // ================= 3. SHİTAMACHİ & SHOTENGAİ (10 özgün model) =================
  {
   id: 'shita_machiya_gable', district: 'shitamachi', radius: 7, height: 10,
   build(b) {
    b.box(0, 3.2, 0, 8.6, 6.4, 11, 0x6e533e);
    b.box(0, 3.5, 5.6, 7.4, 0.5, 1.4, 0x3b3d42);
    b.gable(0, 6.4, 0, 9.8, 3.2, 12.2, 0x333942, 0xd8cdb8);
    b.box(0, 1.7, 5.62, 5.6, 2.2, 0.15, 0xffdf96, 0.9);
    b.box(0, 4.9, 5.62, 5.2, 1.5, 0.15, 0xffd27a, 0.8);
   }
  },
  {
   id: 'shita_machiya_kura', district: 'shitamachi', radius: 7, height: 11,
   build(b) {
    b.box(0, 1, 0, 9.2, 2, 10.6, 0x45494f);
    b.box(0, 4.8, 0, 8.6, 5.8, 10, 0xf0ebe0);
    b.hipRoof(0, 7.7, 0, 10.4, 3.2, 11.8, 1.2, 4.8, 0x2d3238);
    b.box(0, 5.2, 5.1, 2.4, 2.2, 0.3, 0x2a2f36);
    b.box(0, 1.9, 5.1, 2.6, 3.2, 0.3, 0x4f3a2b);
   }
  },
  {
   id: 'shita_corner_izakaya', district: 'shitamachi', radius: 8, height: 11,
   build(b) {
    b.box(0, 4, 0, 10, 8, 10, 0x87674c);
    b.hipRoof(0, 8, 0, 11.6, 2.6, 11.6, 3.5, 3.5, 0x3c4248);
    b.box(0, 3.6, 5.8, 10.6, 0.35, 1.8, 0x9c2828, 0, 0.25, 0, 0);
    b.box(5.8, 3.6, 0, 1.8, 0.35, 10.6, 0x9c2828, 0, 0, 0, -0.25);
    for (let x = -3.6; x <= 3.6; x += 1.8) b.cyl(x, 2.6, 5.7, 0.32, 0.32, 0.9, 8, 0xff6238, 1.0);
    b.box(0, 1.8, 5.1, 7.6, 2.4, 0.15, 0xffe49e, 0.95);
   }
  },
  {
   id: 'shita_pencil_building', district: 'shitamachi', radius: 6, height: 26,
   build(b) {
    b.box(0, 12.5, 0, 6.2, 25, 8.2, 0xc7c3b8);
    b.winBands(6.2, 8.2, 3, 22, 3.4, 0xffe59c, 0.85);
    // Dış yangın merdiveni ve dikey neonlar
    b.box(3.7, 12, 0, 1.3, 23, 3.6, 0x4c5660);
    b.neonSign(-3.6, 15, 3.2, 12, 0xff407a);
    b.neonSign(0, 26.8, 3.4, 3.6, 0x42f0d2);
   }
  },
  {
   id: 'shita_shotengai_arcade', district: 'shitamachi', radius: 11, height: 12,
   build(b) {
    b.box(-6.8, 4.5, 0, 5.6, 9, 14, 0xd4c9b8);
    b.box(6.8, 4.5, 0, 5.6, 9, 14, 0xc8d0d4);
    b.cyl(0, 9.2, 0, 4.5, 4.5, 14.4, 10, 0xd8f0ff, 0.45, PI / 2, 0);
    b.box(-3.9, 2.2, 0, 0.2, 3.2, 12, 0xffe296, 0.95);
    b.box(3.9, 2.2, 0, 0.2, 3.2, 12, 0xffe296, 0.95);
    b.box(0, 9.4, 7.2, 8.8, 1.6, 0.4, 0xe8483c, 0.9);
   }
  },
  {
   id: 'shita_sento_bathhouse', district: 'shitamachi', radius: 11, height: 24,
   build(b) {
    b.box(0, 3.5, 0, 15, 7, 13, 0xe8e0d0);
    b.gable(0, 7, 0, 17, 4.2, 14.5, 0x354450, 0xf2eadc);
    b.gable(0, 5.2, 7.4, 6.2, 2.6, 3.2, 0x354450, 0xc79256);
    b.box(0, 2, 6.8, 3.8, 3.2, 0.2, 0x4ca6e8, 0.9);
    // İkonik uzun sento bacası
    b.cyl(-5.5, 13, -4.5, 0.75, 1.35, 22, 10, 0x736b66);
   }
  },
  {
   id: 'shita_ramen_yokocho', district: 'shitamachi', radius: 9, height: 8,
   build(b) {
    b.box(0, 2.8, 0, 15, 5.6, 7.5, 0x8f7d6c);
    b.box(0, 6.1, 0, 15.8, 0.7, 8.6, 0x4a545e, 0, 0.12, 0, 0);
    for (let x = -5; x <= 5; x += 5) {
     b.box(x, 1.7, 3.85, 3.6, 2.6, 0.16, 0xffdb84, 0.95);
     b.box(x, 3.2, 4.1, 3.8, 0.7, 0.35, x === 0 ? 0xd83228 : 0x265480);
     b.box(x + 1.8, 4.6, 3.9, 1.0, 0.7, 0.5, 0xd8dce0);
    }
   }
  },
  {
   id: 'shita_retro_cinema', district: 'shitamachi', radius: 11, height: 17,
   build(b) {
    b.box(0, 6.5, 0, 16, 13, 15, 0xc9b59c);
    b.box(0, 14.5, 6.5, 12, 3.4, 2.2, 0xa84838);
    b.box(0, 16.8, 6.5, 7, 1.6, 2.2, 0xd86246);
    b.box(0, 5.5, 8.6, 13, 2.1, 3.2, 0x23303d);
    b.box(0, 5.5, 10.25, 12.2, 1.4, 0.2, 0xffe46e, 1.0);
    b.neonSign(0, 13.5, 7.8, 5, 0xff5a8a);
   }
  },
  {
   id: 'shita_pachinko_hall', district: 'shitamachi', radius: 11, height: 16,
   build(b) {
    b.box(0, 6.5, 0, 17, 13, 14, 0x232d3b);
    b.box(0, 6.5, 7.2, 14, 9, 0.4, 0xff428a, 0.95);
    b.cyl(-7.5, 8.5, 6.8, 1.3, 1.3, 17, 10, 0x45f0ff, 1.0);
    b.cyl(7.5, 8.5, 6.8, 1.3, 1.3, 17, 10, 0xffd238, 1.0);
    b.box(0, 14.4, 0, 15, 2.4, 12, 0x3b495c);
   }
  },
  {
   id: 'shita_mixed_watertank', district: 'shitamachi', radius: 9, height: 18,
   build(b) {
    b.box(0, 2.5, 0, 13, 5, 11, 0x4f5a64);
    b.box(0, 9.5, -0.5, 13, 9.5, 10, 0xd6cfc2);
    b.winBands(13, 10, 6.5, 12.5, 3, 0xffe6a6, 0.85, 0, -0.5);
    b.box(0, 2.2, 5.6, 10.4, 3.2, 0.2, 0xfff0b8, 0.95);
    b.box(3.5, 16, -2, 3.2, 2.6, 3.2, 0xb8cad4);
    b.box(-3.2, 15.2, 1, 4, 2.2, 3.4, 0x8e99a2);
   }
  },

  // ================= 4. YAMAÇ MAHALLELERİ & DANCHİ (10 özgün model) =================
  {
   id: 'hill_danchi_slab', district: 'hillside', radius: 13, height: 19,
   build(b) {
    b.box(0, 9, 0, 24, 18, 9.5, 0xe2e4df);
    for (let y = 3; y <= 15; y += 3.6) {
     b.box(0, y, 5.1, 22.8, 1.2, 1.1, 0xc4c9c2);
     b.box(0, y + 1.2, 4.82, 21.5, 1.4, 0.15, 0xffe4a0, 0.82);
    }
    for (const sx of [-6, 6]) b.box(sx, 10.2, -5.2, 3.4, 20.4, 2.4, 0xcad0ca);
   }
  },
  {
   id: 'hill_danchi_star', district: 'hillside', radius: 12, height: 20,
   build(b) {
    b.cyl(0, 10, 0, 3.6, 3.6, 20, 6, 0xc8cec8);
    for (let k = 0; k < 3; k++) {
     const a = (k * 2 * PI) / 3;
     const wx = cos(a) * 6.5, wz = sin(a) * 6.5;
     b.box(wx, 9.5, wz, 10.5, 19, 5.6, 0xe5e6e0, 0, 0, -a, 0);
     for (let y = 3.5; y <= 16.5; y += 3.8) b.box(cos(a) * 11.9, y, sin(a) * 11.9, 0.3, 1.6, 4.2, 0xffe49e, 0.85, 0, -a, 0);
    }
   }
  },
  {
   id: 'hill_terraced_apartments', district: 'hillside', radius: 12, height: 16,
   build(b) {
    for (let i = 0; i < 3; i++) {
     const y = 3.5 + i * 4.2, z = -i * 4.2 + 4.2;
     b.box(0, y, z, 16, 7, 7.5, i % 2 ? 0xe8e2d5 : 0xd9d6cc);
     b.box(0, y + 1, z + 3.85, 13.6, 2.2, 0.2, 0xffe296, 0.85);
     b.box(0, y + 3.8, z + 2.4, 15.6, 0.9, 2.4, 0x628c5c);
    }
    // İstinat temeli (yamaçlarda havada kalmaması için -5m'ye uzanır)
    b.box(0, -2.5, 0, 16.4, 5, 15.8, 0x7b838a);
   }
  },
  {
   id: 'hill_modern_cubic_house', district: 'hillside', radius: 7, height: 9,
   build(b) {
    b.box(0, -2, 0, 10.5, 4, 10.5, 0x7b838a);
    b.box(-1.6, 3.6, 0, 7.4, 7.2, 9.2, 0xf2f0eb);
    b.box(3.4, 5.4, 0.6, 4.6, 3.8, 7.8, 0x4f4338);
    b.box(3.4, 1.8, 0.6, 0.45, 3.6, 0.45, 0x353b42);
    b.box(-1.6, 4.8, 4.7, 5.4, 2.2, 0.15, 0xffe49c, 0.9);
   }
  },
  {
   id: 'hill_hipped_villa', district: 'hillside', radius: 8, height: 9,
   build(b) {
    b.box(0, -2, 0, 11.4, 4, 10.4, 0x7e858c);
    b.box(0, 2.8, 0, 10.4, 5.6, 9.2, 0xeee6d6);
    b.hipRoof(0, 5.6, 0, 12.2, 3.2, 11, 2.8, 2.4, 0x3a4a58);
    b.box(0, 1.2, 5.1, 7.2, 0.5, 1.4, 0x8f6b4a);
    b.box(0, 2.8, 4.7, 6.2, 2.2, 0.15, 0xffe298, 0.85);
   }
  },
  {
   id: 'hill_retaining_stilt_house', district: 'hillside', radius: 8, height: 12,
   build(b) {
    for (const sx of [-4.2, 4.2]) for (const sz of [-3.6, 3.6]) b.box(sx, -1, sz, 0.85, 10, 0.85, 0x6f777f);
    b.box(0, 4.2, 0, 10.6, 1.1, 9.4, 0x889199);
    b.box(0, 7.4, 0, 10, 5.4, 8.6, 0xe8dfd0);
    b.gable(0, 10.1, 0, 11.2, 2.6, 9.8, 0x5c3c32, 0xe8dfd0);
    b.box(0, 7.2, 4.4, 7.6, 2.1, 0.15, 0xffe496, 0.9);
   }
  },
  {
   id: 'hill_school_complex', district: 'hillside', radius: 15, height: 15,
   build(b) {
    b.box(0, -2, 0, 26, 4, 18, 0x828b92);
    b.box(0, 6.5, -4, 24, 13, 8.5, 0xeae6dc);
    b.winBands(24, 8.5, 2.5, 10.5, 3.8, 0xffeab0, 0.82, 0, -4);
    b.box(0, 14.5, -0.2, 4.2, 3, 1.2, 0xd4cfc4);
    b.cyl(0, 14.6, 0.5, 1.0, 1.0, 0.25, 12, 0xffffff, 0.85, PI / 2, 0);
    b.box(-7.5, 5, 5, 11, 10, 9, 0xd4d9dc);
    b.gable(-7.5, 10, 5, 12, 3.2, 9.8, 0x455e72, 0xd4d9dc);
   }
  },
  {
   id: 'hill_konbini_store', district: 'hillside', radius: 10, height: 7,
   build(b) {
    b.box(0, -1.5, 0, 15, 3, 11, 0x7d858c);
    b.box(0, 2.6, 0, 14, 5.2, 9.4, 0xf2f4f6);
    b.box(0, 4.6, 4.9, 14.4, 1.25, 0.6, 0x1e9e5c, 0.9);
    b.box(0, 5.35, 4.95, 14.4, 0.4, 0.65, 0xff7b29, 0.95);
    b.box(0, 2.1, 4.78, 11.4, 3.2, 0.16, 0xe8fbff, 1.0);
   }
  },
  {
   id: 'hill_gas_station', district: 'hillside', radius: 11, height: 8,
   build(b) {
    b.box(0, 2.6, -4.5, 12, 5.2, 5.5, 0xe8edf0);
    b.box(0, 2.2, -1.65, 8.6, 2.6, 0.2, 0xdff6ff, 0.9);
    b.box(0, 6.2, 2.6, 15.5, 1.1, 9.2, 0xd93829);
    b.box(0, 5.55, 2.6, 14.6, 0.22, 8.2, 0xffffff, 0.95);
    for (const sx of [-5.2, 5.2]) b.box(sx, 3, 2.6, 0.7, 6, 0.7, 0xe2e6ea);
    for (const sx of [-2.4, 2.4]) b.box(sx, 1.2, 2.6, 1.1, 2.4, 0.8, 0x26547c);
   }
  },
  {
   id: 'hill_overpass_pavilion', district: 'hillside', radius: 9, height: 14,
   build(b) {
    b.box(0, 6.5, 0, 6.5, 13, 6.5, 0xb8c2ca);
    b.box(0, 6.5, 3.35, 3.2, 10, 0.2, 0x9ce2ff, 0.9);
    b.box(5.5, 9.2, 0, 12, 2.8, 3.6, 0xd4dce2);
    b.box(10.8, 4.6, 0, 1.4, 9.2, 3.2, 0x6b7782);
    b.hipRoof(0, 13, 0, 8.2, 2, 8.2, 1.6, 1.6, 0x3b5368);
   }
  },

  // ================= 5. TAPINAK ORMANI & BAMBU VADİSİ (10 özgün model) =================
  {
   id: 'shrine_five_story_pagoda', district: 'shrine', radius: 9, height: 34,
   build(b) {
    b.box(0, 1.5, 0, 12, 3, 12, 0x7c8082);
    for (let i = 0; i < 5; i++) {
     const w = 8.4 - i * 1.15, y = 3 + i * 4.8;
     b.box(0, y + 1.8, 0, w * 0.72, 3.6, w * 0.72, i % 2 ? 0xf2ebe0 : 0xa82e24);
     b.hipRoof(0, y + 3.4, 0, w * 1.38, 1.6, w * 1.38, w * 0.62, w * 0.62, 0x2f3840);
    }
    b.cyl(0, 30.5, 0, 0.2, 0.6, 7.5, 8, 0xd4af37);
   }
  },
  {
   id: 'shrine_honden_hall', district: 'shrine', radius: 11, height: 13,
   build(b) {
    b.box(0, 1.2, 0, 16, 2.4, 13, 0x7a7e82);
    b.box(0, 4.8, 0, 13.5, 5.2, 10, 0xb83024);
    b.hipRoof(0, 7.2, 0, 17.5, 4.6, 14, 7.5, 1.2, 0x2c343c);
    b.strut(-5.2, 11, 0, -6.5, 13.4, 0, 0.35, 0xd8b24c);
    b.strut(5.2, 11, 0, 6.5, 13.4, 0, 0.35, 0xd8b24c);
    b.box(0, 4.2, 5.2, 4.4, 3.4, 0.2, 0xffe29a, 0.9);
   }
  },
  {
   id: 'shrine_torii_grand', district: 'shrine', radius: 8, height: 14,
   build(b) {
    for (const sx of [-4.6, 4.6]) {
     b.cyl(sx, 1, 0, 0.95, 1.1, 2, 10, 0x24282e);
     b.cyl(sx, 7, 0, 0.68, 0.82, 11, 10, 0xd82b1e);
    }
    b.box(0, 10.6, 0, 12.2, 0.85, 0.9, 0xd82b1e);
    b.box(0, 12.8, 0, 14.6, 1.15, 1.35, 0xd82b1e);
    b.box(0, 13.55, 0, 15.2, 0.45, 1.55, 0x1c2026);
    b.box(0, 11.7, 0, 1.2, 1.7, 0.7, 0x1c2026);
   }
  },
  {
   id: 'shrine_bell_tower', district: 'shrine', radius: 6, height: 11,
   build(b) {
    b.box(0, 1.4, 0, 8.2, 2.8, 8.2, 0x7d8082);
    for (const sx of [-2.8, 2.8]) for (const sz of [-2.8, 2.8]) b.cyl(sx, 5.2, sz, 0.38, 0.45, 5.2, 8, 0x6b472f);
    b.hipRoof(0, 7.6, 0, 10.2, 3.2, 10.2, 2.4, 1.2, 0x313840);
    b.cyl(0, 5.6, 0, 0.9, 1.4, 2.4, 12, 0x3b5848);
   }
  },
  {
   id: 'shrine_teahouse_pavilion', district: 'shrine', radius: 7, height: 8,
   build(b) {
    b.box(0, 0.8, 0, 9.6, 1.6, 9.6, 0x868a8c);
    b.box(0, 3.2, 0, 7.8, 3.6, 7.8, 0xcab898);
    b.hipRoof(0, 5, 0, 11.4, 3.2, 11.4, 1.0, 1.0, 0x4a5244);
    b.box(0, 3.1, 3.98, 5.2, 2.4, 0.15, 0xfff0c4, 0.95);
   }
  },
  {
   id: 'shrine_ryokan_inn', district: 'shrine', radius: 14, height: 11,
   build(b) {
    b.box(0, -1.5, 0, 22, 3, 18, 0x7a7e82);
    b.box(0, 3.4, -4.5, 20, 6.8, 8, 0xede5d4);
    b.hipRoof(0, 6.8, -4.5, 22, 3.4, 9.8, 12, 1.6, 0x323942);
    for (const sx of [-7, 7]) {
     b.box(sx, 2.8, 4.2, 6, 5.6, 9, 0x8c6848);
     b.hipRoof(sx, 5.6, 4.2, 7.6, 2.6, 10.5, 1.6, 3.5, 0x323942);
     b.box(sx, 2.8, 8.8, 4.2, 2.4, 0.15, 0xffe6a2, 0.9);
    }
    b.box(0, 0.7, 4.5, 6.5, 0.8, 6.5, 0x52a8b8, 0.3);
   }
  },
  {
   id: 'shrine_stone_lantern_gate', district: 'shrine', radius: 7, height: 8,
   build(b) {
    for (const sx of [-4.2, 4.2]) {
     b.box(sx, 1, 0, 2.4, 2, 2.4, 0x8c908e);
     b.cyl(sx, 3.4, 0, 0.65, 0.85, 3, 8, 0x9aa09c);
     b.box(sx, 5.4, 0, 1.8, 1.4, 1.8, 0xffe296, 0.95);
     b.hipRoof(sx, 6.1, 0, 3.2, 1.3, 3.2, 0.4, 0.4, 0x7c827e);
    }
    b.box(0, 0.6, 0, 6.2, 1.2, 3.6, 0x949896);
   }
  },
  {
   id: 'shrine_kagura_stage', district: 'shrine', radius: 8, height: 10,
   build(b) {
    b.box(0, 1.4, 0, 11, 2.8, 11, 0x6f4a2e);
    for (const sx of [-4.4, 4.4]) for (const sz of [-4.4, 4.4]) b.cyl(sx, 5.2, sz, 0.35, 0.38, 5, 8, 0xb83024);
    b.hipRoof(0, 7.6, 0, 13.2, 3.2, 13.2, 0.5, 0.5, 0x303942);
    b.box(0, 3.2, -4.6, 8.8, 2.6, 0.4, 0xe8d8b0);
    b.box(0, 6.4, 0, 3.4, 0.4, 3.4, 0xffe49a, 0.9);
   }
  },
  {
   id: 'shrine_bridge_pavilion', district: 'shrine', radius: 10, height: 9,
   build(b) {
    b.box(0, 1.8, 0, 18, 1.2, 5.2, 0x7a4f32);
    for (const sx of [-7, 0, 7]) b.box(sx, 0, 0, 1.8, 4, 5.4, 0x7a7e82);
    for (const sz of [-2.3, 2.3]) b.box(0, 3.2, sz, 18, 1.4, 0.35, 0xc43022);
    b.hipRoof(0, 5.6, 0, 11, 2.8, 6.6, 5.2, 0.8, 0x2f373f);
    for (const sx of [-4.2, 4.2]) for (const sz of [-2.2, 2.2]) b.box(sx, 4, sz, 0.4, 3.4, 0.4, 0xc43022);
   }
  },
  {
   id: 'shrine_mountain_monastery', district: 'shrine', radius: 13, height: 16,
   build(b) {
    b.hipRoof(0, -3, 0, 22, 7.5, 17, 17, 13, 0x777c80);
    b.box(0, 7.2, 0, 15.5, 5.8, 11.5, 0x5c4230);
    b.hipRoof(0, 10, 0, 20.5, 5.4, 16, 8.5, 1.4, 0x2b323b);
    b.box(0, 5.2, 6.4, 16, 0.5, 2.6, 0x7c583c);
    b.box(0, 7.2, 5.85, 9.6, 2.6, 0.16, 0xffe298, 0.88);
   }
  },

  // ================= 6. DAĞ GEÇİDİ & TOUGE (8 özgün model) =================
  {
   id: 'touge_observatory_deck', district: 'touge', radius: 10, height: 18,
   build(b) {
    b.box(0, -2, 0, 10, 6, 10, 0x7a828a);
    b.cyl(0, 7, 0, 2.6, 3.2, 12, 10, 0xdce2e6);
    b.cyl(0, 14, 0, 7.4, 6.4, 3.4, 12, 0x4b5d6c);
    b.cyl(0, 14.2, 0, 7.55, 6.9, 1.5, 12, 0x9ee8ff, 0.9);
    b.box(4.5, 4.8, 0, 12, 0.8, 6.4, 0x8d6e4e);
   }
  },
  {
   id: 'touge_michi_no_eki', district: 'touge', radius: 13, height: 10,
   build(b) {
    b.box(0, -2, 0, 22, 4, 14, 0x7b8288);
    b.box(0, 3.2, 0, 20, 6.4, 11, 0xd8ccb8);
    b.gable(0, 6.4, 0, 23, 4.4, 13.5, 0x3b4d3e, 0x7a593e);
    b.box(0, 2.6, 5.6, 15, 3.2, 0.2, 0xffe6a0, 0.95);
    b.box(0, 5.2, 6.6, 8, 1.2, 0.4, 0x2a6c4e, 0.8);
   }
  },
  {
   id: 'touge_snow_shed', district: 'touge', radius: 11, height: 9,
   build(b) {
    b.box(-6.8, 3.5, 0, 1.6, 7.5, 18, 0x9aa2a8);
    b.box(0, 7.4, 0, 15.2, 1.2, 18.4, 0x8b949c, 0, 0, 0, -0.14);
    for (let z = -7.5; z <= 7.5; z += 3.75) b.box(6.6, 3.2, z, 1.1, 6.8, 1.1, 0x9aa2a8);
    b.box(0, 6.5, 0, 1.2, 0.25, 16, 0xffe08a, 0.9);
   }
  },
  {
   id: 'touge_cablecar_station', district: 'touge', radius: 12, height: 17,
   build(b) {
    b.box(0, -2, 0, 18, 5, 14, 0x7a8288);
    b.box(0, 4.5, 0, 16, 8, 12, 0xe4e8ec);
    b.winBands(16, 12, 3, 7, 3, 0xa2e4ff, 0.85);
    b.box(0, 9.2, 0, 17, 1.4, 13, 0xc93b2b);
    for (const sx of [-3.6, 3.6]) {
     b.strut(sx, 9.5, 2, sx, 17, 7, 0.65, 0x3b4856);
     b.strut(sx, 9.5, -2, sx, 17, 7, 0.55, 0x3b4856);
    }
    b.box(0, 16.5, 7, 9, 1.1, 1.1, 0xd8432e);
   }
  },
  {
   id: 'touge_radio_relay', district: 'touge', radius: 8, height: 34,
   build(b) {
    b.box(0, 2, 0, 9, 4, 8, 0xcad0d6);
    for (const sx of [-2.8, 2.8]) for (const sz of [-2.8, 2.8]) b.strut(sx, 4, sz, sx * 0.45, 32, sz * 0.45, 0.45, 0xe2e6ea);
    b.box(0, 18, 0, 5.4, 0.8, 5.4, 0xd8432e);
    b.box(0, 27, 0, 4.2, 0.8, 4.2, 0xd8432e);
    b.cyl(2.6, 28.2, 0, 1.6, 0.3, 1.1, 12, 0xf2f4f6, 0, 0, -PI / 2);
    b.cyl(-2.6, 19.2, 0, 1.4, 0.3, 1.0, 12, 0xf2f4f6, 0, 0, PI / 2);
    b.box(0, 33, 0, 0.8, 0.8, 0.8, 0xff3224, 1.0);
   }
  },
  {
   id: 'touge_alpine_lodge', district: 'touge', radius: 9, height: 13,
   build(b) {
    b.box(0, -1.5, 0, 13, 4, 14, 0x7b8084);
    b.gable(0, 0.5, 0, 12.6, 11.5, 13.5, 0x4c3424, 0xb88b5a);
    b.box(0, 3.2, 6.85, 6.4, 3.6, 0.2, 0xffe296, 0.95);
    b.box(0, 7.6, 6.85, 3.2, 2.4, 0.2, 0xffe296, 0.9);
    b.box(4.2, 8.5, -2.5, 1.8, 8.5, 1.8, 0x7a7d80);
   }
  },
  {
   id: 'touge_dam_intake', district: 'touge', radius: 9, height: 22,
   build(b) {
    b.cyl(0, 9, 0, 4.6, 5.4, 22, 12, 0xa8b0b6);
    b.cyl(0, 20.6, 0, 5.4, 5.4, 1.6, 12, 0x455664);
    b.box(0, 22.4, 0, 5.6, 2.6, 5.6, 0xd8dfe4);
    b.box(7, 19.4, 0, 10, 1.1, 3, 0x8e99a2);
    b.box(0, 22.4, 2.9, 3.8, 1.1, 0.2, 0x9ce2ff, 0.9);
   }
  },
  {
   id: 'touge_toll_plaza', district: 'touge', radius: 13, height: 9,
   build(b) {
    b.box(0, 6.8, 0, 22, 1.8, 7.5, 0x1e5c8a);
    b.box(0, 6.8, 3.85, 18, 0.9, 0.2, 0x62f2ff, 1.0);
    for (const sx of [-8.5, -2.8, 2.8, 8.5]) {
     b.box(sx, 3.1, 0, 1.8, 6.2, 4.2, 0xe4e8ec);
     b.box(sx, 3.6, 2.2, 1.2, 1.8, 0.16, 0xffe8a0, 0.9);
    }
   }
  },

  // ================= 7. BALIKÇI KASABASI & FALEZ KIYISI (8 özgün model) =================
  {
   id: 'coast_funaya_boathouse', district: 'coast', radius: 8, height: 9,
   build(b) {
    b.box(0, -1.5, 0, 10, 3, 12, 0x6e747a);
    for (const sx of [-4.2, 4.2]) b.box(sx, 1.8, 0, 1.4, 3.6, 11.4, 0x5c4636);
    b.box(0, 5.2, 0, 10, 3.4, 11.6, 0x7c624c);
    b.gable(0, 6.9, 0, 11.4, 2.6, 12.8, 0x343c44, 0xe8e0d0);
    b.box(0, 5.2, 5.9, 6.4, 1.6, 0.16, 0xffe296, 0.9);
   }
  },
  {
   id: 'coast_fish_market', district: 'coast', radius: 14, height: 10,
   build(b) {
    b.box(0, 3, 0, 22, 6, 14, 0xdce4e8);
    b.gable(0, 6, 0, 24, 3.8, 15.6, 0x2b6a8a, 0xdce4e8);
    b.box(0, 9.9, 0, 16, 0.8, 2.2, 0x9ce8ff, 0.85);
    b.box(0, 2.4, 7.2, 18, 3.4, 0.2, 0xfff0c4, 0.95);
   }
  },
  {
   id: 'coast_cliff_lighthouse', district: 'coast', radius: 9, height: 28,
   build(b) {
    b.box(0, -2, 0, 14, 4, 12, 0x7d848a);
    b.box(-4.2, 2.6, 0, 7.5, 5.2, 8.2, 0xf0eee8);
    b.gable(-4.2, 5.2, 0, 8.6, 2.4, 9.2, 0xb8382c, 0xf0eee8);
    b.cyl(3.2, 12, 0, 2.2, 3.4, 24, 14, 0xf6f8fa);
    b.cyl(3.2, 24.4, 0, 3.2, 3.2, 1.0, 14, 0x2c3a48);
    b.cyl(3.2, 26.2, 0, 1.7, 1.7, 2.8, 14, 0xffe88c, 1.0);
    b.cyl(3.2, 28.4, 0, 0.2, 2.2, 1.8, 14, 0xc43628);
   }
  },
  {
   id: 'coast_sea_shrine', district: 'coast', radius: 9, height: 12,
   build(b) {
    b.box(0, 0.8, 0, 12, 1.8, 14, 0x82888c);
    for (const sx of [-3.6, 3.6]) b.cyl(sx, 5.6, 4.5, 0.52, 0.62, 8.5, 8, 0xd82b1e);
    b.box(0, 9.8, 4.5, 10.6, 0.9, 1.0, 0xd82b1e);
    b.box(0, 8.2, 4.5, 9.2, 0.6, 0.7, 0xd82b1e);
    b.box(0, 3.8, -3, 7.2, 4.4, 6.2, 0xa82e24);
    b.hipRoof(0, 6, -3, 9.4, 2.8, 8.4, 3.2, 1.0, 0x2c343c);
   }
  },
  {
   id: 'coast_timber_net_shed', district: 'coast', radius: 7, height: 7,
   build(b) {
    b.box(0, 2.4, 0, 10, 4.8, 7.6, 0x705844);
    b.box(0, 5.2, 0.6, 11.2, 0.6, 9.6, 0x5c6870, 0, 0.2, 0, 0);
    b.box(5.6, 1.4, 0, 2.4, 2.8, 6.2, 0x5c4838);
    b.box(0, 2, 3.9, 3.6, 2.6, 0.18, 0xffe096, 0.85);
   }
  },
  {
   id: 'coast_seaside_onsen_hotel', district: 'coast', radius: 14, height: 24,
   build(b) {
    b.box(0, -2.5, 0, 24, 5, 16, 0x7b838a);
    b.box(0, 9.5, -1, 22, 19, 11, 0xeae5da);
    b.winBands(22, 11, 3, 17, 3.5, 0xffe6a6, 0.88, 0, -1);
    b.cyl(0, 10, 4.2, 7.5, 7.5, 20, 14, 0xdce4e8);
    b.cyl(0, 20.6, 0, 6.2, 6.2, 1.2, 14, 0x50a8b8, 0.45);
    b.hipRoof(0, 19.5, -1, 23.5, 3.4, 12.6, 14, 3, 0x32566e);
   }
  },
  {
   id: 'coast_tetrapod_breakwater', district: 'coast', radius: 9, height: 7,
   build(b) {
    for (let i = 0; i < 6; i++) {
     const a = (i * PI) / 3, cx = cos(a) * 4.5, cz = sin(a) * 4.5;
     b.cyl(cx, 2.2, cz, 1.0, 1.5, 4.4, 6, 0x9aa2a6);
     b.cyl(cx + 1.2, 1.4, cz, 0.9, 1.3, 3.6, 6, 0x90989c, 0, 0, -0.95);
     b.cyl(cx - 0.8, 1.4, cz + 1.1, 0.9, 1.3, 3.6, 6, 0x90989c, 0.85, 0, 0.6);
    }
   }
  },
  {
   id: 'coast_marina_clubhouse', district: 'coast', radius: 11, height: 14,
   build(b) {
    b.box(0, 2.8, 0, 16, 5.6, 11, 0xf2f4f6);
    b.box(0, 7.4, -1.5, 11.5, 4, 8, 0xe4edf2);
    b.winBands(16, 11, 2.6, 3.4, 2.6, 0x96e4ff, 0.9);
    b.box(0, 6.2, 3.8, 16.4, 0.6, 3.4, 0x8e6b48);
    b.cyl(6.5, 9, 3, 0.18, 0.35, 12, 8, 0xd8dfe4);
    b.box(4.8, 11.5, 3, 3.4, 2.2, 0.14, 0x1e5c8a);
   }
  }
 ];

 // Önbellekli geometri havuzu + LOD1 sadeleştirilmiş siluet geometrileri
 const fullCache = new Map();
 const lod1Cache = new Map();
 const byDistrict = new Map();

 for (const entry of BUILDING_CATALOG) {
  let list = byDistrict.get(entry.district);
  if (!list) {
   list = [];
   byDistrict.set(entry.district, list);
  }
  list.push(entry);
 }

 function getGeometry(id) {
  if (!fullCache.has(id)) {
   const entry = BUILDING_CATALOG.find(e => e.id === id);
   const b = createBuilder();
   entry.build(b);
   fullCache.set(id, b.finish());
  }
  return fullCache.get(id);
 }

 function getLod1Geometry(id) {
  if (!lod1Cache.has(id)) {
   const full = getGeometry(id);
   const bb = full.boundingBox;
   const w = Math.max(2, bb.max.x - bb.min.x);
   const h = Math.max(3, bb.max.y - bb.min.y);
   const d = Math.max(2, bb.max.z - bb.min.z);
   const cx = (bb.min.x + bb.max.x) * 0.5;
   const cy = (bb.min.y + bb.max.y) * 0.5;
   const cz = (bb.min.z + bb.max.z) * 0.5;
   const b = createBuilder();
   b.box(cx, cy, cz, w * 0.88, h * 0.94, d * 0.88, 0xbec7ce, 0.18);
   lod1Cache.set(id, b.finish());
  }
  return lod1Cache.get(id);
 }

 // Gece otomatik parlayan bina pencere/neon materyali
 function createBuildingMaterial(nightUniform) {
  const T = root.THREE;
  const mat = new T.MeshStandardMaterial({
   vertexColors: true,
   roughness: 0.72,
   metalness: 0.12
  });
  mat.onBeforeCompile = shader => {
   shader.uniforms.uNightGlow = nightUniform;
   shader.vertexShader =
    'attribute float aGlow;\nvarying float vGlow;\n' +
    shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
   shader.fragmentShader =
    'uniform float uNightGlow;\nvarying float vGlow;\n' +
    shader.fragmentShader.replace(
     '#include <emissivemap_fragment>',
     '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow * (0.14 + uNightGlow * 1.65);'
    );
  };
  return mat;
 }

 JP.buildings = {
  CATALOG: BUILDING_CATALOG,
  byDistrict,
  getGeometry,
  getLod1Geometry,
  createBuildingMaterial
 };
})(window);


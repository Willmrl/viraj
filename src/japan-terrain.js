'use strict';
(function (root) {
 const JP = (root.VIRAJ_JAPAN = root.VIRAJ_JAPAN || {});
 const { sin, cos, abs, max, min, exp, sqrt, hypot } = Math;

 function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
 }
 function smooth(t) {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
 }
 function hash2(x, z) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
 }
 function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
 }
 function fbm2(x, z) {
  return 0.54 * vnoise(x, z) + 0.27 * vnoise(x * 2.07 + 17.3, z * 2.07 - 9.1) + 0.13 * vnoise(x * 4.19 - 5.4, z * 4.19 + 11.7) + 0.06 * vnoise(x * 8.31, z * 8.31);
 }

 // Minato-yama sınırları: mevcut Dağ/Mercan adalarının (z in [-600, 600]) kuzeyinde,
 // geniş körfez boğazıyla ayrılmış ~10.4 x 6.9 km kıyı-dağ anakarası (~66.3 km² kuru kara).
 const BOUNDS = {
  minX: -5450,
  maxX: 5450,
  minZ: -8400,
  maxZ: -1020
 };

 const DISTRICTS = [
  { id: 'port', name: 'Minato Limanı', color: '#8fa0a6', groundHex: 0xaab0a4 },
  { id: 'cbd', name: 'Minato Merkez', color: '#9ab0c4', groundHex: 0xaab4ac },
  { id: 'shitamachi', name: 'Shitamachi & Shotengai', color: '#c4ab8c', groundHex: 0xbcb69a },
  { id: 'hillside', name: 'Sakura Yamaçları', color: '#a8c298', groundHex: 0x9ec086 },
  { id: 'shrine', name: 'Tapınak & Bambu Vadisi', color: '#7ea878', groundHex: 0x7ea66d },
  { id: 'touge', name: 'Kuroshio Touge', color: '#6b8c6b', groundHex: 0x719462 },
  { id: 'coast', name: 'Kuroshio Falez Kıyısı', color: '#b4c2a2', groundHex: 0xafc08e }
 ];

 // Organik Japon körfez ve falez kıyı maskesi: 0 = derin deniz, 1 = kuru kara içi
 function landMask(x, z) {
  if (z > -980 || z < -8550 || x < -5600 || x > 5600) return 0;

  // Güney kıyı hattı: Minato koyu girintisi + doğu/batı burunları
  const bayIndent = 460 * exp(-((x + 620) ** 2) / (1550 * 1550));
  const eastHeadland = -220 * exp(-((x - 3100) ** 2) / (1450 * 1450));
  const westHeadland = -260 * exp(-((x + 3400) ** 2) / (1350 * 1350));
  const southCoastZ = -1240 - bayIndent - eastHeadland - westHeadland + 150 * sin(x / 680) + 75 * cos(x / 310);

  // Kuzey dağ sırtı sınırı
  const northCoastZ = -7960 - 280 * cos(x / 1850) + 180 * sin(x / 790);

  // Doğu ve batı yarımada kıyıları (hafif körfez kıvrımlı)
  const westCoastX = -5120 + 260 * sin((z + 4500) / 1150) + 120 * cos(z / 470);
  const eastCoastX = 5080 + 240 * cos((z + 4200) / 1200) + 115 * sin(z / 510);

  // İç körfez nehir ağzı (Kuroshio Nehri vadisi)
  const riverX = -480 + 380 * sin((z + 3200) / 1100);
  const riverHalfW = 145 * smooth((-z - 1200) / 600) * (1 - smooth((-z - 3900) / 1100));
  const riverCarve = riverHalfW > 12 ? 1 - smooth((abs(x - riverX) - riverHalfW * 0.65) / 55) : 0;

  const s = smooth((southCoastZ - z) / 210);
  const n = smooth((z - northCoastZ) / 240);
  const w = smooth((x - westCoastX) / 230);
  const e = smooth((eastCoastX - x) / 230);
  return clamp(s * n * w * e * (1 - riverCarve), 0, 1);
 }

 // Büyük kütleler ve vadiler. Yol kotu kıyı maskesinden bağımsız:
 // nehrin üzerinden geçen bağlantılar su seviyesine inmez.
 function relief(x, z) {
  const n = -z;
  const hill = (a,b,w,d) => exp(-(((x-a)/w)**2 + ((n-b)/d)**2));
  const rise = smooth((n-1350)/5000);
  const river = -480 + 380*sin((z+3200)/1100);
  const spine = n + 170*sin(x/510) - 90*cos(x/210);
  const folds = 10*sin(x/156+n/215) + 7*cos(x/188-n/138) +
   4*sin(x/83)*cos(n/102) + 2.5*cos((x+n)/67);
  const port = smooth((n-1630)/1150);
  return max(5, 9 + 100*rise + 45*hill(-2070,3180,700,820)
   + 52*hill(3150,2630,790,920) + 32*hill(870,3570,510,730)
   + 98*hill(2260,4560,970,840) + 78*hill(-4030,3750,980,1200)
   + 174*hill(-3250,6150,1280,1440) + 196*hill(-1240,7140,930,1070)
   + 294*hill(630,7480,1220,1460) + 118*hill(3270,6550,1190,1520)
   - 53*hill(470,5570,1090,680) - 67*hill(2150,6190,780,910)
   - 52*rise*exp(-(((x-river)/460)**2))
   + (folds + 12*sin(spine/216)*rise)*(.24+.68*port+.48*rise)
   + 6*sin(x/230)*cos(z/180));
 }

 // Yol etüdü için 32 metrelik kot ızgarası. Fazla dik kesimlerde
 // kazı/dolgu dengesini hem boyuna hem çapraz komşularla dağıt.
 const W = 353, H = 253, levels = new Float32Array(W*H);
 for (let j=0; j<H; j++) for (let i=0; i<W; i++) {
  levels[j*W+i] = relief((i-176)*32,-(j*32+768));
 }
 function balance(a,b,limit) {
  const diff = levels[b]-levels[a];
  if (abs(diff)<=limit) return;
  const cut = (diff-Math.sign(diff)*limit)*.5;
  levels[a]+=cut;
  levels[b]-=cut;
 }
 for (let pass=0; pass<140; pass++) {
  for (let j=1; j<H-1; j++) {
   const grade = 2.96 + .55*smooth((j-65)/95);
   for (let i=1; i<W-1; i++) {
    const k = j*W+i;
    balance(k,k+1,grade);
    balance(k,k+W,grade);
    balance(k,k+W+1,grade*1.414);
    balance(k,k+W-1,grade*1.414);
   }
  }
 }
 // Cubic B-spline ile tepe ve çukur geçişlerinde sürekli eğim.
 function cubic(a,b,c,d,t) {
  return (a+4*b+c+t*(3*(c-a)+t*(3*(a-2*b+c)+t*(d-a+3*(b-c)))))/6;
 }
 function roadLevel(x,z) {
  const u = clamp(x/32+176,1,W-2.01), v = clamp((-z-768)/32,1,H-2.01);
  const i = Math.floor(u), j = Math.floor(v);
  const row = k => cubic(levels[k-1],levels[k],levels[k+1],levels[k+2],u-i);
  const k=j*W+i;
  return cubic(row(k-W),row(k),row(k+W),row(k+2*W),v-j);
 }

 function japanTerrain(x, z) {
  const m = landMask(x,z);
  if (m<=.0001) return -12;
  const base = roadLevel(x,z);
  const nr = JP.surface && JP.surface.nearestJapanRoad(x,z);
  const d = nr && nr.seg ? nr.d - nr.seg.route.halfW : 80;
  const mountain = smooth((base-24)/110);
  const rough = (fbm2(x/124,z/124)-.48)*(9+54*mountain)
   + mountain*(17*sin(x/74+z/121) + 12*cos(z/59-x/114));
  const natural = max(2.6,relief(x,z)+rough);
  const bench = d < 18 ? JP.surface.pavement(nr,x,z) : base;
  const graded = bench+(base-bench)*smooth((d-3)/15);
  const h = graded+(natural-graded)*smooth((d-6)/60);
  return -12 + (12+h)*m;
 }
 // 7 bölge sınıflandırıcı (mimari, bitki örtüsü ve sokak mobilyası buna göre değişir)
 function getDistrict(x, z, groundY) {
  if (z > -1000) return null;
  const h = groundY ?? japanTerrain(x, z);
  if (h <= -4.6) return null;

  // 1. Yüksek dağ geçidi (Kuroshio Touge)
  if (h > 175 || z < -5550) return DISTRICTS[5];

  // 2. Tapınak Ormanı & Bambu Vadisi (doğu-orta yüksek tepeler & vadi)
  if (x > 1350 && z < -3150 && z > -6350) return DISTRICTS[4];

  // 3. Batı Falez & Balıkçı Kıyısı
  if (x < -2850 && z > -5300) return DISTRICTS[6];

  // 4. Minato Limanı (güney kıyı ve rıhtım kuşağı)
  if (z > -2250 && x > -2850 && x < 2450 && h < 24) return DISTRICTS[0];

  // 5. Merkez Gökdelen Bölgesi (Shibuya/Ginza çekirdeği)
  if (x >= -1550 && x <= 1450 && z <= -2100 && z >= -4050 && h < 82) return DISTRICTS[1];

  // 6. Shitamachi & Shotengai (merkezin doğusu ve batı eski ticaret kuşağı)
  if (((x > 1450 && x <= 3850 && z > -3300) || (x >= -2850 && x < -1450 && z <= -2100 && z >= -3950)) && h < 88) {
   return DISTRICTS[2];
  }

  // 7. Yamaç Mahalleleri & Danchi Terasları
  return DISTRICTS[3];
 }

 function japanSlope(x, z, a) {
  const u = sin(a) * 2.5, v = cos(a) * 2.5;
  return Math.atan((japanTerrain(x - u, z - v) - japanTerrain(x + u, z + v)) / 5);
 }

 JP.terrain = {
  BOUNDS,
  DISTRICTS,
  clamp,
  smooth,
  hash2,
  vnoise,
  fbm2,
  landMask, roadLevel, relief,
  japanTerrain,
  getDistrict,
  japanSlope
 };
})(window);


'use strict';
(function (root) {
 const JP = (root.VIRAJ_JAPAN = root.VIRAJ_JAPAN || {});
 const { sin, cos, abs, max, min, hypot } = Math;

 // Mevcut adaları (Dağ & Mercan) Minato-yama'ya bağlayan 3 Kuzey Körfez Geçişi
 const BAY_LINKS = [
  {
   id: 'minato_bridge',
   name: 'Minato-Dağ Köprüsü',
   x: -36,
   zSouth: -421,
   zNorth: -2220,
   tunnel: false,
   deckPeak: 42,
   accent: 0xd93829
  },
  {
   id: 'mercan_bridge',
   name: 'Mercan-Minato Köprüsü',
   x: -1750,
   zSouth: -427,
   zNorth: -1680,
   tunnel: false,
   deckPeak: 36,
   accent: 0x1e6b99
  },
  {
   id: 'aqualine_tunnel',
   name: 'Körfez Aqua-Line Tüneli',
   x: 480,
   zSouth: -323,
   zNorth: -1760,
   tunnel: true,
   deckPeak: -22,
   accent: 0x26b5c4
  }
 ];

 function buildRoadNetwork() {
  const T = root.THREE;
  const V = T.Vector3;
  const { smooth, clamp, japanTerrain } = JP.terrain;

  // Körfez geçiş yüksekliği: iki uçtaki gerçek zemin kotunu köprü kemeri/tünel eğrisiyle birleştirir
  function bayLinkHeight(link, z, existingTerrainFn) {
   const t = clamp((link.zSouth - z) / (link.zSouth - link.zNorth), 0, 1);
   const yS = existingTerrainFn ? existingTerrainFn(link.x, link.zSouth) : 14;
   const yN = JP.terrain.roadLevel(link.x, link.zNorth);
   const base = yS * (1 - t) + yN * t;
   const arch = sin(t * Math.PI);
   const env = arch * arch;
   if (link.tunnel) {
    // Uzun güney rampasında sabit eğim, uçlarda parabolik geçiş.
    const approach=t<.53;
    const u=clamp(approach ? t/.53 : (1-t)/.31,0,1);
    const ease=u<.16 ? u*u/.32 : u>.84 ? .84-(1-u)**2/.32 : u-.08;
    const end=approach ? yS : yN;
    return end+(link.deckPeak-end)*ease/.84;
   }
   return max(base, base + (link.deckPeak - base) * env);
  }

  function queryBayLink(x, z, existingTerrainFn) {
   for (let i = 0; i < BAY_LINKS.length; i++) {
    const lk = BAY_LINKS[i];
    if (z <= lk.zSouth && z >= lk.zNorth && abs(x - lk.x) < 13.5) {
     const center=bayLinkHeight(lk,z,existingTerrainFn);
     const blend=smooth((z-lk.zNorth)/24);
     const y=blend===1 ? center : center*blend+JP.terrain.roadLevel(x,z)*(1-blend);
     return {link:lk,y,dz:x-lk.x};
    }
   }
   return null;
  }

  function bayLinkTunnelFactor(x, z) {
   const lk = BAY_LINKS[2]; // Aqua-Line
   if (abs(x - lk.x) > 12) return 0;
   const t = (lk.zSouth - z) / (lk.zSouth - lk.zNorth);
   if (t < 0.14 || t > 0.86) return 0;
   return smooth(min(t - 0.14, 0.86 - t) / 0.08);
  }

  // Harita çiziminde kuzey pozitif. Bağlantı noktaları her güzergâhta
  // aynı koordinatları kullanır. Kısa virajların yarıçapını elle belirliyoruz.
  const ROUTE_DEFS = [];
  function road(name, type, width, points, loop = false) {
   const nodes = [];
   for (let i = 0; i < points.length; i++) {
    const [x,y] = points[i], [X,Y] = points[(i+1)%points.length];
    nodes.push([x,-y]);
    if (!loop && i === points.length-1) break;
    const dx = X-x, dy = Y-y, d = hypot(dx,dy);
    const rural = type === 'touge' || type === 'scenic';
    const spacing = rural ? 126 : type === 'expressway' ? 430 : 235;
    const steps = Math.ceil(d / spacing);
    // Sırt ve vadi kenarlarına uyan değişken, tekrarsız ara kavisler.
    const bend = (JP.terrain.hash2(x,y) - .5) * 2;
    for (let j = 1; j < steps; j++) {
     const t = j/steps;
     const offset = min(d*.12, rural ? 64 : 41) * sin(Math.PI*t) *
      (bend + (steps>2 ? .68*sin(2*Math.PI*t + x*.01 + y*.007) : 0));
     nodes.push([x + dx*t - dy*offset/d, -y - dy*t - dx*offset/d]);
    }
   }
   ROUTE_DEFS.push({name,type,width,nodes,loop});
  }
  const coast = 'scenic', pass = 'touge', main = 'arterial', street = 'street';
  // Uzun yarıçaplı çevre yolu. Şehir içi kavşaklar artık aynı kotta.
  road('Shuto Çevre Otoyolu','expressway',15.6,[
   [-1750,1680],[-1150,1920],[-620,2120],[-36,2220],[560,2140],[1420,1960],
   [2220,2020],[2790,1920],[3450,2020],[3970,2290],[4190,2740],[4080,3350],
   [4250,4030],[4000,4660],[3660,4860],[3430,5340],[3020,5700],[2370,5840],
   [1720,5660],[1190,5760],[620,5560],[60,5590],[-420,5440],[-1050,5570],
   [-1630,5390],[-2100,5480],[-2790,5210],[-3470,5380],[-4030,4900],
   [-4140,4300],[-3970,3800],[-4100,3240],[-3880,2640],[-3820,2050],
   [-3410,1690],[-2740,1580],[-2210,1790]],true);
  road('Minato Sahil Bulvarı',main,11.8,[
   [-36,2220],[60,2000],[270,1910],[480,1760],[890,1610],[1220,1670],[1600,1500],
   [1880,1580],[2260,1470],[2610,1510],[3000,1370],[3380,1480],[3760,1420],
   [4080,1650],[4440,1580],[4640,1860],[4540,2130],[4720,2440],[4600,2750],
   [4810,3170],[4630,3460],[4730,3910],[4500,4300],[4590,4610],[4400,4940],
   [4460,5270],[4110,5620],[3900,5490],[3430,5340]]);
  road('Ginza Merkez Bulvarı',main,12.4,[
   [-3880,2640],[-3440,2550],[-3040,2690],[-2620,2630],[-2260,2460],[-1720,2510],
   [-1300,2700],[-940,2540],[-480,2650],[100,2550],[640,2720],[1010,2510],
   [1580,2420],[1960,2580],[2380,2550],[2930,2740],[3340,2580],[3780,2650],[4190,2740],[4600,2750]]);
  road('Shibuya Yamaç Caddesi',main,11.4,[
   [-4100,3240],[-3620,3430],[-3160,3220],[-2800,3350],[-2380,3130],[-2050,3320],
   [-1610,3210],[-1260,3430],[-820,3300],[-380,3450],[180,3320],[510,3450],
   [920,3270],[1190,3440],[1560,3340],[1980,3120],[2390,3250],[2750,3100],
   [3140,3360],[3510,3250],[3800,3480],[4080,3350],[4630,3460]]);
  road('Sakura Teras Bulvarı',main,10.6,[
   [-4140,4300],[-3660,4460],[-3280,4220],[-2920,4400],[-2550,4250],[-2200,4480],
   [-1820,4370],[-1570,4130],[-1280,4120],[-1030,4330],[-760,4410],[-260,4210],
   [150,4380],[420,4280],[860,4500],[1210,4350],[1640,4510],[2020,4350],
   [2390,4500],[2780,4200],[3170,4430],[3590,4300],[4000,4660],[4590,4610]]);
  road('Kuroshio Ana Aksı',main,11.8,[
   [-36,2220],[-40,2340],[100,2550],[85,2720],[-75,2920],[0,3130],[180,3320],
   [195,3480],[40,3630],[-50,3910],[150,4160],[150,4380],[370,4640],[340,4810],
   [50,4960],[-35,5100],[80,5310],[60,5590]]);
  road('Liman-Merkez Caddesi',main,11,[
   [-1750,1680],[-1700,1950],[-1840,2220],[-1720,2510],[-1460,2800],[-1610,3210],
   [-1420,3530],[-1750,3850],[-1820,4370],[-1570,4650],[-1860,5010],[-1630,5390]]);
  road('Shotengai-Tapınak Yolu',main,10.8,[
   [1220,1670],[1420,1960],[1360,2220],[1580,2420],[1770,2760],[1560,3340],[1740,3680],
   [1590,3960],[1800,4200],[2020,4350],[1810,4740],[1930,5140],[1720,5660]]);
  road('Doğu Rıhtım-Sırt Yolu',coast,10.4,[
   [3380,1480],[3450,2020],[3230,2320],[3340,2580],[3010,2940],[3140,3360],[2990,3680],
   [3230,4040],[3170,4430],[3290,4650],[3130,4920],[3430,5340]]);
  road('Batı Falez Bulvarı',main,10.4,[
   [-3410,1690],[-3940,1450],[-4320,1550],[-4490,2050],[-4380,2410],[-4530,2810],
   [-4440,3280],[-4620,3550],[-4490,3910],[-4710,4410],[-4490,4680],[-4610,5130],
   [-4250,5610],[-3960,5790],[-3620,6140]]);
  road('Shitamachi Çarşı Halkası',street,9.2,[
   [1960,2580],[1910,2240],[2220,2020],[2500,2150],[2800,2110],[2930,2380],[2930,2740],
   [2750,3100],[2390,3250],[2040,2970]],true);
  road('Eski Liman Sokakları',street,9.2,[
   [-3040,2690],[-2890,2360],[-3000,2110],[-2740,1900],[-2350,2060],[-2100,2050],
   [-2260,2460],[-2080,2740],[-2380,3130],[-2670,2940]],true);
  road('Sakura Yamaç Virajları',coast,9.6,[
   [-1280,4120],[-1160,3970],[-890,3850],[-630,3970],[-370,3850],[-50,3910],[230,3810],[510,3900],
   [830,3840],[1120,4050],[1210,4350],[970,4640],[1190,4950],[920,5200],[500,5060],
   [50,4960],[-310,5210],[-700,5040],[-985,5180],[-1340,4890],[-1130,4570]],true);
  road('Batı Danchi Teras Yolu',coast,9.2,[
   [-3280,4220],[-3440,3900],[-3160,3680],[-2690,3890],[-2460,3720],[-2130,3870],[-2200,4480],
   [-2000,4750],[-2290,5010],[-2630,4840],[-2940,5010],[-3320,4790],[-3500,4610]],true);
  road('Tapınak ve Bambu Yolu',coast,9.6,[
   [2020,4350],[2160,3990],[2030,3730],[2270,3540],[2480,3520],[2650,3670],[2880,3570],
   [2990,3680],[2800,3950],[2780,4200],[2960,4500],[2770,4760],[2960,5150],[2690,5460],
   [2460,5250],[2170,5110],[2210,4770]],true);
  // Üç dar firkete dizisi, sırt geçişi ve batıdaki uzun iniş.
  road('Kuroshio Touge Kuzey Etabı',pass,9.8,[
   [-3620,6140],[-3400,6250],[-3050,6030],[-2910,6110],[-2760,6440],[-2470,6480],
   [-2220,6180],[-2090,6200],[-1910,6480],[-1750,6540],[-1520,6410],[-1300,6460],
   [-1140,6740],[-960,6860],[-680,6820],[-490,6540],[-350,6530],[-120,6800],
   [120,6880],[300,6800],[405,6750],[520,6740],[590,6780],[614,6835],[590,6890],[475,6930],
   [310,6940],[257,6970],[246,7018],[276,7064],[344,7080],[504,7060],[665,7090],[735,7150],
   [715,7220],[640,7250],[440,7230],[362,7270],[355,7330],[414,7380],[620,7390],
   [845,7310],[946,7140],[1060,7090],[1230,7150],[1420,7030],[1480,6810],[1690,6640],
   [1850,6660],[2060,6870],[2340,6900],[2590,6660],[2850,6790],[3090,6580],[3290,6670],
   [3500,6460],[3710,6570],[3900,6310],[3830,6050],[4110,5620]]);
  road('Zirve Seyir Geçidi',pass,9.8,[
   [-3470,5380],[-3300,5670],[-3020,5690],[-2700,5940],[-2540,5810],[-2430,5580],
   [-2220,5600],[-2070,5830],[-1880,5940],[-1730,5820],[-1510,5900],[-1340,6120],
   [-1120,6030],[-870,6120],[-620,5880],[-390,5940],[-210,6190],[80,6250],[340,6080],
   [530,6180],[650,6360],[790,6350],[975,6100],[1150,6060],[1290,6300],[1530,6220],
   [1610,6000],[1900,5840],[2180,6160],[2440,6070],[2550,6230],[2880,6040],[3020,5700]]);
  road('Falez Balıkçı Yolu',coast,9.6,[
   [-4320,1550],[-4170,1810],[-3820,2050],[-3480,2010],[-3250,2220],[-3440,2550],
   [-3380,2840],[-3620,3030],[-3620,3430],[-3800,3610],[-3970,3800],[-3840,4020],
   [-3660,4460],[-3780,4760],[-4030,4900],[-4250,5610]]);
  road('Minato Merkez Çemberi',main,11.6,[
   [-940,2540],[-740,2370],[-340,2440],[-40,2340],[300,2300],[670,2350],[1010,2510],
   [1120,2910],[920,3270],[890,3530],[510,3680],[40,3630],[-360,3720],[-720,3630],
   [-820,3300],[-1100,3030]],true);
  road('Kuroshio Nehir Yolu',coast,9.8,[
   [-620,2120],[-740,2370],[-480,2650],[-550,2920],[-340,3100],[-380,3450],[-360,3720],
   [-320,3970],[-260,4210],[-420,4540],[-220,4860],[-310,5210],[-420,5440],[-620,5880],
   [-510,6180],[-680,6460],[-680,6820],[-810,7110],[-620,7480]]);
  road('Kuzey Yayla Yolu',pass,9.6,[
   [-3960,5790],[-4180,6170],[-4020,6450],[-3630,6490],[-3410,6790],[-3190,6700],
   [-2890,6940],[-2510,6800],[-2270,7100],[-2050,6940],[-1810,7200],[-1560,7050],
   [-1340,7290],[-990,7240],[-620,7480],[-360,7350],[-110,7610],[150,7510],[414,7380],
   [780,7600],[1140,7430],[1390,7560],[1770,7310],[2240,7480],[2560,7270],[2880,7360],
   [3190,7120],[3500,7200],[3730,6890],[3710,6570]]);
  road('Doğu Bambu Sırtağı',coast,9.4,[
   [2260,1470],[2220,2020],[2380,2550],[2260,2830],[2390,3250],[2480,3520],[2530,3900],
   [2390,4500],[2530,4800],[2460,5250],[2370,5840],[2440,6070],[2310,6410],[2590,6660],[2560,7270]]);
  road('Batı Falez Şeridi',coast,9.6,[
   [-4490,2050],[-4660,2220],[-4620,2440],[-4750,2650],[-4660,2890],[-4820,3150],
   [-4720,3370],[-4900,3640],[-4810,3810],[-4930,4050],[-4710,4410],[-4970,4750],
   [-4860,4960],[-5020,5310],[-4770,5600],[-4460,5520],[-4250,5610]]);
  road('Merkez-Yamaç Çaprazı',street,9.8,[
   [-2620,2630],[-2380,2850],[-2080,2740],[-1810,2900],[-1460,2800],[-1100,3030],[-780,2970],
   [-340,3100],[0,3130],[280,2970],[580,3110],[920,3270],[1120,3640],[1340,3730],[1590,3960],[2160,3990]]);
  road('Minato Rıhtım Ringi',street,10.2,[
   [480,1760],[560,2140],[670,2350],[640,2720],[790,2860],[1120,2910],[1360,2660],[1360,2220],
   [1030,2030],[890,1610]],true);
  road('Akagi Firkete Tırmanışı',pass,10,[
   [60,5590],[170,5760],[370,5820],[490,5780],[615,5750],[685,5785],[690,5840],[645,5890],
   [510,5930],[340,6080],[190,6080],[80,6040],[-25,6030],[-70,6080],[-50,6140],[80,6250],
   [280,6320],[335,6370],[315,6440],[240,6460],[30,6390],[-98,6400],[-145,6450],
   [-120,6510],[10,6550],[170,6550],[300,6610],[405,6750]]);
  road('Mori Orman İnişi',pass,9.8,[
   [-1810,7200],[-1750,6930],[-1520,6810],[-1460,6750],[-1490,6680],[-1750,6540],
   [-1690,6360],[-1620,6270],[-1630,6220],[-1680,6180],[-1890,6200],[-1970,6140],
   [-1940,6050],[-1880,5940],[-1960,5710],[-2100,5480]]);
  road('Aso Orman Geçidi',pass,9.6,[
   [1190,5760],[1150,6060],[990,6250],[1010,6420],[1120,6470],[1290,6430],[1340,6480],
   [1320,6550],[1140,6610],[960,6600],[850,6640],[840,6720],[930,6770],[1140,6810],
   [1230,6930],[1230,7150],[1140,7430]]);
  road('Hinode Dağ Yolu',pass,9.6,[
   [-2790,5210],[-2650,5510],[-2700,5940],[-2830,6100],[-2760,6440],[-2850,6650],[-2890,6940]]);
  road('Higashi Sırtı',coast,9.8,[
   [3020,5700],[3340,5930],[3240,6150],[3360,6300],[3500,6460]]);
  road('Fener Sapağı',street,10,[[-4750,2650],[-4530,2810],[-4170,2640],[-3880,2640]]);
  road('Koy Geçidi',coast,10,[[-4930,4050],[-4490,3910],[-4140,4300]]);
  road('Kestane Yolu',street,10,[[-2740,1580],[-2740,1900],[-2890,2360],[-2620,2630],[-2670,2940],[-2800,3350],[-2690,3890],[-2920,4400],[-2940,5010],[-2790,5210]]);
  road('Yamaç Pazarı',street,9.6,[[-1150,1920],[-1200,2220],[-940,2540],[-780,2970],[-820,3300],[-890,3850],[-760,4410],[-880,4750],[-700,5040],[-1050,5570],[-1120,6030],[-1300,6460]]);
  road('Kızıl Akçaağaç Yolu',coast,10,[[3450,2020],[3780,2650],[3670,2990],[3510,3250],[3770,3890],[3590,4300],[3660,4860],[3900,5490]]);
  road('Deniz Feneri Caddesi',street,9.8,[[4080,1650],[3970,2290],[4190,2740]]);
  // Her rotayı yüksek çözünürlüklü spline segmentlerine böl ve 256m chunk + 32m fizik ızgarasına indeksle
  const routes = [];
  const allSegments = [];
  const chunkRoads = new Map(); // key: "cx,cz" -> segment[]
  const physGrid = new Map();   // key: (ix+16384)*32768 + (iz+16384) -> segment[]

  const physKey = (ix, iz) => (ix + 16384) * 32768 + (iz + 16384);
  const physCell = v => Math.floor(v / 32);

  function addToMap(map, k, val) {
   let arr = map.get(k);
   if (!arr) {
    arr = [];
    map.set(k, arr);
   }
   arr.push(val);
  }

  let totalLengthM = 0;

  for (let rIdx = 0; rIdx < ROUTE_DEFS.length; rIdx++) {
   const def = ROUTE_DEFS[rIdx];
   const spline = new T.CatmullRomCurve3(
    def.nodes.map(([x, z]) => new V(x, 0, z)),
    Boolean(def.loop)
   );
   spline.arcLengthDivisions = Math.max(2400,def.nodes.length*48);
   const length = spline.getLength();
   totalLengthM += length;

   // Firkete girişlerinde daha sık örnekleme.
   const stepM = def.type === 'touge' ? 3.2 : 5;
   const n = Math.max(8, Math.ceil(length / stepM));
   const pts = spline.getSpacedPoints(n);
   const route = {
    id: 100 + rIdx,
    name: def.name,
    type: def.type,
    width: def.width,
    halfW: def.width * 0.5,
    loop: Boolean(def.loop),
    length,
    pts
   };
   routes.push(route);

   const dirs = pts.map((p, i) =>
    pts[i === n ? (def.loop ? 1 : n) : i + 1]
     .clone()
     .sub(pts[i === 0 ? (def.loop ? n - 1 : 0) : i - 1])
     .normalize()
   );

   for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    const len = hypot(dx, dz) || 1;
    const seg = {
     ax: a.x, az: a.z, bx: b.x, bz: b.z,
     dx: dx / len, dz: dz / len, len,
     dax: dirs[i].x, daz: dirs[i].z,
     dbx: dirs[i + 1].x, dbz: dirs[i + 1].z,
     index: i, start: (i * length) / n,
     route
    };
    allSegments.push(seg);

    // 256m chunk indeksi (kenar taşmasını kapsamak için a ve b noktalarının chunk'ları)
    const minCx = Math.floor((min(a.x, b.x) - route.halfW - 14) / 256);
    const maxCx = Math.floor((max(a.x, b.x) + route.halfW + 14) / 256);
    const minCz = Math.floor((min(a.z, b.z) - route.halfW - 14) / 256);
    const maxCz = Math.floor((max(a.z, b.z) + route.halfW + 14) / 256);
    for (let cx = minCx; cx <= maxCx; cx++) {
     for (let cz = minCz; cz <= maxCz; cz++) {
      addToMap(chunkRoads, cx + ',' + cz, seg);
     }
    }

    // Geniş arama hücresi yalnızca yol kenarı ve arazi üretiminde kullanılır.
    const pMinX = physCell(min(a.x, b.x)-12), pMaxX = physCell(max(a.x,b.x)+12);
    const pMinZ = physCell(min(a.z, b.z)-12), pMaxZ = physCell(max(a.z,b.z)+12);
    for (let px=pMinX;px<=pMaxX;px++) for(let pz=pMinZ;pz<=pMaxZ;pz++)
     addToMap(physGrid,physKey(px,pz),seg);
   }
  }

  // Körfez bağlantı uzunluklarını toplama ekle
  for (const lk of BAY_LINKS) totalLengthM += abs(lk.zSouth - lk.zNorth);

  // Shinkansen Yüksek Hızlı Tren Hattı (kıyı ve merkez boyunca yükselmiş viyadük)
  const railPlan = new T.CatmullRomCurve3(
   [
    [-4650, -2950], [-3350, -2150], [-1850, -2080], [-250, -2180],
    [1350, -2020], [2950, -2180], [4280, -3080], [4120, -4950], [2850, -6180]
   ].map(([x, z]) => new V(x, max(22, JP.terrain.roadLevel(x, z) + 27), z)),
   false
  );


  // Arazi sorguları için ikinci, seyrek bir dizin. Her yol parçası bir
  // hücrede tutulur, böylece uzak tepelerdeki sorgular da sınırlı kalır.
  const wideGrid = new Map();
  for (const seg of allSegments) {
   addToMap(wideGrid,physKey(Math.floor(seg.ax/80),Math.floor(seg.az/80)),seg);
  }
  function nearestJapanRoad(x,z,range=76) {
   let best=range*range, found=null, px=0, pz=0;
   function search(list) {
    if (!list) return;
    for (let i=0; i<list.length; i++) {
     const s=list[i], u=x-s.ax, v=z-s.az;
     if(u*u+v*v>2*best+52) continue;
     const t=clamp(u*s.dx+v*s.dz,0,s.len);
     const dx=u-t*s.dx,dz=v-t*s.dz,d=dx*dx+dz*dz;
     if (d<best) { best=d; found=s; px=x-dx; pz=z-dz; }
    }
   }
   if(range<=12) search(physGrid.get(physKey(physCell(x),physCell(z))));
   else if(range===Infinity) search(allSegments);
   else {
    const r=range+6;
    for(let i=Math.floor((x-r)/80);i<=Math.floor((x+r)/80);i++)
     for(let j=Math.floor((z-r)/80);j<=Math.floor((z+r)/80);j++) search(wideGrid.get(physKey(i,j)));
   }
   return {seg:found,x:px,z:pz,d:found ? Math.sqrt(best) : Infinity};
  }
  const nearestJapanRoadGlobal=(x,z)=>nearestJapanRoad(x,z,Infinity);
  const {roadLevel}=JP.terrain;
  // Kavşakta ortak yüzey, açık yolda neredeyse yatay enkesit.
  // Virajlarda dış kenar en fazla %4 yükselir.
  function junctionDistance(x,z,route) {
   let best=40;
   for(let i=Math.floor((x-46)/80);i<=Math.floor((x+46)/80);i++)
    for(let j=Math.floor((z-46)/80);j<=Math.floor((z+46)/80);j++) {
     const list=wideGrid.get(physKey(i,j));
     if(!list) continue;
     for(const s of list) {
      if(s.route===route) continue;
      const u=x-s.ax,v=z-s.az,t=clamp(u*s.dx+v*s.dz,0,s.len);
      const d=(u-t*s.dx)**2+(v-t*s.dz)**2;
      if(d<best*best) best=Math.sqrt(d);
     }
    }
   for (const lk of BAY_LINKS) best=min(best,hypot(x-lk.x,max(0,lk.zNorth-z)));
   return best;
  }
  for (const s of allSegments) {
   s.junction=junctionDistance(s.ax,s.az,s.route);
   s.bank=clamp((s.dax*s.dbz-s.daz*s.dbx)/s.len*2.4,-.04,.04);
   s.level=roadLevel(s.ax,s.az);
  }
  let start=0;
  for(const route of routes) {
   const n=route.pts.length-1;
   for(let i=0;i<n;i++) {
    const s=allSegments[start+i];
    const next=i+1<n ? allSegments[start+i+1] : route.loop ? allSegments[start] : null;
    s.nextLevel=next ? next.level : roadLevel(s.bx,s.bz);
    s.nextJunction=next ? next.junction : junctionDistance(s.bx,s.bz,route);
    s.nextBank=next ? next.bank : s.bank;
   }
   start+=n;
  }
  function pavement(nr,x,z) {
   const s=nr.seg;
   if(!s) return roadLevel(x,z);
   const f=clamp(((x-s.ax)*s.dx+(z-s.az)*s.dz)/s.len,0,1);
   const weight=smooth((s.junction+(s.nextJunction-s.junction)*f-14)/25);
   const cross=s.dx*(z-nr.z)-s.dz*(x-nr.x);
   const level=s.level+(s.nextLevel-s.level)*f-cross*(s.bank+(s.nextBank-s.bank)*f);
   if(weight>=1) return level;
   const common=roadLevel(x,z);
   return common+(level-common)*weight;
  }
  JP.surface={nearestJapanRoad,pavement};
  // Çevredeki tepeleri de tarayarak ray ve viyadük için açıklık bırak.
  const track = railPlan.getSpacedPoints(560);
  for(const p of track) {
   p.y=max(roadLevel(p.x,p.z),japanTerrain(p.x,p.z),
    japanTerrain(p.x+6,p.z),japanTerrain(p.x-6,p.z))+14;
  }
  for(let i=1;i<track.length;i++) track[i].y=max(track[i].y,track[i-1].y-1.8);
  for(let i=track.length-2;i>=0;i--) track[i].y=max(track[i].y,track[i+1].y-1.8);
  const railSpline=new T.CatmullRomCurve3(track);
  railSpline.arcLengthDivisions=4800;
  const trackGrid=new Map();
  for(const p of railSpline.getSpacedPoints(1750)) {
   addToMap(trackGrid,physKey(physCell(p.x),physCell(p.z)),p);
  }
  function besideRail(x,z,r) {
   for(let i=physCell(x-r);i<=physCell(x+r);i++)
    for(let j=physCell(z-r);j<=physCell(z+r);j++) {
     const pts=trackGrid.get(physKey(i,j));
     if(pts && pts.some(p=>(p.x-x)**2+(p.z-z)**2<r*r)) return true;
    }
   return false;
  }

  function japanHeightAt(x,z,existingTerrainFn) {
   const bay=queryBayLink(x,z,existingTerrainFn);
   if(bay) return bay.y;
   const nr=nearestJapanRoad(x,z,12);
   if(nr.seg && nr.d<=nr.seg.route.halfW+2.8) return pavement(nr,x,z);
   return japanTerrain(x,z);
  }

  return {
   pavement, besideRail,
   BAY_LINKS,
   routes,
   allSegments,
   chunkRoads,
   railSpline,
   totalLengthKm: totalLengthM / 1000,
   queryBayLink,
   bayLinkHeight,
   bayLinkTunnelFactor,
   nearestJapanRoad,
   nearestJapanRoadGlobal,
   japanHeightAt
  };
 }

 JP.buildRoadNetwork = buildRoadNetwork;
})(window);


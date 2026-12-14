'use strict';
(function (root) {
 const VIRAJ = (root.VIRAJ = root.VIRAJ || {});
 const SETTINGS_KEY = 'viraj_settings_v1';

 const DEFAULT_SETTINGS = {
  quality: 'auto',        // 'auto' | 'high' | 'low'
  slideCollision: false,  // false = klasik duruş, true = 2-daire kapsül + kayma
  powerDrift: false       // false = klasik sürüş, true = gaz+el freni güç kayması + arazi tutuşu
 };

 function loadSettings() {
  try {
   const raw = root.localStorage && root.localStorage.getItem(SETTINGS_KEY);
   if (!raw) return Object.assign({}, DEFAULT_SETTINGS);
   const parsed = JSON.parse(raw);
   return {
    quality: ['auto', 'high', 'low'].includes(parsed.quality) ? parsed.quality : 'auto',
    slideCollision: Boolean(parsed.slideCollision),
    powerDrift: Boolean(parsed.powerDrift)
   };
  } catch (_) {
   return Object.assign({}, DEFAULT_SETTINGS);
  }
 }

 function saveSettings(settings) {
  try {
   if (root.localStorage) root.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (_) {
   // file:// veya gizli modda localStorage kısıtlı olabilir.
  }
 }

 function resolveProfile(renderer, quality) {
  const maxGpuTex = renderer && renderer.capabilities ? renderer.capabilities.maxTextureSize : 4096;
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;
  const lowRam = typeof navigator !== 'undefined' && navigator.deviceMemory && navigator.deviceMemory <= 4;
  const smallScreen = Math.min(root.innerWidth || 1280, root.innerHeight || 720) < 600;
  const autoLow = coarse || lowRam || smallScreen || maxGpuTex < 4096;
  const lowMem = quality === 'low' || (quality === 'auto' && autoLow);

  return {
   lowMem,
   maxGpuTex,
   skyMaxW: Math.min(maxGpuTex, lowMem ? 2048 : 4096),
   texMaxSize: Math.min(maxGpuTex, lowMem ? 512 : 1024),
   atlasMaxW: Math.min(maxGpuTex, lowMem ? 1024 : 2048),
   shadowSize: lowMem ? 2048 : 4096,
   cubeSize: lowMem ? 128 : 256,
   cubeDistSq: lowMem ? 16 : 6.25,
   cubeInterval: lowMem ? 2 : 1,
   pixelRatioCap: lowMem ? 1.25 : 1.6,
   anisotropy: lowMem ? 4 : 8,
   minimapAtlasSize: lowMem ? 800 : 1200
  };
 }

 function createRng(initialSeed) {
  let seed = initialSeed || 278;
  return function rand() {
   seed = (seed * 16807) % 2147483647;
   return seed / 2147483647;
  };
 }

 function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
 }

 function smooth(t) {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
 }

 // Arazi, yollar, süspansiyon ve kamera tarafından paylaşılan sürekli yükseklik alanı.
 function height(x, z) {
  const u = x + 480;
  const border = smooth((Math.max(Math.abs(z), x) - 550) / 50);
  return (
   -10 * border +
   (1 - border) *
    (6 +
     0.068 * u +
     smooth((u + 30) / 220) *
      (9 * Math.sin(z / 97) + 8 * Math.cos((x + z) / 93) + 7 * Math.sin((x - z) / 108)) +
     30 * Math.exp(-((x - 311) ** 2 + (z + 231) ** 2) / 47000) +
     4 * Math.sin(z / 70 + x / 94) -
     0.37 * Math.max(0, -u - 15))
  );
 }

 function slope(x, z, a) {
  const u = Math.sin(a) * 2;
  const v = Math.cos(a) * 2;
  return Math.atan((height(x - u, z - v) - height(x + u, z + v)) / 4);
 }

 VIRAJ.state = {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  resolveProfile,
  createRng,
  clamp,
  smooth,
  height,
  slope
 };
})(window);


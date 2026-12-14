'use strict';
(function (root) {
 const VIRAJ = (root.VIRAJ = root.VIRAJ || {});

 function base64ToBytes(b64) {
  if (typeof Uint8Array.fromBase64 === 'function') {
   return Uint8Array.fromBase64(b64);
  }
  const bin = atob(b64);
  const len = bin.length;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) out[i] = bin.charCodeAt(i);
  return out;
 }

 function decodeImage(blob) {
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

 function downscaleIfNeeded(img, maxW, maxH) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (w <= maxW && h <= maxH) return img;
  const scale = Math.min(maxW / w, maxH / h);
  const tw = Math.max(1, Math.round(w * scale));
  const th = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = tw;
  canvas.height = th;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, tw, th);
  return canvas;
 }

 function targetLimit(name, profile) {
  if (name === 'sky') return [profile.skyMaxW, profile.skyMaxW];
  if (name === 'pines' || name === 'herbs') return [profile.atlasMaxW, profile.atlasMaxW];
  return [profile.texMaxSize, profile.texMaxSize];
 }

 // Sıralı, düşük pik bellekli WebP çözücü; createImageBitmap flipY uyumsuzluklarından kaçınır.
 async function loadTextures(renderer, profile, onProgress) {
  const T = root.THREE;
  const source = root.ROAD_TEXTURES;
  if (!source) throw new Error('ROAD_TEXTURES bulunamadı');

  const names = Object.keys(source);
  const images = {};
  const maxAniso = Math.min(profile.anisotropy, renderer.capabilities.getMaxAnisotropy());

  for (let i = 0; i < names.length; i++) {
   const name = names[i];
   const b64 = source[name];
   delete source[name]; // Ham base64 string'i anında serbest bırak.

   if (onProgress) onProgress(i + 1, names.length, name);

   const raw = base64ToBytes(b64);
   const blob = new Blob([raw], { type: 'image/webp' });
   const img = await decodeImage(blob);
   const [maxW, maxH] = targetLimit(name, profile);
   const texSource = downscaleIfNeeded(img, maxW, maxH);

   const t = new T.Texture(texSource);
   t.flipY = true;
   t.needsUpdate = true;
   if (!name.endsWith('N')) t.colorSpace = T.SRGBColorSpace;
   t.wrapS = T.RepeatWrapping;
   t.wrapT = name === 'sky' ? T.ClampToEdgeWrapping : T.RepeatWrapping;
   t.anisotropy = maxAniso;
   images[name] = t;

   // Yükleme animasyonunun donmaması için ana iş parçacığına nefes ver.
   await new Promise(resolve => setTimeout(resolve, 0));
  }

  delete root.ROAD_TEXTURES;
  return images;
 }

 VIRAJ.loadTextures = loadTextures;
})(window);


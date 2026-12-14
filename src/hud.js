'use strict';
(function (root) {
 const VIRAJ = (root.VIRAJ = root.VIRAJ || {});

 function createHud(world, profile, settings, actions) {
  const $ = id => document.getElementById(id);
  const { sin, cos, max } = Math;
  const PI = Math.PI;
  const tau = 2 * PI;
  const { height } = VIRAJ.state;
  const orange = '#ffb334';

  const mapCanvas = $('map');
  const dialCanvas = $('dial');
  const lapEl = $('lap');
  const mobileRouteEl = $('route-pill');
  const toastEl = $('toast');
  const overlayEl = $('overlay');
  const soundBtn = $('sound');
  const wavesPath = $('waves');
  const touchBtns = Array.from(document.querySelectorAll('[data-k]'));

  const map = mapCanvas.getContext('2d');
  const dial = dialCanvas.getContext('2d');
  map.scale(2, 2);
  map.translate(105, 105);
  dial.scale(2, 2);
  dial.translate(120, 120);

  function circle(c, r, col, width, a, b) {
   c.beginPath();
   c.arc(0, 0, r, a === undefined ? 0 : a, b === undefined ? tau : b);
   c.fillStyle = c.strokeStyle = col;
   c.lineWidth = width || 1;
   if (width) c.stroke();
   else c.fill();
  }
  function label(c, t, x, y, font, color) {
   c.fillStyle = color || '#fff';
   c.textAlign = 'center';
   c.font = font;
   c.fillText(t, x, y);
  }

  // Statik hız göstergesi arka planını ve 45 çizgiyi tek seferlik offscreen canvas'a önbellekle
  const dialBg = document.createElement('canvas');
  dialBg.width = 480;
  dialBg.height = 480;
  const bg = dialBg.getContext('2d');
  bg.scale(2, 2);
  bg.translate(120, 120);
  circle(bg, 112, '#0b1925de');
  circle(bg, 111, '#ffffff66', 1.4);
  const arcStart = PI * 0.76;
  const arcEnd = PI * 2.24;
  circle(bg, 99, '#ffffff45', 6, arcStart, arcEnd);
  for (let i = 0; i <= 44; i++) {
   const t = arcStart + ((arcEnd - arcStart) * i) / 44;
   const r = i % 4 ? 87 : 81;
   bg.beginPath();
   bg.moveTo(cos(t) * r, sin(t) * r);
   bg.lineTo(cos(t) * 92, sin(t) * 92);
   bg.strokeStyle = i >= 38 ? '#ff6646' : '#fff';
   bg.lineWidth = i % 4 ? 1 : 2.4;
   bg.stroke();
  }
  label(bg, 'KM/H', 0, 42, 'bold 13px Arial', '#cbd6db');

  // Bellek dostu harita atlası (2400 yerine 1200 / mobilde 800)
  const atlasSize = profile.minimapAtlasSize;
  const atlas = document.createElement('canvas');
  atlas.width = atlas.height = atlasSize;
  const actx = atlas.getContext('2d');
  const atlasScale = atlasSize / 1200;
  actx.scale(atlasScale, atlasScale);
  actx.translate(600, 600);
  for (let x = -600; x < 600; x += 6) {
   for (let z = -600; z < 600; z += 6) {
    const h = height(x, z);
    actx.fillStyle = h < -5 ? '#185578' : 'hsl(150,22%,' + (19 + h * 0.18) + '%)';
    actx.fillRect(x, z, 6, 6);
   }
  }
  for (let i = 0; i < world.routes.length; i++) {
   const r = world.routes[i];
   actx.beginPath();
   for (let j = 0; j < r.pts.length; j++) actx.lineTo(r.pts[j].x, r.pts[j].z);
   actx.strokeStyle = '#152b32';
   actx.lineWidth = 17;
   actx.stroke();
   actx.strokeStyle = r.loop ? orange : '#edf3ed';
   actx.lineWidth = 10;
   actx.stroke();
  }

  let wide = false;
  let toastTimer = null;
  let lastRouteText = '';

  function toast(t) {
   toastEl.textContent = t;
   toastEl.hidden = false;
   clearTimeout(toastTimer);
   toastTimer = setTimeout(() => {
    toastEl.hidden = true;
   }, 1900);
  }

  function clearTouchHeld() {
   for (let i = 0; i < touchBtns.length; i++) touchBtns[i].classList.remove('held');
  }

  function updateSoundUi(isOn) {
   wavesPath.setAttribute('d', isOn ? 'M16 8q4 4 0 8M19 5q7 7 0 14' : 'M16 9l6 6m0-6-6 6');
   soundBtn.classList.toggle('on', isOn);
   soundBtn.setAttribute('aria-pressed', String(isOn));
  }

  function toggleMap() {
   wide = !wide;
   mapCanvas.setAttribute('aria-pressed', String(wide));
   toast(wide ? 'Bölge haritası' : 'Yakın harita');
  }

  // Duraklatma ekranındaki isteğe bağlı sürüş & grafik ayarları
  const optQuality = $('opt-quality');
  const optCollision = $('opt-collision');
  const optDrift = $('opt-drift');

  const qualityLabels = { auto: 'Oto', high: 'Yüksek', low: 'Düşük bellek' };
  function syncSettingsUi() {
   if (optQuality) {
    const activeTag = settings.quality === 'auto' ? (profile.lowMem ? ' (Düşük)' : ' (Yüksek)') : '';
    optQuality.textContent = qualityLabels[settings.quality] + activeTag;
   }
   if (optCollision) {
    optCollision.textContent = settings.slideCollision ? 'Akıcı kayma' : 'Klasik';
    optCollision.classList.toggle('on', settings.slideCollision);
    optCollision.setAttribute('aria-pressed', String(settings.slideCollision));
   }
   if (optDrift) {
    optDrift.textContent = settings.powerDrift ? 'Güçlü drift' : 'Klasik';
    optDrift.classList.toggle('on', settings.powerDrift);
    optDrift.setAttribute('aria-pressed', String(settings.powerDrift));
   }
  }
  syncSettingsUi();

  if (optQuality) {
   optQuality.addEventListener('click', () => {
    const order = ['auto', 'high', 'low'];
    settings.quality = order[(order.indexOf(settings.quality) + 1) % order.length];
    VIRAJ.state.saveSettings(settings);
    syncSettingsUi();
    toast('Grafik profili kaydedildi (tam etki için yenile)');
   });
  }
  if (optCollision) {
   optCollision.addEventListener('click', () => {
    settings.slideCollision = !settings.slideCollision;
    VIRAJ.state.saveSettings(settings);
    syncSettingsUi();
    toast(settings.slideCollision ? 'Akıcı çarpışma (kapsül + kayma)' : 'Klasik çarpışma');
   });
  }
  if (optDrift) {
   optDrift.addEventListener('click', () => {
    settings.powerDrift = !settings.powerDrift;
    VIRAJ.state.saveSettings(settings);
    syncSettingsUi();
    toast(settings.powerDrift ? 'Güçlü drift açık' : 'Klasik sürüş hissi');
   });
  }

  // Gezinme düğmeleri (tıklama sonrası klavye odağını bırakır)
  function bindBtn(id, fn) {
   const el = $(id);
   if (!el) return;
   el.addEventListener('click', () => {
    fn();
    el.blur();
   });
  }

  bindBtn('pause', actions.onPause);
  bindBtn('go', actions.onPause);
  bindBtn('restart', actions.onRestart);
  bindBtn('cam', actions.onCam);
  bindBtn('reset', actions.onReset);
  bindBtn('sound', () => updateSoundUi(actions.onSound()));

  mapCanvas.addEventListener('click', toggleMap);
  mapCanvas.addEventListener('keydown', e => {
   if (e.code === 'Enter' || e.code === 'Space') {
    e.preventDefault();
    toggleMap();
   }
  });

  // Klavye kısayolları — Ctrl/Meta/Alt tarayıcı kısayollarıyla çakışmaz
  const keys = new Set();
  const shortcuts = { KeyH: 'map', KeyC: 'cam', KeyR: 'reset', KeyM: 'sound', Escape: 'pause', KeyP: 'pause' };

  root.addEventListener('keydown', e => {
   if (e.ctrlKey || e.metaKey || e.altKey) return;
   if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
   const paused = actions.isPaused();
   if (!e.repeat && shortcuts[e.code] && (!paused || e.code === 'KeyP' || e.code === 'Escape')) {
    const target = $(shortcuts[e.code]);
    if (target) target.click();
   }
   if (!paused) keys.add(e.code);
  });

  root.addEventListener('keyup', e => {
   keys.delete(e.code);
  });

  root.addEventListener('blur', () => {
   keys.clear();
   clearTouchHeld();
   actions.onBlur();
  });

  // Çoklu dokunmatik kontroller (pointerup / pointercancel / lostpointercapture güvenli)
  touchBtns.forEach(b => {
   const activePointers = new Set();
   const release = id => {
    if (id !== undefined) activePointers.delete(id);
    else activePointers.clear();
    if (activePointers.size === 0) {
     keys.delete(b.dataset.k);
     b.classList.remove('held');
    }
   };
   b.addEventListener('pointerdown', e => {
    e.preventDefault();
    try { b.setPointerCapture(e.pointerId); } catch (_) {}
    activePointers.add(e.pointerId);
    keys.add(b.dataset.k);
    b.classList.add('held');
   });
   b.addEventListener('pointerup', e => release(e.pointerId));
   b.addEventListener('pointercancel', e => release(e.pointerId));
   b.addEventListener('lostpointercapture', e => release(e.pointerId));
  });

  function getInput() {
   const pressed = (a, b) => keys.has(a) || keys.has(b);
   return {
    gas: pressed('KeyW', 'ArrowUp'),
    stop: pressed('KeyS', 'ArrowDown'),
    lock: keys.has('Space'),
    turn: +pressed('KeyA', 'ArrowLeft') - +pressed('KeyD', 'ArrowRight')
   };
  }

  function setPausedUi(isPaused) {
   keys.clear();
   clearTouchHeld();
   overlayEl.hidden = !isPaused;
   if (isPaused) {
    syncSettingsUi();
    const goBtn = $('go');
    if (goBtn) goBtn.focus({ preventScroll: true });
   }
  }

  function draw(pos, physState, near) {
   // Yalnızca metin değiştiğinde DOM güncellemesi yap
   const routeText = (near.d < 8 && near.seg ? near.seg.route.name : 'Arazi') + '  •  ' + Math.round(pos.y + 5) + ' m';
   if (routeText !== lastRouteText) {
    lastRouteText = routeText;
    if (lapEl) lapEl.textContent = routeText;
    if (mobileRouteEl) mobileRouteEl.textContent = routeText;
   }

   // Mini harita
   const c = map;
   c.clearRect(-105, -105, 210, 210);
   circle(c, 99, '#091e2ad9');
   circle(c, 98, '#ffffff88', 1.5);
   c.save();
   c.beginPath();
   c.arc(0, 0, 94, 0, tau);
   c.clip();
   if (wide) {
    c.drawImage(atlas, -84, -84, 168, 168);
    c.translate(pos.x * 0.14, pos.z * 0.14);
    c.rotate(-physState.yaw);
    c.scale(0.66, 0.66);
   } else {
    c.rotate(physState.yaw);
    c.scale(0.55, 0.55);
    c.translate(-pos.x, -pos.z);
    c.drawImage(atlas, -600, -600, 1200, 1200);
   }
   c.beginPath();
   c.moveTo(0, -14);
   c.lineTo(10, 11);
   c.lineTo(0, 6);
   c.lineTo(-10, 11);
   c.closePath();
   c.strokeStyle = '#182631';
   c.lineWidth = 4;
   c.stroke();
   c.fillStyle = 'white';
   c.fill();
   c.restore();
   label(c, 'K', wide ? 0 : 84 * sin(physState.yaw), wide ? -80 : -84 * cos(physState.yaw) + 4, 'bold 12px Arial');

   // Hız göstergesi (statik zemin offscreen önbellekten kopyalanır)
   const d = dial;
   d.clearRect(-120, -120, 240, 240);
   d.drawImage(dialBg, -120, -120, 240, 240);

   const { km, gear } = VIRAJ.computeGearAndRpm(physState.speed);
   const ratio = Math.min(1, max(0.018, km / 220));
   circle(d, 99, orange, 6, arcStart, arcStart + (arcEnd - arcStart) * ratio);
   label(d, gear, 0, -42, 'italic bold 21px Arial', orange);
   label(d, km, 0, 20, 'italic 900 68px Arial');
   label(d, (physState.dist / 1000).toFixed(2).replace('.', ',') + ' km', 0, 79, 'bold 15px Arial');
  }

  return {
   draw,
   toast,
   getInput,
   setPausedUi,
   updateSoundUi
  };
 }

 VIRAJ.createHud = createHud;
})(window);


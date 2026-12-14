'use strict';
(function (root) {
 const VIRAJ = (root.VIRAJ = root.VIRAJ || {});

 // Sürekli hız tabanlı vites oranları (km/h eşikleri: 0..220).
 const GEAR_BANDS = [
  [0, 40],
  [34, 78],
  [70, 116],
  [108, 154],
  [146, 192],
  [184, 224]
 ];

 function computeGearAndRpm(speedMs) {
  const kmhExact = Math.abs(speedMs) * 3.6;
  const km = Math.round(kmhExact);
  if (speedMs < -0.05) {
   return { km, gear: 'R', rpm: Math.min(1, kmhExact / 56) };
  }
  if (kmhExact < 0.4) {
   return { km: 0, gear: 'N', rpm: 0.08 };
  }
  let idx = 0;
  for (let i = 0; i < GEAR_BANDS.length; i++) {
   if (kmhExact >= GEAR_BANDS[i][0]) idx = i;
  }
  const [lo, hi] = GEAR_BANDS[idx];
  const span = Math.max(1, hi - lo);
  const raw = (kmhExact - lo) / span;
  const rpm = Math.max(0.18, Math.min(0.98, 0.2 + raw * 0.76));
  return { km, gear: String(idx + 1), rpm };
 }

 function createAudio() {
  const AudioCtx = root.AudioContext || root.webkitAudioContext;
  let ctx = null;
  let mainOsc = null;
  let subOsc = null;
  let engineFilter = null;
  let engineGain = null;
  let tireFilter = null;
  let tireGain = null;
  let enabled = false;
  let paused = false;
  let lastImpactAt = 0;

  function ensureContext() {
   if (ctx || !AudioCtx) return Boolean(ctx);
   ctx = new AudioCtx();

   mainOsc = ctx.createOscillator();
   mainOsc.type = 'sawtooth';
   subOsc = ctx.createOscillator();
   subOsc.type = 'triangle';

   engineFilter = ctx.createBiquadFilter();
   engineFilter.type = 'lowpass';
   engineFilter.frequency.value = 320;
   engineFilter.Q.value = 1.6;

   engineGain = ctx.createGain();
   engineGain.gain.value = 0;

   const subGain = ctx.createGain();
   subGain.gain.value = 0.55;

   mainOsc.connect(engineFilter);
   subOsc.connect(subGain).connect(engineFilter);
   engineFilter.connect(engineGain).connect(ctx.destination);
   mainOsc.start();
   subOsc.start();

   // Kayma / drift lastik sesi için filtrelenmiş beyaz gürültü döngüsü.
   const bufLen = ctx.sampleRate;
   const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
   const ch = noiseBuf.getChannelData(0);
   for (let i = 0; i < bufLen; i++) ch[i] = Math.random() * 2 - 1;
   const noiseSrc = ctx.createBufferSource();
   noiseSrc.buffer = noiseBuf;
   noiseSrc.loop = true;

   tireFilter = ctx.createBiquadFilter();
   tireFilter.type = 'bandpass';
   tireFilter.frequency.value = 1250;
   tireFilter.Q.value = 3.2;

   tireGain = ctx.createGain();
   tireGain.gain.value = 0;

   noiseSrc.connect(tireFilter).connect(tireGain).connect(ctx.destination);
   noiseSrc.start();
   return true;
  }

  function syncPowerState() {
   if (!ctx) return;
   const active = enabled && !paused;
   if (active) {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
   } else {
    if (engineGain) engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.025);
    if (tireGain) tireGain.gain.setTargetAtTime(0, ctx.currentTime, 0.025);
    if (ctx.state === 'running') {
     setTimeout(() => {
      if (ctx && (!enabled || paused) && ctx.state === 'running') {
       ctx.suspend().catch(() => {});
      }
     }, 90);
    }
   }
  }

  function toggle() {
   if (!ensureContext()) return false;
   enabled = !enabled;
   syncPowerState();
   return enabled;
  }

  function setPaused(isPaused) {
   paused = Boolean(isPaused);
   syncPowerState();
  }

  function update(speedMs, throttle, slipAmount, onRoad) {
   if (!ctx || !enabled || paused || ctx.state !== 'running') return;
   const now = ctx.currentTime;
   const { km, rpm } = computeGearAndRpm(speedMs);
   const baseFreq = 38 + rpm * 102 + km * 0.16;
   mainOsc.frequency.setTargetAtTime(baseFreq, now, 0.055);
   subOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.055);

   const load = throttle ? 1 : 0;
   const cutoff = 230 + rpm * 520 + load * 240;
   engineFilter.frequency.setTargetAtTime(cutoff, now, 0.07);

   const vol = 0.017 + rpm * 0.018 + load * 0.011;
   engineGain.gain.setTargetAtTime(vol, now, 0.05);

   const slip = Math.max(0, Math.min(1, slipAmount));
   tireFilter.frequency.setTargetAtTime(onRoad ? 1180 + slip * 420 : 480 + slip * 220, now, 0.06);
   tireGain.gain.setTargetAtTime(slip > 0.06 ? slip * (onRoad ? 0.032 : 0.024) : 0, now, 0.045);
  }

  function playImpact(intensity) {
   if (!ctx || !enabled || paused || ctx.state !== 'running') return;
   const now = ctx.currentTime;
   if (now - lastImpactAt < 0.18) return;
   lastImpactAt = now;

   const osc = ctx.createOscillator();
   const g = ctx.createGain();
   osc.type = 'sine';
   const str = Math.max(0.15, Math.min(1, intensity || 0.4));
   osc.frequency.setValueAtTime(115 * (0.8 + str * 0.4), now);
   osc.frequency.exponentialRampToValueAtTime(34, now + 0.14);
   g.gain.setValueAtTime(0.09 * str, now);
   g.gain.exponentialRampToValueAtTime(0.0005, now + 0.15);
   osc.connect(g).connect(ctx.destination);
   osc.start(now);
   osc.stop(now + 0.16);
  }

  return {
   toggle,
   setPaused,
   update,
   playImpact,
   isEnabled: () => enabled,
   computeGearAndRpm
  };
 }

 VIRAJ.createAudio = createAudio;
 VIRAJ.computeGearAndRpm = computeGearAndRpm;
})(window);


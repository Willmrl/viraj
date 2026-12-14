'use strict';
(function (root) {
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
  const raw = (kmhExact - lo) / Math.max(1, hi - lo);
  const rpm = Math.max(0.18, Math.min(0.98, 0.2 + raw * 0.76));
  return { km, gear: String(idx + 1), rpm };
 }

 function createVirajAudio() {
  const AudioCtx = root.AudioContext || root.webkitAudioContext;
  let ctx = null;
  let mainOsc = null;
  let subOsc = null;
  let engineFilter = null;
  let engineGain = null;
  let tunnelWet = null;
  let tireFilter = null;
  let tireGain = null;
  let windFilter = null;
  let windGain = null;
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
   engineFilter.connect(engineGain);
   engineGain.connect(ctx.destination);

   // Avrasya Tüneli akustik yankı hattı
   const delay = ctx.createDelay(0.25);
   delay.delayTime.value = 0.068;
   const fb = ctx.createGain();
   fb.gain.value = 0.36;
   const echoFilter = ctx.createBiquadFilter();
   echoFilter.type = 'bandpass';
   echoFilter.frequency.value = 740;
   echoFilter.Q.value = 0.9;
   tunnelWet = ctx.createGain();
   tunnelWet.gain.value = 0;

   engineGain.connect(delay);
   delay.connect(echoFilter).connect(fb).connect(delay);
   echoFilter.connect(tunnelWet).connect(ctx.destination);

   mainOsc.start();
   subOsc.start();

   // Paylaşımlı beyaz gürültü tamponu (lastik kayması + rüzgâr)
   const bufLen = ctx.sampleRate;
   const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
   const ch = noiseBuf.getChannelData(0);
   for (let i = 0; i < bufLen; i++) ch[i] = Math.random() * 2 - 1;

   const tireSrc = ctx.createBufferSource();
   tireSrc.buffer = noiseBuf;
   tireSrc.loop = true;
   tireFilter = ctx.createBiquadFilter();
   tireFilter.type = 'bandpass';
   tireFilter.frequency.value = 1250;
   tireFilter.Q.value = 3.2;
   tireGain = ctx.createGain();
   tireGain.gain.value = 0;
   tireSrc.connect(tireFilter).connect(tireGain).connect(ctx.destination);
   tireSrc.start();

   const windSrc = ctx.createBufferSource();
   windSrc.buffer = noiseBuf;
   windSrc.loop = true;
   windFilter = ctx.createBiquadFilter();
   windFilter.type = 'lowpass';
   windFilter.frequency.value = 420;
   windGain = ctx.createGain();
   windGain.gain.value = 0;
   windSrc.connect(windFilter).connect(windGain).connect(ctx.destination);
   windSrc.start();

   return true;
  }

  function syncPower() {
   if (!ctx) return;
   const active = enabled && !paused;
   if (active) {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
   } else {
    const now = ctx.currentTime;
    if (engineGain) engineGain.gain.setTargetAtTime(0, now, 0.025);
    if (tireGain) tireGain.gain.setTargetAtTime(0, now, 0.025);
    if (windGain) windGain.gain.setTargetAtTime(0, now, 0.025);
    if (ctx.state === 'running') {
     setTimeout(() => {
      if (ctx && (!enabled || paused) && ctx.state === 'running') {
       ctx.suspend().catch(() => {});
      }
     }, 95);
    }
   }
  }

  function toggle() {
   if (!ensureContext()) return false;
   enabled = !enabled;
   syncPower();
   return enabled;
  }

  function setPaused(isPaused) {
   paused = Boolean(isPaused);
   syncPower();
  }

  function update(speedMs, throttle, slipAmount, onRoad, tunnelFactor, gearbox, boost = 0) {
   if (!ctx || !enabled || paused || ctx.state !== 'running') return;
   const now = ctx.currentTime;
   const { km, rpm } = gearbox || computeGearAndRpm(speedMs);
   const baseFreq = 38 + rpm * 102 + km * 0.16;
   mainOsc.frequency.setTargetAtTime(baseFreq, now, 0.055);
   subOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.055);

   const load = throttle ? 1 : 0;
   const cutoff = 230 + rpm * 520 + load * 240;
   engineFilter.frequency.setTargetAtTime(cutoff, now, 0.07);
   engineGain.gain.setTargetAtTime(0.017 + rpm * 0.018 + load * 0.011, now, 0.05);

   // Tünel içi yankı yoğunluğu
   tunnelWet.gain.setTargetAtTime(Math.max(0, Math.min(1, tunnelFactor || 0)) * 0.45, now, 0.08);

   // Lastik / zemin kayma sesi
   const slip = Math.max(0, Math.min(1, slipAmount));
   tireFilter.frequency.setTargetAtTime(onRoad ? 1180 + slip * 420 : 470 + slip * 220, now, 0.06);
   tireGain.gain.setTargetAtTime(slip > 0.06 ? slip * (onRoad ? 0.032 : 0.024) : 0, now, 0.045);

   // Yüksek hızda rüzgâr sesi (> 90 km/h)
   const windAmt = Math.max(0, Math.min(1, (km - 90) / 130));
   windFilter.frequency.setTargetAtTime(360 + windAmt * 620 + boost * 1900, now, 0.1);
   windGain.gain.setTargetAtTime(windAmt * windAmt * 0.016 * (1 - (tunnelFactor || 0) * 0.5) + boost * .056, now, 0.1);
  }

  function playImpact(intensity) {
   if (!ctx || !enabled || paused || ctx.state !== 'running') return;
   const now = ctx.currentTime;
   if (now - lastImpactAt < 0.18) return;
   lastImpactAt = now;
   const osc = ctx.createOscillator();
   const g = ctx.createGain();
   const str = Math.max(0.15, Math.min(1, intensity || 0.4));
   osc.type = 'sine';
   osc.frequency.setValueAtTime(112 * (0.8 + str * 0.4), now);
   osc.frequency.exponentialRampToValueAtTime(34, now + 0.14);
   g.gain.setValueAtTime(0.09 * str, now);
   g.gain.exponentialRampToValueAtTime(0.0005, now + 0.15);
   osc.connect(g).connect(ctx.destination);
   osc.start(now);
   osc.stop(now + 0.16);
  }

  function playChime(highTone) {
   if (!ctx || !enabled || paused || ctx.state !== 'running') return;
   const now = ctx.currentTime;
   const notes = highTone ? [587.3, 880] : [523.25, 659.25];
   notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now + idx * 0.075);
    g.gain.setValueAtTime(0.0001, now + idx * 0.075);
    g.gain.linearRampToValueAtTime(0.045, now + idx * 0.075 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0005, now + idx * 0.075 + 0.24);
    osc.connect(g).connect(ctx.destination);
    osc.start(now + idx * 0.075);
    osc.stop(now + idx * 0.075 + 0.26);
   });
  }

  return {
   toggle,
   setPaused,
   update,
   playImpact,
   playChime,
   isEnabled: () => enabled,
   computeGearAndRpm
  };
 }

 root.createVirajAudio = createVirajAudio;
 root.computeVirajGearAndRpm = computeGearAndRpm;
})(window);


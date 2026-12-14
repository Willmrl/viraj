'use strict';
(function (root) {
 const { abs, min, max, sin, cos, atan2, tanh, exp, hypot, sign, sqrt } = Math;
 const clamp = (x, a, b) => min(b, max(a, x));
 const follow = (x, target, rate, dt) => x + (target-x)*(1-exp(-rate*dt));
 const angle = a => atan2(sin(a),cos(a));
 const G = 9.81, frontArm = 1.24, rearArm = 1.48, wheelbase = frontArm + rearArm;
 const redline = [14, 23, 33, 44, 56, 71];
 const thrust = [9.9, 7.8, 6, 4.85, 3.9, 3.18];

 class Nitro {
  constructor() { this.reset(); }
  reset() {
   this.charge = 1;
   this.delay = this.level = 0;
   this.active = this.empty = false;
  }
  step(dt, held, permitted) {
   if (!held) this.empty = false;
   this.active = held && permitted && !this.empty && this.charge > 0;
   if (this.active) {
    this.delay = 2;
    this.charge = max(0,this.charge - dt/4);
    if (this.charge < 1e-7) {
     this.charge = 0;
     this.empty = true;
    }
   } else if (this.delay > 0) this.delay = max(0,this.delay-dt);
   else this.charge = min(1,this.charge+dt/10);
   this.level = follow(this.level,this.active ? 1 : 0,this.active ? 12 : 8,dt);
   return this.active ? this.level : 0;
  }
 }

 // Tek izli araç modeli. Eksenler ileri ve sol, hızlar m/s, açılar radyan.
 // Kuvvetler kütleye bölünmüş olarak hesaplanır.
 class Dynamics {
  constructor() { this.reset(0); }
  reset(speed) {
   this.gear = 0;
   while (this.gear < 5 && speed > redline[this.gear]*.97) this.gear++;
   this.rpm = .12;
   this.shift = this.rate = this.ax = this.ay = this.wheel = 0;
   this.throttle = this.brake = this.hand = this.loose = 0;
   this.hold = 0;
  }
  step(dt, state, gas, stop, lock, turn, loose, slope, bank, boost, drift) {
   const {speed, yaw, heading, steer} = state;
   const v = abs(speed), dir = speed === 0 ? (stop ? -1 : 1) : sign(speed);
   const input = Number(gas) - Number(stop);
   const braking = (gas && stop) || input*speed < -.02;
   // Frenle durulduğunda geri vitese çok kısa bir beklemeden sonra geç.
   if (braking && v > .15) this.hold = .19;
   else this.hold = max(0,this.hold-dt);
   if (!input) this.hold = 0;
   const pull = !braking && this.hold <= 0 ? input : 0;
   this.throttle = follow(this.throttle,pull, pull ? 7.2 : 16,dt);
   this.brake = follow(this.brake,braking ? 1 : 0,19,dt);
   this.hand = follow(this.hand,lock ? 1 : 0,lock ? 14 : 7,dt);
   this.loose = follow(this.loose,loose,10,dt);
   const mu = 1.16 - .59*this.loose;
   const slip = angle(heading-yaw);
   const left = speed*sin(slip);
   const forward = speed*cos(slip);
   const driver = follow(steer,turn,turn*steer<0 ? 13 : turn ? 6.8 : 9,dt);
   // Hız arttıkça direksiyon açısını azalt, kayma sırasında kontra için pay bırak.
   const maxAngle = .54/(1+.0067*v*v)+.026;
   const counter = clamp(slip,-.6,.6)*min(1,v/7);
   this.wheel = driver*(maxAngle + .074*this.hand) + counter*(drift ? .31 : .48);

   this.shift = max(0,this.shift-dt);
   if (speed < 0) this.gear = 0;
   else if (this.shift === 0) {
    if (this.gear<5 && v>redline[this.gear]*.97) {
     this.gear++; this.shift = .14;
    } else if (this.gear && v<redline[this.gear-1]*.81) {
     this.gear--; this.shift = .1;
    }
   }
   const rev = clamp(v/redline[this.gear],0,1);
   this.rpm = follow(this.rpm,clamp(.12+.86*rev+abs(this.throttle)*.09,.12,1),14,dt);
   const torque = .78+.22*sin(rev*Math.PI);
   const drive = this.throttle*(this.throttle<0 ? 5.2 : thrust[this.gear]*torque);
   const motor = (drive*(this.shift>0 ? .32 : 1)+boost*5.9)*(1-this.brake);
   const loadF = clamp((rearArm*G*cos(slope)-.54*this.ax)/wheelbase,2,7.8);
   const loadR = max(1,G*cos(slope)-loadF);
   // Lastiğin toplam kapasitesini fren, çekiş ve yanal tutuş paylaşır.
   const limitF = mu*loadF, limitR = mu*loadR;
   const brake = this.brake*G*mu;
   const fxF = clamp(motor*.36-dir*brake*.62,-limitF*.96,limitF*.94);
   const fxR = clamp(motor*.64*(1-this.hand)-dir*(brake*.38+this.hand*4.3),
                     -limitR*.97,limitR*.97);
   const gripF = sqrt(max(0,limitF*limitF-fxF*fxF));
   const gripR = sqrt(max(0,limitR*limitR-fxR*fxR))*(1-this.hand*(drift ? .9 : .74));
   const reference = max(4,abs(forward));
   const alphaF = this.wheel*dir-atan2(left+frontArm*this.rate,reference);
   const alphaR = -atan2(left-rearArm*this.rate,reference);
   const fyF = gripF*tanh(alphaF*9.4);
   const fyR = gripR*tanh(alphaR*11.7);
   const yawAccel = (frontArm*fyF-rearArm*fyR)/1.53;
   const yawLimit = min(1.55,mu*G/max(5,v) + this.hand*(drift ? .97 : .67));
   const low = clamp((v-1)/4,0,1);
   const desired = forward*Math.tan(this.wheel)/wheelbase;
   // Düşük hızda geometrik direksiyon, yüksek hızda lastik momenti.
   const stability = (drift ? 6.7 : 9.5)*(1-.61*this.hand);
   const moment = yawAccel + slip*stability - this.rate*(1.3+abs(slip)*3);
   this.rate = clamp(this.rate + moment*dt,-yawLimit,yawLimit);
   this.rate += (desired-this.rate)*(1-low);
   const dYaw = this.rate*dt;
   const drag = .20 + .00064*v*v + 1.5*this.loose +
    (!gas && !stop ? .45+rev*1.05 : 0);
   const along = fxF*cos(this.wheel) + fxR - fyF*sin(this.wheel) - dir*drag - G*sin(slope);
   const side = fyF*cos(this.wheel) + fyR + fxF*sin(this.wheel) - G*sin(bank);
   this.ax = follow(this.ax,along,7,dt);
   this.ay = follow(this.ay,side,7,dt);
   let u = forward + along*dt;
   let w = left + side*dt;
   // Vektörü yeni gövde eksenine döndür. Lastikler hız vektörünü aniden çeviremez.
   const nextU = u*cos(dYaw)+w*sin(dYaw);
   const nextW = (w*cos(dYaw)-u*sin(dYaw))*Math.pow(low,120*dt);
   const resting = v<.18 && (!pull || lock || this.brake>.1);
   const crossing = nextU*speed < 0;
   if (resting || crossing || (v<.18 && nextU*pull<=0)) {
    state.speed = 0;
    state.heading = state.yaw;
    this.rate = 0;
    if (resting) this.throttle = 0;
   } else {
    const delta = clamp(atan2(nextW*sign(nextU),abs(nextU)),-.92,.92);
    state.yaw += dYaw;
    state.heading = state.yaw+delta;
    state.speed = clamp(sign(nextU)*hypot(nextU,nextW),-13,82);
   }
   state.steer = driver;
  }
 }
 root.VirajDriving = {Dynamics,Nitro};
})(typeof window === 'undefined' ? globalThis : window);


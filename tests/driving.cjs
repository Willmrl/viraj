'use strict';
// node tests/driving.cjs
const assert = require('node:assert/strict');
require('../src/driving.js');
const { Dynamics, Nitro } = globalThis.VirajDriving;

function createScenario(hz=120) {
 const state = { speed:0, yaw:0, heading:0, steer:0 };
 const model=new Dynamics(), nitro=new Nitro();
 function run(seconds,{gas=false,brake=false,hand=false,turn=0,loose=0,slope=0,boost=false}={}) {
  for(let i=0;i<Math.round(seconds*hz);i++) {
   const dt=1/hz;
   const power=nitro.step(dt,boost,gas && !brake && !hand && state.speed>=0);
   model.step(dt,state,gas,brake,hand,turn,loose,slope,0,power,false);
   for(const value of Object.values(state)) assert(Number.isFinite(value));
   assert(nitro.charge>=0 && nitro.charge<=1);
  }
  return state.speed;
 }
 return {state,model,nitro,run};
}

for(const hz of [120,144,240]) {
 const base=createScenario(hz);
 const road=base.run(5,{gas:true});
 assert(road>28 && road<33);
 assert(base.model.gear>=2);
 assert(createScenario(hz).run(5,{gas:true,slope:.15}) < road);
 assert(createScenario(hz).run(5,{gas:true,slope:-.15}) > road);
 assert(createScenario(hz).run(5,{gas:true,loose:1}) < road*.8);
 assert(createScenario(hz).run(5,{gas:true,boost:true}) > road*1.2);
 const braking=base.run(1,{brake:true});
 assert(braking < road-8 && braking>0);
 assert(base.run(4,{brake:true})<0);
 assert(base.run(3,{gas:true})>0);
 const drift=createScenario(hz);
 drift.run(4,{gas:true});
 drift.run(.75,{turn:1,hand:true});
 assert(Math.abs(drift.state.heading-drift.state.yaw)>.2);
 drift.run(2,{gas:true});
 assert(Math.abs(drift.state.heading-drift.state.yaw)<.05);
 const bottle=createScenario(hz);
 bottle.run(1,{boost:true});
 assert.equal(bottle.nitro.charge,1);
 bottle.run(4,{gas:true,boost:true});
 assert.equal(bottle.nitro.charge,0);
 bottle.run(1.75,{gas:true,boost:true});
 assert.equal(bottle.nitro.charge,0);
 bottle.run(1,{gas:true,boost:true});
 assert(!bottle.nitro.active);
 assert(bottle.nitro.charge>0);
 bottle.run(10);
 assert.equal(bottle.nitro.charge,1);
 bottle.run(.5,{gas:true,boost:true});
 assert(bottle.nitro.active);
 bottle.run(.1,{gas:true,boost:true,hand:true});
 assert(!bottle.nitro.active);
}
console.log('Sürüş, fren, zemin, drift ve nitro testleri geçti.');


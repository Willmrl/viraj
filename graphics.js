'use strict';
// All extra geometry and GPU resources are created on the first quality switch.
function createHighGraphics({
 T,scene,camera,renderer,sun,ambient,sky,lake,earth,images,crossings,approach,deck,
 buildings,structures,pavements,standardOnly,oldBody,car,enamel,windowTint,trim,
 brake,alloy,contact,vehiclePose,noiseGLSL,box,quad,tri,bake,texture,
 atmosphere,getPaintPreset
}){
 const V=T.Vector3,{sin,cos,abs,PI}=Math;
 const detail=new T.Group(),coachwork=new T.Group();
 scene.add(detail);car.add(coachwork);
 const swaps=[];
 function replacement(mesh,material){swaps.push([mesh,mesh.material,material])}

 // Materyal bazlı geometri birleştirici (GT gövdedeki ~45 draw call'ı ~6'ya indirir)
 function mergeCoachwork(entries){
  const converted=[];
  let totalVerts=0;
  for(const item of entries){
   const g=item.geom.index?item.geom.toNonIndexed():item.geom.clone();
   if(item.matrix)g.applyMatrix4(item.matrix);
   if(!g.attributes.normal)g.computeVertexNormals();
   totalVerts+=g.attributes.position.count;
   converted.push(g);
   item.geom.dispose();
  }
  const pos=new Float32Array(totalVerts*3),norm=new Float32Array(totalVerts*3);
  let off=0;
  for(const g of converted){
   pos.set(g.attributes.position.array,off);
   norm.set(g.attributes.normal.array,off);
   off+=g.attributes.position.array.length;
   g.dispose();
  }
  const merged=new T.BufferGeometry();
  merged.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  merged.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
  return merged
 }

 // Merge steelwork in batches. Each section has its own bounding sphere.
 const galvanized=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.46,metalness:.24});
 const luminous=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
 function batch(material=galvanized,cast=true){
  const mesh=bake(material);
  mesh.castShadow=cast;
  detail.add(mesh);
  return mesh
 }
 function girder(a,b,width,depth,color){
  const axis=b.clone().sub(a).normalize();
  const u=new V().crossVectors(axis,abs(axis.z)<.95?new V(0,0,1):new V(1,0,0)).normalize();
  const v=new V().crossVectors(axis,u).multiplyScalar(depth/2);
  u.multiplyScalar(width/2);
  const corners=[u.clone().add(v),v.clone().sub(u),u.clone().add(v).negate(),u.clone().sub(v)];
  for(let i=0;i<4;i++){
   const p=corners[i],q=corners[(i+1)%4];
   quad(a.clone().add(p),a.clone().add(q),b.clone().add(q),b.clone().add(p),color)
  }
 }
 const silver=0xdce2e1,graphite=0x38434a,steel=0x829097;
 const bridgeDeck=x=>deck(approach(x),false);
 for(const [i,z] of crossings.entries()){
  const road=(x,w,h)=>new V(x,deck(approach(x),i===1)+h,z+w);
  for(const x of [-488,-1352]){
   box(road(x,0,.415),.92,.71,.9,0xffb239);
   for(const h of [.25,.52])box(road(x,0,h),.95,.106,.93,graphite)
  }
  for(let x=-500;x>-1350;x-=8){
   for(const side of [-1,1]){
    box(road(x,side*.449,.54),.32,.15,.06,0xe5b163);
    box(road(x,side*9.54,.107),.136,.04,.1,silver)
   }
   if((-x-20)%96===0){
    for(const offset of [-.1,.1])box(road(x+offset,0,.084),.077,.022,21,graphite)
   }
  }
 }
 batch(galvanized,false);
 for(const z of [crossings[0],crossings[2]]){
  const north=z<0,accent=north?0xb52921:0x13567b;
  const pt=(x,w,h)=>new V(x,bridgeDeck(x)+h,z+w);
  const peak=north?105:116;
  for(const x of [-664,-1176]){
   for(const side of [-1,1]){
    const w=side*14;
    const column=(y,dx=0,dz=0)=>new V(x+dx,y,z+w+dz);
    box(column(-3),15,11,13,graphite);
    box(column(2),12,2,11,0xc3bcb1);
    box(column(16),9,26,7.8,steel);
    box(column(29),9.6,2,8.4,graphite);
    box(column((peak+32)/2),6.8,peak-26,4.4,silver);
    for(const s of [-1,1]){
     box(column((peak+30)/2,3.41*s),.12,peak-30,2.75,steel);
     for(const t of [-1,1])box(column((peak+30)/2,s*3.52,t*1.66),.43,peak-28,.4,silver);
     box(column((peak+30)/2,0,s*2.21),4.6,peak-29,.1,0x9da8ae)
    }
    for(let h=35;h<peak-4;h+=8)box(column(h),6.94,.16,4.53,graphite);
    for(const h of [peak-6,peak+2]){
     box(column(h),8,.52,5.4,graphite);
     box(column(h+.36),7.9,.21,5.3,accent)
    }
    box(column(peak+3.15),5,1.3,3.9,accent);
    box(column(peak+5),.32,3,.32,graphite);
   }
   for(const h of [24,peak-7,...(north?[]:[peak-28])]){
    box(new V(x,h,z),5,3.8,27,steel);
    for(const s of [-1,1]){
     box(new V(x,h+s*1.95,z),5.7,.48,28,silver);
     for(let w=-12;w<=12;w+=3)box(new V(x+2.53*s,h,z+w),.28,3.7,.23,silver);
     const corner=(w,y)=>new V(x,h+y,z+s*w);
     girder(corner(8,-2),corner(12,-7),1.5,4.3,silver)
    }
   }
  }
  batch();
  for(const side of [-1,1]){
   const w=side*13.1;
   function cable(x){
    const t=abs(x+920);
    const y=t<=256?40+(peak-40)*(t/256)**2:9+(peak-9)*((440-t)/184)**1.5;
    return new V(x,y,z+w)
   }
   for(const x of [-480,-1360]){
    box(pt(x,w,1),12,6,5.8,steel);
    box(pt(x,w,4),10,.48,5.9,silver)
   }
   for(let x=-1360;x<-480;x+=8){
    girder(cable(x),cable(x+8),.82,.84,accent);
    girder(cable(x).add(new V(0,.52,0)),cable(x+8).add(new V(0,.52,0)),.075,.075,silver);
    if(x%16===0&&x!==-1360){
     const joint=cable(x);
     box(joint,1.18,1.07,1.12,graphite);
     for(const t of [-1,1]){
      const foot=pt(x+t*(north?7:.5),w,-.1);
      girder(joint.clone().add(new V(.34*t,0,0)),foot,.105,.105,0x475360);
      box(foot,1.12,2.2,.86,steel)
     }
    }
    for(const h of [-2.3,-.5])girder(pt(x,w,h),pt(x+8,w,h),.34,3,steel);
    for(const t of [0,4])girder(pt(x+t,w,-2.3),pt(x+t+2,w,-.5),.25,.32,silver);
    girder(pt(x,w,1.52),pt(x+8,w,1.52),.12,.12,steel);
    girder(pt(x,w,1.14),pt(x+8,w,1.14),.09,.09,steel);
    for(let j=0;j<8;j+=2)box(pt(x+j,w,.6),.1,1.87,.1,steel);
    const edge=side*10.36;
    for(const h of [.42,.66,1.08])girder(pt(x,edge,h),pt(x+8,edge,h),.15,.14,silver);
    for(const t of [0,4]){
     box(pt(x+t,edge,.58),.14,1.16,.2,graphite);
     box(pt(x+t,side*10.2,.82),.18,.22,.08,0xffa334)
    }
   }
   batch()
  }
  for(let x=-504;x>=-1336;x-=32){
   box(pt(x,0,4.6),.16,8.4,.16,graphite);
   box(pt(x,0,1.15),.48,1.22,.48,steel);
   for(const s of [-1,1]){
    girder(pt(x,0,7.6),pt(x,s*2.5,9),.14,.14,graphite);
    girder(pt(x,s*2.5,9),pt(x,s*4.1,9.15),.13,.14,graphite);
    box(pt(x,s*4.24,9.1),.56,.16,1.54,graphite)
   }
  }
  batch();
  for(let x=-504;x>=-1336;x-=32)for(const s of [-1,1])box(pt(x,s*4.24,9),.47,.06,1.28,0xfff5d4);
  for(const x of [-664,-1176])for(const s of [-1,1])box(new V(x,peak+6.6,z+s*14),.68,.5,.68,0xff3924);
  batch(luminous,false)
 }

 // Ribbed portals, services and emergency recesses.
 const bore=(x,z,h)=>new V(x,deck(approach(x),true)+h,z);
 for(let x=-532;x>=-1308;x-=8){
  for(const s of [-1,1]){
   const w=s*10.45;
   box(bore(x,w,3.23),.2,4.4,.24,steel);
   girder(bore(x,w,5.3),bore(x,s*7.85,8),.28,.26,steel);
   if(x>-1308){
    for(const z of [1,1.5,5.7])girder(bore(x,s*z,7.88),bore(x-8,s*z,7.88),.2,.22,graphite);
    girder(bore(x,w,4.65),bore(x-8,w,4.65),.17,.24,graphite)
   }
   if((-x-4)%48===0){
    box(bore(x,w,2),1.25,1.85,.27,0x9b3528);
    box(bore(x,w-.16*s,2.3),.8,.54,.05,silver)
   }
  }
  box(bore(x,0,8),.21,.15,16,steel)
 }
 for(const x of [-532,-1308]){
  const dir=x===-532?1:-1;
  for(const side of [-1,1]){
   for(let i=0;i<4;i++)box(bore(x+1.1*dir,side*(10.97+i*.58),4.55),.48,9.4,.46,silver);
   for(let i=0;i<8;i++)box(bore(x+1.42*dir,side*10.95,.65+i*.62),.22,.3,.56,i%2?graphite:0xffbd36)
  }
  box(bore(x+1.15*dir,0,9.5),.69,.56,26,silver)
 }
 batch(galvanized,false);
 for(const x of [-532,-1308])for(const z of [-7.5,-3,3,7.5]){
  const sign=bore(x+(x===-532?1.2:-1.2),z,8.75);
  const open=(x===-532)===(z<0);
  for(const side of [-1,1]){
   const bottom=sign.clone().add(new V(0,-.32,open?0:side*.37));
   girder(bottom,sign.clone().add(new V(0,.34,-side*.37)),.17,.17,open?0x4dffa4:0xff3125)
  }
 }
 batch(luminous,false);

 // Break up the ribbon windows into individual bays and add pitched tile roofs.
 for(const {p,h} of buildings){
  const at=(x,y,z)=>new V(p.x+x,p.y+y,p.z+z);
  for(const s of [-1,1]){
   quad(at(-8,h+1,s*7.6),at(8,h+1,s*7.6),at(8,h+4,0),at(-8,h+4,0),0xaf553b);
   tri(at(s*7.5,h+1,-7.5),at(s*7.5,h+4,0),at(s*7.5,h+1,7.5),0xffe9d1);
   for(let j=-5;j<=5;j+=2){
    box(at(j,h/2,s*7.08),.25,h,.18,0xefe5d7);
    box(at(s*7.56,h/2,j),.2,h,.24,0xefe5d7)
   }
   for(let j=3;j<h;j+=3){
    box(at(0,j-.83,s*7.14),13,.26,.54,silver);
    box(at(s*7.64,j-.83,0),.54,.26,12,silver)
   }
  }
  box(at(4,h+3,3),1.4,3.6,1.45,0x92614d)
 }
 batch();

 const boulder=new T.IcosahedronGeometry(1,1);
 const stone=new T.MeshStandardMaterial({map:images.rock,normalMap:images.stoneN,
  normalScale:new T.Vector2(.5,.5),roughness:.9,color:0xbfc0b6});
 let seed=573;
 const random=()=>{seed=seed*16807%2147483647;return seed/2147483647};
 for(const side of [-1,1]){
  const shore=new T.InstancedMesh(boulder,stone,900);
  const rock=new T.Object3D();
  let count=0;
  for(let z=-478;z<478;z+=1.1){
   if(crossings.some(c=>abs(c-z)<18)||random()<.25+.23*sin(z*.085))continue;
   const r=.48+random()**2*3.6;
   rock.position.set(-920+side*(386-6*random()),-5.15,z);
   rock.rotation.set(random(),random()*PI,random()*.34);
   rock.scale.set(r*1.28,r*.64,r);
   rock.updateMatrix();shore.setMatrixAt(count++,rock.matrix)
  }
  shore.count=count;shore.receiveShadow=shore.castShadow=true;
  detail.add(shore)
 }

 function surface(material,code){
  material.onBeforeCompile=shader=>{
   shader.uniforms.vehicle={value:vehiclePose};
   shader.vertexShader='varying vec3 worldPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nworldPoint=position;');
   shader.fragmentShader='varying vec3 worldPoint; uniform vec4 vehicle;\n'+noiseGLSL+'\n'+shader.fragmentShader.replace('#include <opaque_fragment>',code+'\n#include <opaque_fragment>')
  };
  material.customProgramCacheKey=()=>code;
  return material
 }
 const ground=surface(earth.clone(),`
  float field=noise2(worldPoint.xz*.043);
  vec3 grass=texture2D(map,vMapUv*.263+vec2(.41,.78)).rgb;
  outgoingLight=mix(outgoingLight,grass*vColor.rgb*.82,.32*field);
  outgoingLight*=mix(vec3(.59,.76,.64),vec3(1.32,1.18,.84),field);
  outgoingLight=mix(vec3(.19,.16,.11),outgoingLight,smoothstep(-5.,-.5,worldPoint.y));
 `);
 scene.children.filter(o=>o.material===earth).forEach(o=>replacement(o,ground));

 const trees=scene.children.filter(o=>o.material&&o.material.map===images.pines);
 if(trees.length){
  const original=trees[0].material;
  const needles=original.clone();
  needles.onBeforeCompile=shader=>{
   original.onBeforeCompile(shader);
   shader.uniforms.vehicle={value:vehiclePose};
   shader.vertexShader='varying vec3 treePos;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\ntreePos=position;');
   shader.fragmentShader='varying vec3 treePos; uniform vec4 vehicle;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`
    #include <alphatest_fragment>
    vec2 axis=vehicle.xy-cameraPosition.xz;
    float t=dot(treePos.xz-cameraPosition.xz,axis)/max(.1,dot(axis,axis));
    float lateral=length(treePos.xz-cameraPosition.xz-t*axis);
    if(t>=0. && t<1. && lateral<2.6){
     float pattern=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
     if(pattern>smoothstep(1.3,2.6,lateral))discard;
    }
    diffuseColor.rgb*=mix(vec3(.72,.82,.75),vec3(1.18,1.13,.91),vMapUv.y);
   `)
  };
  for(const tree of trees)replacement(tree,needles)
 }

 const cladding=surface(new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:.78}),`
  vec2 uvPanel=vec2(worldPoint.x,worldPoint.y);
  float grain=noise2((uvPanel+vec2(0.,worldPoint.z))*72.);
  outgoingLight*=.78+.25*grain+.16*noise2(uvPanel*1.7);
  float x=abs(worldPoint.x+920.);
  float ramp=clamp((440.-x)/210.,0.,1.);
  float h=worldPoint.y-6.+29.*ramp*ramp*(3.-2.*ramp);
  if(abs(worldPoint.z)<10.85 && x<388. && h>.95){
   vec2 tile=abs(fract(vec2(worldPoint.x*.8,h*2.5))-.5);
   float seam=smoothstep(.463,.499,max(tile.x,tile.y));
   float lamp=pow(.5+.5*cos((worldPoint.x-2.)*.523599),2.);
   float glow=exp(-.24*abs(h-5.1));
   vec3 wall=mix(vec3(.096,.17,.23),vec3(.42,.51,.53),smoothstep(1.5,2.,h));
   if(h>5.4)wall=vec3(.06,.088,.12);
   outgoingLight=wall*(.36+.59*lamp*glow+.17*grain)*(1.-.45*seam);
   outgoingLight+=vec3(.01,.25,.29)*exp(-abs(h-1.42)*3.);
  }
 `);
 for(const mesh of structures)replacement(mesh,cladding);

 const deckNormals=[];
 for(const [i,mesh] of pavements.entries()){
  const {normal:original,position}=mesh.geometry.attributes;
  const normal=original.clone();
  for(let j=0;j<position.count;j++){
   const x=position.getX(j);
   const slope=(deck(approach(x+1),i===1)-deck(approach(x-1),i===1))/2;
   const scale=Math.sign(normal.getY(j))/Math.hypot(1,slope);
   normal.setXYZ(j,-slope*scale,scale,0)
  }
  deckNormals.push([mesh.geometry,original,normal]);
  const mat=new T.MeshStandardMaterial({map:images.asphalt,normalMap:images.roadN,
   normalScale:new T.Vector2(.78,.78),roughness:.68,vertexColors:true,side:T.DoubleSide});
  replacement(mesh,surface(mat,`
   vec2 p=worldPoint.xz;
   float z=abs(p.y-(${crossings[i].toFixed(1)}));
   float d=440.-abs(p.x+920.);
   vec2 brokenUV=vMapUv*.54+noise2(p*.07)*.32;
   float variation=texture2D(map,brokenUV).r;
   float tracks=abs(abs(z-5.4)-2.2);
   float tires=1.-smoothstep(.06,.52,abs(tracks-.87));
   float grain=texture2D(map,vMapUv*vec2(.28,3.)).r;
   float cracks=smoothstep(.64,.93,noise2(p*vec2(.15,2.)));
   float grit=texture2D(map,vMapUv*2.6).r;
   float shade=1.-.55*exp(-abs(z-10.6)*1.8)-.45*exp(-max(0.,z-.4)*1.9);
   outgoingLight*=vec3(.86,.98,1.13)*(.56+grain*4.+grit*3.+variation*3.)*(1.-.3*tires-.12*cracks);
   outgoingLight+=vec3(.009,.016,.022)*tires;
   if(abs(p.y)<12. && d>52.){
    float light=pow(.5+.5*cos((p.x-2.)*.523599),2.);
    float falloff=exp(-.17*abs(z-6.5));
    outgoingLight=diffuseColor.rgb*(.38+light*falloff*1.4)*vec3(.83,.98,1.1)*(1.-.26*tires);
    outgoingLight+=vec3(.028,.033,.034)*light*falloff*(.5+grain*9.);
   }
   vec2 local=mat2(vehicle.w,vehicle.z,-vehicle.z,vehicle.w)*(p-vehicle.xy);
   float occlusion=1.-smoothstep(.0,.65,length(max(abs(local)-vec2(.88,1.94),0.)));
   outgoingLight*=shade*(1.-occlusion*.77);
  `))
 }

 // Yüksek grafik gökyüzü — Gündüz / Altın Saat / Gece atmosferiyle tam uyumlu
 const daylight=sky.material.clone();
 daylight.uniforms.horizon=sky.material.uniforms.horizon;
 daylight.uniforms.uSunset=atmosphere.uSunset;
 daylight.uniforms.uNight=atmosphere.uNight;
 daylight.uniforms.uSunDir=atmosphere.uSunDir;
 daylight.fragmentShader=daylight.fragmentShader.replace('gl_FragColor=vec4(skyCol,1.);',`
  vec3 dir=normalize(d);
  float sunDot=clamp(dot(dir,normalize(uSunDir)),0.,1.);
  vec3 sunTint=mix(vec3(1.,.74,.44),vec3(1.,.46,.16),uSunset);
  vec3 color=skyCol;
  color+=sunTint*(.36*pow(sunDot,12.)+1.45*pow(sunDot,180.)+2.8*pow(sunDot,2500.))*(1.-uNight);
  gl_FragColor=vec4(color,1.);`);
 replacement(sky,daylight);

 // Düzlemsel su yansıması — G aç/kapa döngülerinde güvenli yeniden oluşturma
 const mirror=new T.PerspectiveCamera(),mirrorVP=new T.Matrix4(),clipPlane=new T.Plane();
 const clip=new T.Vector4(),corner=new T.Vector4(),look=new V(),up=new V(0,1,0);
 let reflection=new T.WebGLRenderTarget(768,432);
 const sea=lake.material.clone();
 sea.uniforms.horizon=lake.material.uniforms.horizon;
 sea.uniforms.clock=lake.material.uniforms.clock;
 sea.uniforms.fogColor=lake.material.uniforms.fogColor;
 sea.uniforms.fogDensity=lake.material.uniforms.fogDensity;
 sea.uniforms.uSunset=atmosphere.uSunset;
 sea.uniforms.uNight=atmosphere.uNight;
 sea.uniforms.uSunDir=atmosphere.uSunDir;
 sea.uniforms.reflection={value:reflection.texture};
 sea.uniforms.mirrorVP={value:mirrorVP};
 sea.uniforms.showMirror={value:false};
 sea.fragmentShader='uniform sampler2D reflection;uniform mat4 mirrorVP;uniform bool showMirror;\n'+
 sea.fragmentShader.replace('water*=.82+.36*wave;',`
  float ripple=fbm(p.zx*vec2(.33,1.27)+clock*vec2(-.28,.32));
  vec4 q=mirrorVP*vec4(p,1.);
  vec2 uv=q.xy/max(.001,q.w)*.5+.5;
  float detailFade=1.-smoothstep(85.,620.,d);
  vec2 drift=vec2(wave-.5,ripple-.5)*vec2(.023,.065)*mix(.14,1.,detailFade);
  vec3 reflectedScene=texture2D(reflection,clamp(uv+drift,vec2(.004),vec2(.996))).rgb;
  float fresnel=pow(1.-abs(ray.y),4.);
  vec3 deepDay=mix(vec3(.004,.065,.108),vec3(.012,.25,.24),smoothstep(270.,409.,abs(p.x+920.)));
  vec3 deep=mix(deepDay,vec3(.002,.012,.028),uNight);
  water=mix(deep,showMirror?reflectedScene:alpine(reflected),.22+.6*fresnel);
  water*=1.+.48*(wave-.5)*detailFade;
  vec3 sunGlint=mix(vec3(1.,.8,.54),vec3(1.,.52,.22),uSunset)*(1.-uNight*.75);
  water+=sunGlint*sun*pow(max(0.,wave+ripple-.44),7.)*.38*detailFade;
  float coast=abs(abs(p.x+920.)-389.);
  float foam=1.-smoothstep(1.,7.,coast+3.*(ripple-.5));
  if(abs(p.z)<480. && abs(p.z)>16.)water+=vec3(.46,.62,.56)*(1.-uNight*.7)*foam*smoothstep(.47,.69,wave);`);
 replacement(lake,sea);

 function reflectWater(){
  const p=camera.position;
  sea.uniforms.showMirror.value=false;
  if(p.y<=-4.9||(p.z>-900&&p.x>90)||(abs(p.z)<11&&approach(p.x)>50))return;
  camera.getWorldDirection(look);look.y*=-1;
  if(p.z>-900&&p.x>-380&&look.x>.68&&abs(p.z)<300)return;
  if(!reflection){
   reflection=new T.WebGLRenderTarget(768,432);
   sea.uniforms.reflection.value=reflection.texture;
  }
  mirror.position.set(p.x,-10-p.y,p.z);
  mirror.up.set(0,-1,0);mirror.lookAt(look.add(mirror.position));mirror.updateMatrixWorld();
  const projection=mirror.projectionMatrix.copy(camera.projectionMatrix);
  clipPlane.set(up,5).applyMatrix4(mirror.matrixWorldInverse);
  clip.set(...clipPlane.normal.toArray(),clipPlane.constant);
  corner.set(Math.sign(clip.x),Math.sign(clip.y),1,1).applyMatrix4(camera.projectionMatrixInverse);
  clip.multiplyScalar(2/clip.dot(corner));
  const m=projection.elements;
  m[2]=clip.x;m[6]=clip.y;m[10]=clip.z+1;m[14]=clip.w;
  mirrorVP.multiplyMatrices(projection,mirror.matrixWorldInverse);
  lake.visible=car.visible=false;
  sky.position.copy(mirror.position);
  renderer.setRenderTarget(reflection);renderer.render(scene,mirror);
  lake.visible=car.visible=true;sky.position.copy(camera.position);
  sea.uniforms.showMirror.value=true
 }

 // GT gövde — materyal bazlı birleştirme ile minimum draw call
 const gtBuckets=new Map();
 function queueGT(geom,material,matrix){
  let arr=gtBuckets.get(material);
  if(!arr){arr=[];gtBuckets.set(material,arr)}
  arr.push({geom,matrix});
 }
 function loft(rows,material,steps=64){
  const verts=[],idx=[];
  for(const [y,w,front,rear,power] of rows){
   for(let i=0;i<steps;i++){
    const t=i*2*PI/steps;
    const curve=v=>Math.sign(v)*abs(v)**power;
    const k=curve(cos(t));
    verts.push(w*curve(sin(t)),y,(front+rear)/2+k*(rear-front)/2);
    if(verts.length<=steps*3)continue;
    const a=verts.length/3-1,b=i===steps-1?a-steps+1:a+1;
    idx.push(a-steps,b-steps,a,b-steps,b,a)
   }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  geometry.setIndex(idx);geometry.computeVertexNormals();
  queueGT(geometry,material,null)
 }
 loft([[.15,.89,-2.19,2.24,.36],[.18,.93,-2.26,2.25,.33],[.25,.94,-2.24,2.23,.33],
  [.36,.92,-2.21,2.22,.36],[.57,.93,-2.18,2.18,.37]],trim);
 loft([[.26,.905,-2.16,2.14,.29],[.32,.92,-2.2,2.18,.32],[.49,.945,-2.23,2.25,.31],
  [.56,.95,-2.25,2.26,.32],[.68,.953,-2.21,2.2,.33],[.83,.961,-2.09,2.17,.34],
  [.91,.948,-1.91,2.18,.35],[.96,.91,-1.49,2.12,.39],[.98,.84,-1.24,1.9,.43],
  [1,.74,-1.07,1.55,.47],[1,.001,.3,.31,.45]],enamel);
 loft([[.951,.893,-1.37,1.93,.47],[1.04,.873,-1.18,1.74,.49],
  [1.285,.767,-.66,1.18,.49],[1.36,.721,-.5,.98,.53],[1.4,.68,-.37,.81,.57]],windowTint);
 loft([[1.345,.731,-.52,1,.56],[1.39,.699,-.42,.88,.57],[1.424,.63,-.31,.71,.62],
  [1.46,.38,-.11,.49,.78],[1.466,.001,.2,.21,.9]],enamel);
 function tube(points,r,material){
  const path=new T.CatmullRomCurve3(points.map(p=>new V(...p)));
  queueGT(new T.TubeGeometry(path,24,r,8),material,null)
 }
 const led=new T.MeshBasicMaterial({color:0xffddd0});
 const lens=new T.MeshPhongMaterial({color:0x470008,shininess:70});
 const carbon=new T.MeshPhongMaterial({color:0x12151a,specular:0x464c50});
 for(const s of [-1,1]){
  const line=(pts,r,m)=>tube(pts.map(([x,y,z])=>[x*s,y,z]),r,m);
  for(const z of [-1.168,1.168]){
   const arch=[];
   for(let i=0;i<=20;i++){
    const a=-.37+i*(PI+.74)/20;
    arch.push([.951,.419+.463*sin(a),z+.483*cos(a)])
   }
   line(arch,.034,carbon)
  }
  line([[.91,.956,-.87],[.81,1.24,-.48],[.67,1.389,-.22],[.71,1.38,.63],[.86,1.1,1.23],[.91,.965,1.49]],.044,enamel);
  line([[.913,.96,.25],[.82,1.21,.21],[.72,1.38,.16]],.04,trim);
  line([[.84,1.02,-.69],[1.03,1.07,-.7],[1.08,1.08,-.7]],.067,trim);
  line([[.966,.243,-.7],[.963,.218,.05],[.966,.243,.72]],.056,carbon);
  line([[0,.673,2.232],[.54,.68,2.209],[.803,.693,2.148],[.938,.76,1.936]],.105,trim);
  line([[.12,.704,2.333],[.54,.709,2.311],[.796,.732,2.247],[.932,.797,2.057]],.047,lens);
  for(const dy of [0,-.06]){
   const tail=[[.095,.735+dy,2.343],[.542,.739+dy,2.323],[.796,.765+dy,2.26],[.926,.819+dy,2.11]];
   line(tail,.017,brake);
   if(!dy)line(tail.map(([x,y,z])=>[x,y,z+.014]),.005,led)
  }
  line([[.81,.762,2.234],[.867,.697,2.211],[.916,.664,2.14]],.019,brake);
  line([[0,.918,2.182],[.56,.93,2.17],[.87,.923,2.046]],.037,carbon);
  line([[.37,.701,-2.213],[.76,.744,-2.139],[.9,.805,-1.934]],.025,led);
  for(const x of [.576,.719]){
   for(const [r,depth,m] of [[.068,2.168,alloy],[.055,2.176,carbon]]){
    const mat4=new T.Matrix4().compose(
     new V(s*x,.266,depth),
     new T.Quaternion().setFromEuler(new T.Euler(PI/2,0,0)),
     new V(1,1,1)
    );
    queueGT(new T.CylinderGeometry(r,r,.218,20),m,mat4)
   }
  }
 }
 tube([[-.25,1.356,.987],[0,1.367,1.014],[.25,1.356,.987]],.014,brake);
 loft([[.155,.83,1.68,2.19,.32],[.22,.916,1.7,2.22,.32],[.3,.92,1.69,2.232,.3],[.37,.904,1.72,2.216,.3]],carbon);
 for(const s of [-1,1]){
  tube([[s*.443,.34,2.253],[s*.646,.36,2.25],[s*.81,.368,2.223],[s*.9,.345,2.166]],.035,trim);
  tube([[s*.56,.401,2.25],[s*.72,.41,2.237],[s*.849,.42,2.197]],.014,lens)
 }
 const badgeMat4=new T.Matrix4().makeTranslation(0,.714,2.34);
 queueGT(new T.TorusGeometry(.056,.009,8,28),alloy,badgeMat4);

 for(const [mat,list] of gtBuckets.entries()){
  coachwork.add(new T.Mesh(mergeCoachwork(list),mat));
 }
 for(let j=-3;j<=3;j++)box(new V(j*.135,.21,2.168),.027,.134,.226,0x121417);
 coachwork.add(bake());
 coachwork.traverse(o=>{if(o.isMesh)o.receiveShadow=true});

 // Dinamik camNear/camFar üniformalı SSAO + Bloom + Renk Düzeltme
 const depthOK=renderer.capabilities.isWebGL2||renderer.extensions.has('WEBGL_depth_texture');
 const size=new T.Vector2(),pixel=new T.Vector2();
 let target=null;
 const screen=new T.Scene(),ortho=new T.OrthographicCamera(-1,1,1,-1,0,1);
 const grade=new T.ShaderMaterial({
  uniforms:{
   frame:{value:null},
   depthMap:{value:null},
   pixel:{value:pixel},
   camNear:{value:0.35},
   camFar:{value:1650}
  },
  depthTest:false,depthWrite:false,
  vertexShader:'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader:`
   varying vec2 st;
   uniform sampler2D frame,depthMap;
   uniform vec2 pixel;
   uniform float camNear,camFar;
   float distanceAt(vec2 uv){
    float d=texture2D(depthMap,uv).r;
    return (camNear*camFar)/max(.0001,camFar-d*(camFar-camNear));
   }
   void main(){
    vec3 color=texture2D(frame,st).rgb;
    vec3 bloom=vec3(0.),average=vec3(0.);
    float z=distanceAt(st),ao=0.;
    for(int i=0;i<8;i++){
     float a=float(i)*.785398;
     vec2 dir=vec2(cos(a),sin(a))*pixel;
     vec3 sampleColor=texture2D(frame,st+dir).rgb;
     average+=sampleColor*.125;
     vec3 light=texture2D(frame,st+dir*(3.+mod(float(i),2.)*4.)).rgb;
     bloom+=max(light-.63,0.)*.125;
     float delta=z-distanceAt(st+dir*clamp(36./z,1.25,9.));
     ao+=smoothstep(.03,.3,delta)*(1.-smoothstep(.5,2.,delta));
    }
    color=mix(color,average,.105)*max(.65,1.-ao*.083)+bloom*.26;
    color*=vec3(1.04,1.015,.98);
    color+=vec3(.003,.009,.016)*max(0.,1.-color.g*3.);
    color*=1.04-.18*dot(st-.5,st-.5);
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
   }`
 });
 screen.add(new T.Mesh(new T.PlaneGeometry(2,2),grade));

 function render(){
  const p=car.position;
  const insideAvrasya=abs(p.z)<11?T.MathUtils.smoothstep(approach(p.x),49,62):0;
  const insideAqua=(window.VIRAJ_JAPAN&&window.VIRAJ_JAPAN._tunnelFactor)?window.VIRAJ_JAPAN._tunnelFactor(p.x,p.z):0;
  const inside=Math.max(insideAvrasya,insideAqua);
  const passing=.5+.5*cos(((insideAqua>insideAvrasya?p.z:p.x)-2)*PI/6);
  const baseSun=atmosphere.baseSunIntensity;
  const baseAmb=atmosphere.baseAmbientIntensity;
  sun.intensity=baseSun*(1-inside*.86);
  ambient.intensity=baseAmb+inside*(.32+passing*.72);
  reflectWater();
  if(!depthOK){renderer.render(scene,camera);return}
  renderer.getDrawingBufferSize(size);
  if(!target){
   target=new T.WebGLRenderTarget(size.x,size.y,{
    depthTexture:new T.DepthTexture(size.x,size.y),
    samples:renderer.capabilities.isWebGL2&&size.x*size.y<2800000?Math.min(4,renderer.capabilities.maxSamples):0
   });
   grade.uniforms.frame.value=target.texture;
   grade.uniforms.depthMap.value=target.depthTexture
  }
  target.setSize(size.x,size.y);
  pixel.set(1/size.x,1/size.y);
  grade.uniforms.camNear.value=camera.near;
  grade.uniforms.camFar.value=camera.far;
  renderer.setRenderTarget(target);renderer.render(scene,camera);
  renderer.setRenderTarget(null);renderer.render(screen,ortho)
 }

 function setEnabled(on){
  detail.visible=coachwork.visible=on;
  for(const mesh of [...standardOnly,...oldBody])mesh.visible=!on;
  for(const [mesh,normal,high] of swaps)mesh.material=on?high:normal;
  for(const [geometry,original,smoothed] of deckNormals)geometry.setAttribute('normal',on?smoothed:original);
  contact.position.y=on?.104:.031;
  enamel.reflectivity=on?.12:.082;
  const paint=getPaintPreset?getPaintPreset():{color:0xff6106,emissive:0x721500,highColor:0xf94608,highEmissive:0x3c0a00};
  enamel.color.setHex(on?paint.highColor:paint.color);
  enamel.emissive.setHex(on?paint.highEmissive:paint.emissive);
  windowTint.reflectivity=on?.232:.21;
  if(!on){
   if(target){target.dispose();target=null}
   if(reflection){reflection.dispose();reflection=null}
  }
  sun.shadow.needsUpdate=true
 }
 return {render,setEnabled}
}


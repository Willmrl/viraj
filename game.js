'use strict';
async function startDrive(){
const T=THREE, $=id=>document.getElementById(id), V=T.Vector3, PI=Math.PI, tau=2*PI,
{sin,cos,abs,min,max,atan2}=Math, clamp=T.MathUtils.clamp;
let seed=278;
function rand(){seed=seed*16807%2147483647;return seed/2147483647}
const renderer=new T.WebGLRenderer({canvas:$('world'),antialias:true}),scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.06,1800);
function resize(){
 renderer.setPixelRatio(min(devicePixelRatio,1.6));renderer.setSize(innerWidth,innerHeight);
 camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
}
onresize=resize;resize();
scene.fog=new T.FogExp2(0x8196a5,.00172);
const noiseGLSL=`
 float hash(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
 float noise2(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
 float fbm(vec2 p){return .52*noise2(p)+.26*noise2(2.11*p)+.14*noise2(4.21*p)+.08*noise2(8.7*p);}`;
// The embedded WebP assets allow file:// play without a local web server.
const images={};
await Promise.all(Object.entries(window.ROAD_TEXTURES).map(async ([name,bytes])=>{
 const raw=Uint8Array.fromBase64?Uint8Array.fromBase64(bytes):Uint8Array.from(atob(bytes),v=>v.charCodeAt(0));
 const blob=new Blob([raw],{type:'image/webp'});
 const bitmap=await createImageBitmap(blob,{imageOrientation:'flipY',premultiplyAlpha:'none'});
 const t=new T.Texture(bitmap);t.flipY=false;t.needsUpdate=true;
 if(!name.endsWith('N'))t.colorSpace=T.SRGBColorSpace;
 t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
 images[name]=t
}));
delete window.ROAD_TEXTURES;
images.sky.wrapT=T.ClampToEdgeWrapping;
const alpineGLSL=`
 uniform sampler2D horizon;
 vec3 alpine(vec3 v){
  float longitude=.813+atan(v.x,-v.z)/6.283185;
  float elevation=asin(clamp(v.y,-1.,1.));
  float h=min(1.56,.083+max(elevation+cameraPosition.y*.00064,-.015)*1.08);
  vec2 st=vec2(longitude,1.-(2048.-1303.797*h)/2176.);
  vec3 day=texture2D(horizon,st).rgb;
  float haze=1.-smoothstep(-.03,.26,elevation);
  return mix(day*vec3(1.07,1.04,1.02),vec3(.53,.69,.83),.17*haze*haze);
 }`;
const sky=new T.Mesh(new T.SphereGeometry(1300,48,32),new T.ShaderMaterial({
 side:T.BackSide,depthWrite:false,uniforms:{horizon:{value:images.sky}},
 vertexShader:'varying vec3 d; void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:`varying vec3 d;
 ${alpineGLSL}
 void main(){
  gl_FragColor=vec4(alpine(normalize(d)),1.);
  #include <colorspace_fragment>
 }`
}));
sky.renderOrder=-5;scene.add(sky);
scene.add(new T.HemisphereLight(0xd4e5ff,0xa8a39a,1.44));
const sun=new T.DirectionalLight(0xffe4bb,2.55);
sun.target.position.set(0,34,0);sun.position.set(-1100,964,-736);scene.add(sun,sun.target);

// Bake directional shadows once. The moving car has a separate contact shadow.
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
sun.castShadow=true;
Object.assign(sun.shadow.camera,{left:-820,right:820,top:660,bottom:-660,near:300,far:3000});
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.mapSize.set(4096,4096);sun.shadow.bias=-.00018;sun.shadow.normalBias=.09;
sun.shadow.autoUpdate=false;sun.shadow.needsUpdate=true;

// Static scenery shares a vertex-colored mesh.
let xyz=[],rgb=[],uv=[];
function vert(p,c){xyz.push(p.x,p.y,p.z);rgb.push(c.r,c.g,c.b)}
function tri(a,b,c,col){col=new T.Color(col);vert(a,col);vert(b,col);vert(c,col)}
function quad(a,b,c,d,col){tri(a,b,c,col);tri(a,c,d,col)}
function bake(mat,tex=false){
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
 if(tex)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();
 const mesh=new T.Mesh(g,mat||new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,flatShading:true}));mesh.receiveShadow=true;scene.add(mesh);xyz=[];rgb=[];uv=[];return mesh
}
function texture(w,h,draw){
 let c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);
 let t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t
}
const cube=new T.BoxGeometry();
function shape(g,p,w,h,l,col,rot=0){
 let a=g.attributes.position,c=new T.Color(col),cs=cos(rot),sn=sin(rot);
 for(let j=0;j<(g.index?g.index.count:a.count);j++){
 let k=g.index?g.index.getX(j):j,x=a.getX(k)*w,z=a.getZ(k)*l;
 vert(new V(p.x+x*cs+z*sn,p.y+a.getY(k)*h,p.z+z*cs-x*sn),c)
 }}
function box(p,w,h,l,c,r){shape(cube,p,w,h,l,c,r)}
// A continuous height field shared by the ground, roads, suspension and camera.
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
function height(x,z){
 const u=x+480;
 const border=smooth((max(abs(z),x)-550)/50);
 return -10*border+(1-border)*(6+.068*u+smooth((u+30)/220)*(9*sin(z/97)+8*cos((x+z)/93)+7*sin((x-z)/108))
 +30*Math.exp(-((x-311)**2+(z+231)**2)/47000)
 +4*sin(z/70+x/94)-.37*max(0,-u-15))
}
const ground=(x,z)=>new V(x,height(x,z)-.11,z);
const routes=[],segments=[],grid=new Map(),objects=new Map();
const key=(i,j)=>i*1000+j,cell=x=>Math.floor(x/32);
function put(index,k,item){if(!index.has(k))index.set(k,[]);index.get(k).push(item)}
function road(name,nodes,loop=false){
 const spline=new T.CatmullRomCurve3(nodes.map(([x,z])=>new V(x,0,z)),loop);
 spline.arcLengthDivisions=4500;
 const length=spline.getLength(),n=Math.ceil(length/2.8),pts=spline.getSpacedPoints(n);
 const route={name,length,pts,loop,id:routes.length};
 routes.push(route);
 const directions=pts.map((p,i)=>pts[i===n?(loop?1:n):i+1].clone().sub(pts[i===0?(loop?n-1:0):i-1]).normalize());
 for(let i=0;i<n;i++){
  const a=pts[i],b=pts[i+1],d=b.clone().sub(a),len=d.length();d.normalize();
  const seg={a,b,d,len,route,start:i*length/n,da:directions[i],db:directions[i+1]};
  segments.push(seg);
  for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++)put(grid,key(cell(a.x)+j,cell(a.z)+k),seg)
 }
}
const A=[-435,-135],B=[-36,-421],C=[462,15],D=[-80,414],E=[-448,215],F=[14,8];
road('Göl Yolu',[[-470,0],[-464,-70],A,[-440,-227],[-330,-351],[-213,-343],B,[92,-478],[202,-397],[341,-419],[483,-323],[400,-217],[475,-117],C,[371,145],[447,255],[366,420],[207,465],[65,364],D,[-184,476],[-338,420],[-415,344],E,[-481,106]],true);
road('Çamlık Yolu',[A,[-340,-116],[-293,-193],[-195,-203],[-121,-87],[-53,-84],F,[121,34],[207,-56],[283,-31],[350,44],C]);
road('Zirve Geçidi',[B,[-8,-306],[97,-256],[56,-152],[-6,-104],F,[12,121],[-69,208],[2,301],D]);
road('Vadi Yolu',[E,[-320,231],[-269,145],[-162,135],[-99,53],F]);
road('Seyir Yolu',[[97,-256],[154,-310],[261,-311],[316,-217],[253,-138],[207,-56]]);
function nearest(x,z,global=false){
 let best=Infinity,seg,px,pz;
 for(const s of global?segments:grid.get(key(cell(x),cell(z)))||[]){
  const t=clamp((x-s.a.x)*s.d.x+(z-s.a.z)*s.d.z,0,s.len);
  const a=s.a.x+t*s.d.x,b=s.a.z+t*s.d.z,d=(a-x)**2+(b-z)**2;
  if(d<best){best=d;seg=s;px=a;pz=b}
 }
 return {seg,x:px,z:pz,d:Math.sqrt(best)}
}
function obstacle(p,r){
 if(nearest(p.x,p.z).d<r+8||p.y<-4)return false;
 for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++)put(objects,key(cell(p.x)+j,cell(p.z)+k),{p,r});
 return true
}
function blocked(x,z){
 if(x< -507||x>555||abs(z)>550||height(x,z)<-4.6)return true;
 for(const o of objects.get(key(cell(x),cell(z)))||[])if((x-o.p.x)**2+(z-o.p.z)**2<(o.r+1.35)**2)return true;
 return false
}
function edge(s,end,w,offset=0){
 const p=end?s.b:s.a,d=end?s.db:s.da,x=p.x-d.z*w,z=p.z+d.x*w;
 return new V(x,height(x,z)+offset,z)
}
const junctions=[A,B,C,D,E,F,[97,-256],[207,-56]];
function ribbon(s,l,r,y,paved){
 const cross=junctions.some(([x,z])=>(s.a.x-x)**2+(s.a.z-z)**2<110);
 quad(edge(s,false,l,y),edge(s,false,r,y),edge(s,true,r,y),edge(s,true,l,y),cross?0:0xffffff);
 if(paved){
  const a=s.start,b=a+s.len;
  uv.push(l,a,r,a,r,b,l,a,r,b,l,b)
 }
}

const tarmac=new T.MeshStandardMaterial({map:images.asphalt,normalMap:images.roadN,
 normalScale:new T.Vector2(.88,.88),roughness:.73,side:T.DoubleSide});
const vehiclePose=new T.Vector4(0,0,0,1);
tarmac.vertexColors=true;
images.asphalt.repeat.set(.135,.135);images.roadN.repeat.copy(images.asphalt.repeat);
tarmac.onBeforeCompile=shader=>{
 shader.uniforms.pose={value:vehiclePose};
 shader.vertexShader='varying vec2 roadPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
  #include <begin_vertex>
  roadPos=position.xz;
 `);
 shader.fragmentShader='uniform vec4 pose; varying vec2 roadPos;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
  #include <map_fragment>
  vec2 m = vMapUv / .135;
  float grit=diffuseColor.r;
  float lane=abs(abs(m.x)-2.74);
  float groove=1.-smoothstep(.0,.48,abs(lane-.83));
  float shoulder=smoothstep(4.7,5.84,abs(m.x));
  float grain=texture2D(map,vMapUv*vec2(2.3,.19)).r;
  float aa=max(.005,.58*fwidth(m.x));
  float mark=(1.-smoothstep(.077-aa,.077+aa,abs(m.x)+(grit-.065)*.24))
   *(1.-smoothstep(3.93,4.02,mod(m.y,10.)));
  mark=max(mark,1.-smoothstep(.083-aa,.083+aa,abs(abs(m.x)-5.4)));
  vec3 aggregate=clamp((diffuseColor.rgb-.068)*2.75+.068,.014,.24);
  diffuseColor.rgb=aggregate*vec3(.93,1.,1.13)*(.51+grain*7.5)*(1.-.24*groove+.48*shoulder);
  diffuseColor.rgb+=vec3(.56,.55,.51)*mark*vColor.r*clamp(.17+grit*9.+grain*2.,.25,1.);
 `).replace('#include <color_fragment>','').replace('#include <opaque_fragment>',`
  vec2 point=roadPos-pose.xy;
  mat2 turn=mat2(pose.w,pose.z,-pose.z,pose.w);
  vec2 sh=turn*vec2(1.18,.79);
  vec2 local=turn*point;
  float occ=0.;
  for(int j=0;j<6;j++){
   float f=float(j)/5.;
   vec2 q=abs(local-f*sh)-vec2(.91,2.08)+vec2(.09,.18)*f+.20;
   float edge=length(max(q,vec2(0.)))+min(max(q.x,q.y),0.)-.34;
   occ=max(occ,1.-smoothstep(-.04,.04+f*.045,edge));
  }
  outgoingLight*=mix(vec3(1.),vec3(.38,.46,.56),occ);
  #include <opaque_fragment>
 `)
};
for(const s of segments)for(let w=-2;w<2;w++)ribbon(s,w*2.9,(w+1)*2.9,.004*s.route.id,true);
bake(tarmac,true);
function planar(mat,size,shadow=false){
 for(let i=0;i<xyz.length;i+=3)uv.push(xyz[i]/size,xyz[i+2]/size);
 bake(mat,true).castShadow=shadow
}
for(const s of segments)for(const side of [-1,1])ribbon(s,side*5.78,side*(6.8+.09*rand()),-.042,false);
planar(new T.MeshLambertMaterial({map:images.gravel,side:T.DoubleSide,color:0xe8e9ec}),2.8);
const earth=new T.MeshLambertMaterial({vertexColors:true,map:images.grass,side:T.DoubleSide});
for(let x=-600;x<600;x+=120)for(let z=-600;z<600;z+=120){
 for(let i=x;i<x+120;i+=4)for(let j=z;j<z+120;j+=4){
  const c=new T.Color(0xc5e7ae).multiplyScalar(.92+.12*sin(i*.04)*cos(j*.078)+.05*rand());
  quad(ground(i,j),ground(i,j+4),ground(i+4,j+4),ground(i+4,j),c)
 }
 planar(earth,4.6,true)
}
// Keep roadside furniture out of junctions.
function clearEdge(p){return nearest(p.x,p.z).d>6.15}
for(let i=0;i<segments.length;i+=6){
 const s=segments[i],a=atan2(-s.d.x,-s.d.z);
 for(const side of [-1,1]){
  const p=edge(s,false,side*6.5);
  if(!clearEdge(p))continue;
  box(p.clone().add(new V(0,.4,0)),.12,1.14,.13,0xeeeeeb,a);
  box(p.clone().add(new V(0,.8,0)),.13,.25,.14,0x182028,a);
  box(p.clone().add(new V(0,.8,0)),.08,.13,.15,0xffaa43,a)
 }
}
bake().castShadow=true;
const baseRock=new T.IcosahedronGeometry(1,1);
for(let i=0;i<segments.length;i+=4){
 const r=1+rand()*3.2,rot=rand()*tau;
 const p=edge(segments[i],false,(rand()>.43?1:-1)*(14+rand()*25),-.9),h=r*(.75+rand()*.67);
 if(!obstacle(p,r*1.18))continue;

 const tint=new T.Color(0xe1ecfc).multiplyScalar(.73+rand()*.42);
 const attr=baseRock.attributes.position;
 const point=k=>{
  let v=new V().fromBufferAttribute(attr,k);
  v.multiplyScalar(1+.126*sin(v.x*7+rot)*cos(v.z*5+v.y*8)+.057*sin(v.y*18+rot+v.z*8));
  return v.multiply(new V(r,h,r*1.23)).add(p)
 };
 for(let j=0;j<attr.count;j+=3){
  const a=point(j),b=point(j+1),c=point(j+2),n=b.clone().sub(a).cross(c.clone().sub(a));
  tri(a,b,c,tint);
  const axis=abs(n.x)>abs(n.y)&&abs(n.x)>abs(n.z)?'x':abs(n.y)>abs(n.z)?'y':'z';
  for(const v of [a,b,c])uv.push((axis==='x'?v.z:v.x)/4,(axis==='y'?v.z:v.y)/4)
 }
}
bake(new T.MeshStandardMaterial({vertexColors:true,map:images.rock,normalMap:images.stoneN,
 normalScale:new T.Vector2(.64,.64),roughness:.94}),true).castShadow=true;
// Crossed foliage planes, with a separate trunk and broadleaf ground cover.
const woods=[];
for(let x=-510;x<570;x+=90)for(let z=-550;z<550;z+=90){
 for(let i=0;i<55;i++){
  const p=ground(x+90*rand(),z+90*rand());
  if(sin(p.x/52)*cos(p.z/68)<-.28||!obstacle(p,.36))continue;
  woods.push([p,6+rand()*16])
 }
}
for(let i=0;i<segments.length;i+=2){
 const p=edge(segments[i],false,(rand()>.5?1:-1)*(10+rand()*15),-.18);
 if(obstacle(p,.34))woods.push([p,6+rand()*12])
}

function foliage(p,height,width,rotation,id,tint){
 const x=width*.5*cos(rotation),z=width*.5*sin(rotation);
 const a=new V(p.x-x,p.y,p.z-z),b=new V(p.x+x,p.y,p.z+z);
 quad(a,b,new V(b.x,p.y+height,b.z),new V(a.x,p.y+height,a.z),tint);
 const l=id*.25+.002,r=l+.246;
 uv.push(l,0,r,0,r,1,l,0,r,1,l,1)
}
function plantBatch(map,cutoff,shadow){
 const mat=new T.MeshLambertMaterial({map,side:T.DoubleSide,alphaTest:cutoff,vertexColors:true});
 mat.onBeforeCompile=shader=>{shader.vertexShader=shader.vertexShader.replace('#include <defaultnormal_vertex>',`
 #include <defaultnormal_vertex>
 transformedNormal=normalMatrix*vec3(0.,1.,0.);
 `);shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`
 #include <normal_fragment_maps>
 normal*=faceDirection;
 `)};
 const mesh=bake(mat,true);
 if(!shadow)mesh.layers.set(1);
 mesh.castShadow=shadow;
 if(shadow)mesh.customDepthMaterial=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,map,alphaTest:.48,side:T.DoubleSide})
}
camera.layers.enable(1);
for(const [i,[p,h]] of woods.entries()){
 let a=rand()*PI,id=Math.floor(rand()*4),w=h*(.37+rand()*.18);
 const tint=new T.Color(0xd5efea).multiplyScalar(.8+rand()*.54);
 p.y-=.48;
 for(let k=0;k<3;k++)foliage(p,h,w,a+k*PI/3,id,tint)
 if(i%100===99||i===woods.length-1)plantBatch(images.pines,.34,true)
}
for(let i=0;i<segments.length;i++){
 for(let j=0;j<5;j++){
  const p=edge(segments[i],false,(rand()>.5?1:-1)*(6.9+rand()*2.6),-.105);
  p.addScaledVector(segments[i].d,rand()*2.4);
  if(!clearEdge(p))continue;
 const h=.21+rand()*.46,a=rand()*PI,id=Math.floor(rand()*4);
 p.y-=h*.12;
  const tint=new T.Color(0xdfe6bd).multiplyScalar(.72+rand()*.38);
  foliage(p,h,h*2.45,a,id,tint);foliage(p,h,h*2.45,a+PI/2,id,tint)
 }
 if(i%48===47||i===segments.length-1)plantBatch(images.herbs,.4,false)
}
const waves={value:0};
const lake=new T.Mesh(new T.PlaneGeometry(4400,4400),new T.ShaderMaterial({
 uniforms:{horizon:{value:images.sky},clock:waves},
 vertexShader:`varying vec3 p;void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
 fragmentShader:`varying vec3 p;uniform float clock;
 ${noiseGLSL}
 ${alpineGLSL}
 void main(){
 vec3 ray=normalize(p-cameraPosition);
 float wave=fbm(p.xz*vec2(.66,2.8)+vec2(clock*.21,clock*.77));
 float d=distance(cameraPosition,p);
 vec3 reflected=normalize(vec3(ray.x+.026*(wave-.5),-ray.y+.14*(wave-.5),ray.z));
 vec3 water=mix(vec3(.002,.174,.22),alpine(reflected)*vec3(.78,1.,1.04),.59*pow(1.+ray.y,3.));
 float sun=pow(max(dot(normalize(ray.xz),normalize(vec2(-.86,-1.))),0.),16.);
 water+=vec3(1.,.94,.79)*sun*(.04+.9*smoothstep(.69,.8,wave));
 water*=.82+.36*wave;
 gl_FragColor=vec4(water,1.);
 #include <colorspace_fragment>
 }`
}));lake.rotation.x=-PI/2;lake.position.y=-5;scene.add(lake);

const car=new T.Group();scene.add(car);

function part(g,c,x,y,z,parent=car,lit=true){
 const m=c.isMaterial?c:lit?new T.MeshPhongMaterial({color:c,specular:0x444444,shininess:35,flatShading:true}):new T.MeshBasicMaterial({color:c});
 let o=new T.Mesh(g,m);o.position.set(x,y,z);parent.add(o);return o
}
function block(w,h,l,...args){return part(new T.BoxGeometry(w,h,l),...args)}
// Render one face at a time while moving. Skip distant detail in the reflection pass.
const env=new T.WebGLCubeRenderTarget(256,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
const probe=new T.CubeCamera(.2,1600,env);
probe.position.set(-470,height(-470,0)+1.8,0);
probe.update(renderer,scene);
let face=0;
const lastProbe=probe.position.clone();
function reflectScene(p){
 if(face===0&&lastProbe.distanceToSquared(p)<1.4)return;
 if(face===0)lastProbe.copy(p);
 probe.position.set(p.x,p.y+1.65,p.z);
 probe.updateMatrixWorld();
 car.visible=false;
 const side=probe.children[face];
 env.texture.generateMipmaps=face===5;
 renderer.setRenderTarget(env,face);
 renderer.render(scene,side);
 renderer.setRenderTarget(null);
 car.visible=true;
 face=(face+1)%6
}
function finish(color,reflectivity,shine=70){
 const mat=new T.MeshPhongMaterial({color,envMap:env.texture,reflectivity,combine:T.MixOperation,
 specular:0x989898,shininess:shine,side:T.DoubleSide});
 mat.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec3 localPos;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nlocalPos=position;');
  shader.fragmentShader='varying vec3 localPos;\n'+shader.fragmentShader.replace('#include <envmap_fragment>',`
   float edge=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),4.);
   ${T.ShaderChunk.envmap_fragment.replaceAll('specularStrength * reflectivity','min(.9,reflectivity + edge*.44)')}
   if(reflectivity>.185 && reflectivity<.26 && localPos.z>.78){
    float stripe=abs(fract(localPos.y*26.)-.5);
    outgoingLight*=.68+.31*smoothstep(1.,1.4,localPos.y);
    outgoingLight+=vec3(.014,.009,.006)*(1.-smoothstep(.015,.12,stripe));
   }
  `)
 };
 return mat
}
const enamel=finish(0xff6106,.082,130),windowTint=finish(0x03101d,.21,96),trim=finish(0x090d13,.045),
 alloy=finish(0x87919e,.55),rubber=new T.MeshLambertMaterial({color:0x111317}),
 brake=new T.MeshBasicMaterial({color:0xff1834}),wheel=[];
enamel.emissive.setHex(0x721500);
windowTint.specular.setHex(0x333b45);
trim.specular.setHex(0x1b2227);

// Each horizontal profile uses a rounded rectangle with independent nose and tail.
function body(rows,mat,n=4,bulge=0){
 const points=[],faces=[],steps=96;
 for(let [y,w,front,rear] of rows){
  for(let k=0;k<steps;k++){
   let a=tau*k/steps,f=v=>Math.sign(v)*abs(v)**(2/n),
   z=(rear+front)/2+(rear-front)*.5*f(cos(a)),
   x=w*f(sin(a))*(1+bulge*Math.exp(-((abs(z)-1.41)**2)/.32));
   points.push(x,y,z)
  }
 }
 for(let i=0;i<rows.length-1;i++)for(let j=0;j<steps;j++){
  let a=i*steps+j,b=i*steps+(j+1)%steps;
  faces.push(a,b,a+steps,b,b+steps,a+steps)
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setIndex(faces);g.computeVertexNormals();return part(g,mat,0,0,0)
}
body([[.14,.95,-2.24,2.19],[.18,1,-2.26,2.24],[.28,.99,-2.21,2.2],[.52,1,-2.15,2.21]],trim,5,.04);
body([[.25,.981,-2.22,2.14],[.31,.997,-2.24,2.21],[.44,1,-2.255,2.25],
 [.56,.99,-2.26,2.26],[.62,.993,-2.24,2.225],[.68,1.01,-2.22,2.193],
 [.84,1.018,-2.11,2.175],[.91,1.013,-1.97,2.205],[.956,.99,-1.85,2.16],
 [.985,.94,-1.62,1.995],[1,.84,-1.31,1.85],[1.01,.61,-1,1.65],[1.013,0,.3,.3]],enamel,5,.065);
body([[.956,.963,-1.36,1.86],[1.04,.927,-1.22,1.71],[1.21,.835,-.89,1.31],
 [1.335,.748,-.58,.96],[1.394,.681,-.398,.685],[1.411,.619,-.28,.51]],windowTint,3.35);
body([[1.357,.733,-.517,.856],[1.396,.695,-.43,.746],[1.431,.605,-.338,.62],
 [1.449,.43,-.22,.46],[1.456,0,.1,.1]],enamel,3.4);
function line(points,r,mat){
 let path=new T.CatmullRomCurve3(points.map(p=>new V(...p)));
 return part(new T.TubeGeometry(path,points.length*4,r,8,false),mat,0,0,0)
}
function oval(x,y,z,w,h,d,mat,parent=car){
 let o=part(new T.SphereGeometry(1,32,16),mat,x,y,z,parent);o.scale.set(w,h,d);return o
}
const led=new T.MeshBasicMaterial({color:0xffc2af});
function tail(x,y){return 2.223-.38*abs(x)**6+.045*(.8-y)}
// Recessed rear fascia and wrap-around light guides.
const panel=[],indices=[];
for(let i=0;i<=80;i++){
 let x=(i-40)*.024,edge=(abs(x)/.96)**8;
 for(let y of [.669+.116*edge,.87+.009*edge])panel.push(x,y,tail(x,y));
 let a=i*2;if(i)indices.push(a-2,a,a-1,a,a+1,a-1)
}
const fascia=new T.BufferGeometry();fascia.setAttribute('position',new T.Float32BufferAttribute(panel,3));fascia.setIndex(indices);fascia.computeVertexNormals();part(fascia,trim,0,0,0);
for(let s of [-1,1]){
 const rail=(pts,r,m)=>line(pts.map(([x,y,z])=>[s*x,y,z]),r,m);
 rail([[.92,.961,-1.06],[.843,1.145,-.85],[.718,1.33,-.49],[.644,1.392,-.29]],.032,enamel);
 rail([[.608,1.384,.58],[.667,1.325,.79],[.77,1.16,1.14],[.846,1.014,1.5],[.884,.99,1.76]],.084,enamel);
 rail([[.907,1,-.63],[.89,1.05,-.56],[1.085,1.106,-.52]],.027,trim);
 oval(1.105*s,1.112,-.53,.147,.067,.126,enamel);
 oval(1.109*s,1.11,-.477,.139,.056,.085,trim);
 rail([[.958,.969,-1.66],[.976,.978,-1.39],[.927,.989,-.82]],.015,trim);
 rail([[.972,.971,.95],[.991,.977,1.36],[.928,.98,1.76],[.77,.969,2.01]],.025,enamel);
 rail([[.997,.207,-1.05],[1.027,.19,0],[1.034,.216,1.1]],.046,trim);
 const light=(points,r,m,lift)=>rail(points.map(([x,y])=>[x,y,tail(x,y)+lift]),r,m);
 const outline=[[.07,.812],[.39,.812],[.69,.82],[.91,.845],[.849,.775],[.74,.752],[.45,.749]];
 light(outline,.034,new T.MeshBasicMaterial({color:0x8d0016}),.012);
 light(outline,.021,brake,.037);light(outline.slice(0,4),.0055,led,.058);
 for(let j=0;j<4;j++){
  let x=.505+j*.061;light([[x,.748],[x+.036,.81]],.009,brake,.033)
 }
 rail([[.43,.75,-2.188],[.709,.791,-2.13],[.88,.819,-1.988]],.048,trim);
 rail([[.43,.774,-2.222],[.709,.819,-2.16],[.88,.842,-2.025]],.018,new T.MeshBasicMaterial({color:0xe1fcff}));
 oval(.704*s,.397,2.155,.276,.143,.106,trim);
 for(let x of [.607,.797]){
  let z=2.307-(x-.607)*.22;
  part(new T.CylinderGeometry(.089,.093,.22,32),trim,s*x,.364,z-.115).rotation.x=PI/2;
  part(new T.TorusGeometry(.079,.009,10,32),alloy,s*x,.364,z);
  part(new T.CircleGeometry(.074,32),0x040509,s*x,.364,z+.001,car,false)
 }
 for(let z of [-1.44,1.43]){
  let hub=new T.Group();hub.position.set(s*.96,.374,z);car.add(hub);wheel.push(hub);
  part(new T.CylinderGeometry(.374,.374,.292,48),rubber,0,0,0,hub).rotation.z=PI/2;
  part(new T.CylinderGeometry(.288,.288,.3,40),trim,0,0,0,hub).rotation.z=PI/2;
  for(let r of [.29,.081])part(new T.TorusGeometry(r,.012,8,48),alloy,s*.158,0,0,hub).rotation.y=PI/2;
  for(let j=0;j<10;j++){
   let a=tau*j/10;block(.023,.22,.026,alloy,s*.16,.174*cos(a),.174*sin(a),hub).rotation.x=a+.21
  }
  const lip=[];for(let j=0;j<=20;j++){let a=PI*j/20;lip.push([1.015+.071*sin(a),.324+.469*sin(a),z+.426*cos(a)])}
  rail(lip,.036,enamel)
 }
}
line([[-.912,.976,1.946],[-.75,1.01,2.09],[0,1.016,2.158],[.75,1.01,2.09],[.912,.976,1.946]],.028,trim);
line([[-.22,1.378,.839],[0,1.384,.862],[.22,1.378,.839]],.012,brake);
line([[-.052,.809,2.249],[0,.734,2.251],[.052,.809,2.249]],.011,alloy);
block(.974,.22,.18,trim,0,.329,2.196);
for(let j=-3;j<=3;j++)block(.025,.162,.33,trim,j*.143,.221,2.151).rotation.x=-.23;
const plate=texture(512,128,c=>{
 c.fillStyle='#10121a';c.fillRect(0,0,512,128);c.fillStyle='#eff2f4';c.fillRect(7,7,498,114);
 c.fillStyle='#094aaa';c.fillRect(7,7,51,114);c.fillStyle='white';c.font='bold 24px Arial';c.fillText('TR',15,105);
 c.fillStyle='#10161e';c.font='bold italic 88px Arial';c.textAlign='center';c.fillText('V İ R A J',278,97)
});
part(new T.PlaneGeometry(.525,.137),new T.MeshBasicMaterial({map:plate}),0,.548,2.274);

const shadow=texture(128,128,c=>{let g=c.createRadialGradient(64,64,15,64,64,64);g.addColorStop(0,'#000e');g.addColorStop(.55,'#000a');g.addColorStop(1,'#0000');c.fillStyle=g;c.fillRect(0,0,128,128)});
part(new T.PlaneGeometry(4.4,7.6),new T.MeshBasicMaterial({map:shadow,transparent:true,depthWrite:false}),.18,.031,-.09).rotation.x=-PI/2;
const signTex=texture(128,128,c=>{c.fillStyle='#171c22';c.fillRect(0,0,128,128);c.fillStyle='#ffbf21';c.fillRect(5,5,118,118);c.fillStyle='#141922';c.beginPath();c.moveTo(21,12);for(let p of [[65,12],[108,64],[65,116],[21,116],[65,64]])c.lineTo(...p);c.fill()});
const signMat=new T.MeshBasicMaterial({map:signTex,side:T.DoubleSide});
for(let i=0;i<segments.length;i+=6){
 const s=segments[i],d=s.da,other=segments[i+6];
 if(!other||s.route!==other.route)continue;
 const bend=d.x*other.d.z-d.z*other.d.x;
 if(abs(bend)<.29)continue;
 const side=bend>0?-1:1,p=edge(s,false,side*7);
 if(!clearEdge(p))continue;
 block(.09,1.95,.09,0x44484a,p.x,p.y+.84,p.z,scene);
 let o=part(new T.PlaneGeometry(1.24,1.24),signMat,p.x,p.y+1.73,p.z,scene);
 o.rotation.y=atan2(-d.x,-d.z);o.scale.x=-side
}
const keys=new Set();let paused=false,view=0,speed=0,steer=0,yaw=0,heading=0,started=false,dist=0,toastTimer,wide=false;
function slope(x,z,a){
 const u=sin(a)*2,v=cos(a)*2;
 return Math.atan((height(x-u,z-v)-height(x+u,z+v))/4)
}
function place(){
 const p=car.position,near=nearest(p.x,p.z);
 p.y=height(p.x,p.z)-.11*smooth((near.d-5.7)/1.15);
 car.rotation.set(slope(p.x,p.z,yaw),yaw,slope(p.x,p.z,yaw-PI/2)-steer*min(abs(speed)*.001,.032),'YXZ')
}
function toast(t){$('toast').textContent=t;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,1800)}
function reset(all=false){
 if(all){dist=0;started=false}
 const n=all?nearest(-470,0):nearest(car.position.x,car.position.z,true);
 const d=n.seg.d;
 const a=atan2(-d.x,-d.z);
 yaw=heading=a+(!all&&cos(yaw-a)<0?PI:0);
 car.position.set(n.x,0,n.z);speed=steer=0;place()
}
reset(true);
function pause(){
 paused=!paused;keys.clear();$('overlay').hidden=!paused;if(audio)audio[paused?'suspend':'resume']()
}
$('pause').onclick=$('go').onclick=pause;
$('restart').onclick=()=>{reset(true);pause()};
$('cam').onclick=()=>{view=(view+1)%3;toast(['Takip kamerası','Uzak kamera','Kaput kamerası'][view])};
$('reset').onclick=()=>{reset();toast('Yola döndün')};
let audio,osc,gain,sound=false;
$('sound').onclick=()=>{
 if(!audio){
 audio=new AudioContext();osc=audio.createOscillator();gain=audio.createGain();osc.type='sawtooth';
 const f=audio.createBiquadFilter();f.frequency.value=340;osc.connect(f).connect(gain).connect(audio.destination);gain.gain.value=0;osc.start()
 }
 audio.resume();sound=!sound;$('waves').setAttribute('d',sound?'M16 8q4 4 0 8M19 5q7 7 0 14':'M16 9l6 6m0-6-6 6')
};
const shortcuts={KeyH:'map',KeyC:'cam',KeyR:'reset',KeyM:'sound',Escape:'pause',KeyP:'pause'};
onkeydown=e=>{
 if(e.code==='Space'||e.code.startsWith('Arrow'))e.preventDefault();
 if(!e.repeat&&shortcuts[e.code]&&(!paused||['KeyP','Escape'].includes(e.code)))$(shortcuts[e.code]).click();
 if(!paused)keys.add(e.code)
};
onkeyup=e=>keys.delete(e.code);
onblur=()=>{keys.clear();if(started&&!paused)pause()};
document.querySelectorAll('[data-k]').forEach(b=>{
 b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);keys.add(b.dataset.k);b.classList.add('held')};
 b.onlostpointercapture=()=>{keys.delete(b.dataset.k);b.classList.remove('held')}
});
const pressed=(a,b)=>keys.has(a)||keys.has(b);
function drive(dt){
 let gas=pressed('KeyW','ArrowUp'),stop=pressed('KeyS','ArrowDown'),lock=keys.has('Space');
 let turn=+pressed('KeyA','ArrowLeft')-pressed('KeyD','ArrowRight');
 if(gas||stop)started=true;
 const prevX=car.position.x,prevZ=car.position.z;
 let old=speed;
 if(lock||gas&&stop)speed=Math.sign(speed)*max(0,abs(speed)-dt*13);
 else if(gas)speed+=(speed<0?16:9.8*(1-speed/61))*dt;
 else if(stop)speed-=(speed>0?17:5*(1+speed/15))*dt;
 else speed=Math.sign(speed)*max(0,abs(speed)-dt*(1.1+speed*speed*.0019));
 if(old*speed<0)speed=0;
 brake.color.set(stop||lock?0xff9999:0xff1633);
 steer+=(turn-steer)*(1-Math.exp(-dt*10));
 yaw+=steer*speed*dt*.205/(1+.095*abs(speed)+.0028*speed*speed)*(lock?1.65:1);
 heading+=atan2(sin(yaw-heading),cos(yaw-heading))*(1-Math.exp(-dt*(lock?2.7:13)));
 let p=car.position;p.x-=sin(heading)*speed*dt;p.z-=cos(heading)*speed*dt;
 if(blocked(p.x,p.z)){p.x=prevX;p.z=prevZ;speed=0}
 dist+=abs(speed)*dt;place();
 wheel.forEach((h,i)=>{h.rotation.x-=speed*dt/.38;if(i%2===0)h.rotation.y=steer*.32})
}

const map=$('map').getContext('2d'),dial=$('dial').getContext('2d');
map.scale(2,2);map.translate(105,105);dial.scale(2,2);dial.translate(120,120);
function circle(c,r,col,width=0,a=0,b=tau){
 c.beginPath();c.arc(0,0,r,a,b);c.fillStyle=c.strokeStyle=col;c.lineWidth=width||1;if(width)c.stroke();else c.fill()
}
function label(c,t,x,y,font,color='#fff'){
 c.fillStyle=color;c.textAlign='center';c.font=font;c.fillText(t,x,y)
}
const orange='#ffb334';
const atlas=document.createElement('canvas');atlas.width=atlas.height=2400;
const ctx=atlas.getContext('2d');ctx.scale(2,2);ctx.translate(600,600);
for(let x=-600;x<600;x+=6)for(let z=-600;z<600;z+=6){
 const h=height(x,z);ctx.fillStyle=h<-5?'#185578':'hsl(150,22%,'+(19+h*.18)+'%)';ctx.fillRect(x,z,6,6)
}
for(const r of routes){
 ctx.beginPath();for(const p of r.pts)ctx.lineTo(p.x,p.z);
 ctx.strokeStyle='#152b32';ctx.lineWidth=17;ctx.stroke();
 ctx.strokeStyle=r.loop?'#ffb334':'#edf3ed';ctx.lineWidth=10;ctx.stroke()
}
function toggleMap(){wide=!wide;toast(wide?'Bölge haritası':'Yakın harita')}
$('map').onclick=toggleMap;
function hud(){
 const p=car.position,n=nearest(p.x,p.z);
 $('lap').textContent=(n.d<8?n.seg.route.name:'Arazi')+'  •  '+Math.round(p.y+5)+' m';
 let c=map;c.clearRect(-105,-105,210,210);
 circle(c,99,'#091e2ad9');circle(c,98,'#ffffff88',1.5);
 c.save();c.beginPath();c.arc(0,0,94,0,tau);c.clip();
 if(wide){
  c.drawImage(atlas,-84,-84,168,168);
  c.translate(p.x*.14,p.z*.14);c.rotate(-yaw);c.scale(.66,.66)
 }else{
  c.rotate(yaw);c.scale(.55,.55);c.translate(-p.x,-p.z);
  c.drawImage(atlas,-600,-600,1200,1200)
 }
 c.beginPath();c.moveTo(0,-14);c.lineTo(10,11);c.lineTo(0,6);c.lineTo(-10,11);c.closePath();c.strokeStyle='#182631';c.lineWidth=4;c.stroke();c.fillStyle='white';c.fill();c.restore();
 label(c,'K',wide?0:84*sin(yaw),wide?-80:-84*cos(yaw)+4,'bold 12px Arial');

 c=dial;c.clearRect(-120,-120,240,240);
 let km=Math.round(abs(speed)*3.6),gear=speed<-.01?'R':km===0?'N':min(6,1+Math.floor(km/39)),rpm=km%39/39;
 if(audio){osc.frequency.setTargetAtTime(40+rpm*97+km*.19,audio.currentTime,.08);gain.gain.setTargetAtTime(sound?.037:0,audio.currentTime,.04)}
 circle(c,112,'#0b1925de');circle(c,111,'#ffffff66',1.4);
 let a=PI*.76,b=PI*2.24;
 circle(c,99,'#ffffff45',6,a,b);circle(c,99,orange,6,a,a+(b-a)*max(.018,km/220));
 for(let i=0;i<=44;i++){
 let t=a+(b-a)*i/44,r=i%4?87:81;c.beginPath();c.moveTo(cos(t)*r,sin(t)*r);c.lineTo(cos(t)*92,sin(t)*92);c.strokeStyle=i>=38?'#ff6646':'#fff';c.lineWidth=i%4?1:2.4;c.stroke()
 }
 label(c,gear,0,-42,'italic bold 21px Arial',orange);
 label(c,km,0,20,'italic 900 68px Arial');
 label(c,'KM/H',0,42,'bold 13px Arial','#cbd6db');
 label(c,(dist/1000).toFixed(2).replace('.',',')+' km',0,79,'bold 15px Arial');
}
const loading=document.getElementById('loading');let last=performance.now();
function frame(now){
 requestAnimationFrame(frame);let dt=min(.1,(now-last)/1000);last=now;if(paused)return;
 while(dt>0){let step=min(dt,.012);drive(step);dt-=step}
 let a=heading,p=car.position,far=view===1,hood=view===2,back=hood?-.99:far?10:6.85;
 const pitch=slope(p.x,p.z,a);
 camera.position.set(p.x+sin(a)*back,p.y+(hood?1.37:far?5:2.93)-Math.tan(pitch)*back,p.z+cos(a)*back);
 camera.rotation.set(pitch+(hood?-.095:far?-.315:-.174),a,0,'YXZ');
 camera.fov=(hood?72:56)+min(9,abs(speed)*.22)+max(0,1-camera.aspect)*30;
 camera.updateProjectionMatrix();sky.position.copy(camera.position);
 vehiclePose.set(p.x,p.z,sin(yaw),cos(yaw));waves.value=now*.001;reflectScene(p);renderer.render(scene,camera);hud();if(loading.isConnected)loading.remove()
}
requestAnimationFrame(frame);

}
startDrive().catch(e=>{console.error(e);document.getElementById("loading").textContent="Oyun yüklenemedi. Sayfayı yenile."});

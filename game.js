'use strict';
async function startDrive(){
const T=THREE, $=id=>document.getElementById(id), V=T.Vector3, PI=Math.PI, tau=2*PI,
{sin,cos,abs,min,max,atan2}=Math, clamp=T.MathUtils.clamp;
let seed=278;
function rand(){seed=seed*16807%2147483647;return seed/2147483647}
const renderer=new T.WebGLRenderer({canvas:$('world'),antialias:true}),scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.06,1800);
let high=false,graphics;
function resize(){
 renderer.setPixelRatio(high?min(2,max(1.15,devicePixelRatio),Math.sqrt(4000000/(innerWidth*innerHeight))):min(devicePixelRatio,1.6));renderer.setSize(innerWidth,innerHeight);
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
const ambient=new T.HemisphereLight(0xd4e5ff,0xa8a39a,1.44);scene.add(ambient);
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
// Distance along either approach, mirrored around the middle of the strait.
const crossings=[-228,0,216];
const approach=x=>440-abs(x+920);
const deck=(d,tunnel)=>6+(tunnel?-29:23)*smooth(d/210);
function terrain(x,z){
 const d=approach(x);
 if(d>=0)return 6-18*smooth((d-32)/32)-15*smooth((abs(z)-495)/50);
 if(x<-920){
  const coast=smooth((max(abs(z)-475,-x-2130))/65);
  const hills=16+9*sin(z/83)+6*cos(x/70)+44*Math.exp(-((x+1880)**2+(z+206)**2)/37000);
  return (6+hills*smooth((-d-14)/290))*(1-coast)-12*coast
 }
 return 6+(mountains(x,z)-6)*smooth((-d-46)/90)-15*smooth((abs(z)-495)/50)*(1-smooth((-d-46)/90))
}
function height(x,z){
 const d=approach(x);
 if(d>0&&crossings.some(c=>abs(z-c)<14))return deck(d,abs(z)<14);
 return terrain(x,z)
}
function mountains(x,z){
 const u=x+480;
 const border=smooth((max(abs(z),x)-550)/50);
 return -10*border+(1-border)*(6+.068*u+smooth((u+30)/220)*(9*sin(z/97)+8*cos((x+z)/93)+7*sin((x-z)/108))
 +30*Math.exp(-((x-311)**2+(z+231)**2)/47000)
 +4*sin(z/70+x/94)-.37*max(0,-u-15))
}
const ground=(x,z)=>new V(x,terrain(x,z)-.11,z);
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
const ports=[[-1370,-228],[-1370,0],[-1370,216]];
road('Mercan Sahili',[...ports,[-1430,356],[-1630,429],[-1830,383],[-2020,427],[-2084,250],[-2050,0],[-2100,-200],[-1980,-391],[-1750,-427],[-1530,-381],[-1420,-332]],true);
road('Fener Bulvarı',[ports[1],[-1520,0],[-1660,72],[-1850,0],[-2050,0]]);
road('Kartal Sırtı',[[-1750,-427],[-1820,-292],[-1710,-179],[-1850,0],[-1760,174],[-1830,383]]);
road('Liman Caddesi',[ports[0],[-1500,-179],[-1520,0],[-1530,172],ports[2]]);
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
 if(approach(p.x)>-64&&crossings.some(c=>abs(p.z-c)<18+r))return false;
 if(nearest(p.x,p.z).d<r+8||p.y<-4)return false;
 for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++)put(objects,key(cell(p.x)+j,cell(p.z)+k),{p,r});
 return true
}
function blocked(x,z){
 const d=approach(x);
 if(d>0&&crossings.some(c=>abs(z-c)<12)){
  if(d<8)return false;
  return crossings.every(c=>abs(z-c)>9.2)||abs(z)<1.55
 }
 if(d>=8&&crossings.some(c=>abs(z-c)<14))return true;
 if(x< -2180||x>555||abs(z)>550||terrain(x,z)<-4.6)return true;
 for(const o of objects.get(key(cell(x),cell(z)))||[])if((x-o.p.x)**2+(z-o.p.z)**2<(o.r+1.35)**2)return true;
 return false
}
function edge(s,end,w,offset=0){
 const p=end?s.b:s.a,d=end?s.db:s.da,x=p.x-d.z*w,z=p.z+d.x*w;
 return new V(x,height(x,z)+offset,z)
}
const junctions=[...ports,[-470,0],[-440,-227],[-1520,0],[-1850,0],[-2050,0],[-1750,-427],[-1830,383],A,B,C,D,E,F,[97,-256],[207,-56]];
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
 const mesh=bake(mat,true);mesh.castShadow=shadow;return mesh
}
for(const s of segments)for(const side of [-1,1])ribbon(s,side*5.78,side*(6.8+.09*rand()),-.042,false);
planar(new T.MeshLambertMaterial({map:images.gravel,side:T.DoubleSide,color:0xe8e9ec}),2.8);
const earth=new T.MeshLambertMaterial({vertexColors:true,map:images.grass,side:T.DoubleSide});
for(let x=-2280;x<600;x+=120)if(x<-1200||x>=-600)for(let z=-600;z<600;z+=120){
 for(let i=x;i<x+120;i+=4)for(let j=z;j<z+120;j+=4){
  if(approach(i+2)>0&&abs(j+2)<12)continue;
  const c=new T.Color(x<-920?0xeadbaa:0xc5e7ae).multiplyScalar(.92+.12*sin(i*.04)*cos(j*.078)+.05*rand());
  quad(ground(i,j),ground(i,j+4),ground(i+4,j+4),ground(i+4,j),c)
 }
 planar(earth,4.6,true)
}
// Keep roadside furniture out of junctions.
function clearEdge(p){return !(approach(p.x)>-55&&crossings.some(c=>abs(p.z-c)<13))&&nearest(p.x,p.z).d>6.15}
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
for(let x=-2130;x<570;x+=90)if(x<-1380||x>=-510)for(let z=-550;z<550;z+=90){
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
const lake=new T.Mesh(new T.PlaneGeometry(6200,4400),new T.ShaderMaterial({
 uniforms:{horizon:{value:images.sky},clock:waves},
 vertexShader:`varying vec3 p;void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
 fragmentShader:`varying vec3 p;uniform float clock;
 ${noiseGLSL}
 ${alpineGLSL}
 void main(){
 // Keep the water surface outside the covered descent at both portals.
 if(abs(p.z)<12. && abs(p.x+920.)<388. && abs(p.x+920.)>290.)discard;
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
}));lake.rotation.x=-PI/2;lake.position.set(-850,-5,0);scene.add(lake);

// Build the three links after the rural scenery so they get their own markings.
const standardOnly=[],pavements=[],buildings=[],structures=[];
const links=['15 Temmuz Şehitler Köprüsü','Avrasya Tüneli','Fatih Sultan Mehmet Köprüsü'];
const landings=[-440,-470,-448];
const concrete=0x9ba7b0,steel=0x36495c;
for(const [index,z] of crossings.entries()){
 const tunnel=z===0,start=landings[index],end=-1370;
 road(links[index],[[start,z],[end,z]]);
 Object.assign(routes.at(-1),{highway:true,tunnel});
 const accent=index===0?0xb63735:0x237aa2;
 const y=x=>deck(approach(x),tunnel);
 for(const dir of [-1,1]){
  const x=dir<0?-518:-1322;
  const sign=texture(1024,192,c=>{
   c.fillStyle='#063b38';c.fillRect(0,0,1024,192);
   c.lineWidth=6;c.strokeStyle='#f4f7f4';c.strokeRect(8,8,1008,176);
   c.textAlign='center';c.fillStyle='#ffe087';c.font='bold 48px Arial';
   c.fillText(links[index].toLocaleUpperCase('tr'),512,70);
   c.fillStyle='white';c.font='bold 74px Arial';
   c.fillText(dir<0?'↑   MERCAN ADASI   ↑':'↑   DAĞ ADASI   ↑',512,152)
  });
  const panel=new T.Mesh(new T.PlaneGeometry(10,1.875),new T.MeshBasicMaterial({map:sign}));
  panel.position.set(x,y(x)+6.6,z+dir*5.4);
  panel.rotation.y=-dir*PI/2;
  scene.add(panel);
  box(new V(x+dir*.25,y(x)+6.6,z+dir*5.4),.4,2,10.4,steel);
  box(new V(x,y(x)+3.8,z+dir*10.6),.4,7.6,.4,steel)
 }
 bake(); // Keep sign supports separate from the asphalt material.
 const point=(x,w,h)=>new V(x,y(x)+h,z+w);
 // Strips follow the same vertical profile as the vehicle.
 function strip(x,b,w,h,v,k,color){
  quad(point(x,w,h),point(x,v,k),point(b,v,k),point(b,w,h),color)
 }
 function beam(a,b,r,color){
  const along=b.clone().sub(a).normalize();
  const normal=new V(-along.y,along.x,0).multiplyScalar(r);
  const side=new V(0,0,r);
  const ring=[normal,side,normal.clone().negate(),side.clone().negate()];
  for(let i=0;i<4;i++){
   const u=ring[i],v=ring[(i+1)%4];
   quad(a.clone().add(u),a.clone().add(v),b.clone().add(v),b.clone().add(u),color)
  }
 }
 // Tile the existing road texture over the four lanes.
 for(let x=start;x>end;x-=4){
  const b=max(end,x-4);
  const shade=t=>tunnel&&approach(t)>52?.81+.15*cos(t*PI/6):1;
  const aColor=new T.Color().setScalar(shade(x)),bColor=new T.Color().setScalar(shade(b));
  const l=point(x,-10.8,.065),r=point(x,10.8,.065);
  const u=point(b,10.8,.065),v=point(b,-10.8,.065);
  vert(l,aColor);vert(r,aColor);vert(u,bColor);
  vert(l,aColor);vert(u,bColor);vert(v,bColor)
 }
 pavements.push(planar(new T.MeshLambertMaterial({map:images.asphalt,vertexColors:true,side:T.DoubleSide}),1));
 for(let x=start;x>end;x-=4){
  const b=max(end,x-4),d=approach(x-2);
  if(d<0)continue;
  strip(x,b,-10.8,-1.6,10.8,-1.6,steel);
  for(const s of [-1,1]){
   const w=10.6*s;
   strip(x,b,w,-1.6,w,1,concrete);
   if(!tunnel)strip(x,b,w,1,11.9*s,1,concrete);
   strip(x,b,11.9*s,1,11.9*s,-1.6,steel);
   if(d>=8){
    strip(x,b,0,.76,.43*s,.76,concrete);
    strip(x,b,.43*s,.76,.43*s,0,steel)
   }
   if(tunnel){
    const next=t=>1+7.3*smooth(approach(t)/52);
    quad(point(x,w,1),point(x,w,next(x)),point(b,w,next(b)),point(b,w,1),0x778794);
    strip(x,b,s*10.55,.75,s*10.55,1.2,0x117d86);
    if(d<52){
     quad(point(x,w,next(x)),point(b,w,next(b)),point(b,s*12,next(b)),point(x,s*12,next(x)),concrete);
     quad(point(x,s*12,next(x)),point(b,s*12,next(b)),point(b,s*12,-1.6),point(x,s*12,-1.6),steel)
    }else{
     strip(x,b,w,5.4,s*8,8.2,0x354353);
     strip(x,b,s*8,8.2,0,8.2,0x1d2939);
     strip(x,b,0,8.5,s*12,8.5,concrete);
     strip(x,b,s*12,8.5,s*12,-1.6,concrete)
    }
   }
  }
 }
 structures.push(bake());
 if(tunnel){
  for(const x of [-532,-1308]){
   for(const s of [-1,1])box(point(x,11.4*s,4),2,9,1.6,concrete);
   box(point(x,0,8.9),2,1.6,24,steel)
  }
 }else{
  // Two H towers, parabolic main cables and vertical suspension rods.
  for(const s of [-1,1]){
   const w=s*11.55;
   for(const x of [-480,-1360])box(point(x,w,1),5,3,2.6,concrete);
   for(const x of [-664,-1176]){
    box(point(x,w,23),6,124,3.2,concrete);
    box(point(x,w,-29),11,19,9,steel);
    box(point(x,w,81),6.3,6,3.5,accent);
    if(s===1)for(const h of [62,79,-5])box(point(x,0,h),5,4,23,concrete)
   }
   function cable(x){
    const a=abs(x+920);
    return new V(x,a<=256?37+73*(a/256)**2:110-102*(a-256)/184,z+w)
   }
   for(let x=-1360;x<-480;x+=8){
    beam(cable(x),cable(x+8),.57,accent);
    if(x%16===0)beam(point(x,w,1),cable(x),.15,steel)
   }
   for(let x=-1352;x<-480;x+=16){
    box(point(x,w,1.6),.16,1.6,.16,steel);
    beam(point(x,w,2.3),point(x+16,w,2.3),.13,steel)
   }
  }
 }
 if(tunnel)structures.push(bake());else standardOnly.push(bake());
 // Paint and lighting share a single unlit batch per crossing.
 for(let x=-480;x>-1360;x-=4){
  const d=approach(x-2);
  for(const s of [-1,1]){
   for(const w of [1,5.4,9.8]){
    if(w===5.4&&x%12!==0)continue;
    strip(x,x-4,s*w,.095,s*(w+.16),.095,w===1?0xffbd43:0xf8f5df)
   }
   if(tunnel&&d>=52){
    if(x%12===0)strip(x,x-4,s*6.3,8.12,s*6.75,8.12,0xfff3cb);
    strip(x,x-4,s*10.55,1.36,s*10.55,1.48,0x63e3ee);
    if(x%48===0)box(point(x,s*10.5,3),1.6,1,.12,0x18bb91)
   }
  }
 }
 bake(new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
 if(!tunnel){
  for(let x=-480;x>-1360;x-=32){
   box(point(x,0,4),.14,7,.14,steel);
   box(point(x,0,7.5),.24,.18,4,0xffe0aa)
  }
  standardOnly.push(bake())
 }
}
// A waterfront district with terracotta roofs and a beacon on the western cape.
for(let x=-1620;x<=-1410;x+=30)for(let z=-310;z<310;z+=32){
 const p=ground(x,z),h=7+Math.floor(rand()*4)*3;
 if(!obstacle(p,11))continue;
 buildings.push({p,h});
 box(p.clone().add(new V(0,h/2-1,0)),15,h+2,14,rand()>.5?0xf5debc:0xd1dedf);
 box(p.clone().add(new V(0,h+.4,0)),16,1.2,15,0xaf5137);
 for(let i=3;i<h;i+=3)for(const side of [-1,1]){
  box(p.clone().add(new V(0,i,side*7)),12,1.4,.15,0x355369);
  box(p.clone().add(new V(side*7.5,i,0)),.15,1.4,11,0x355369)
 }
}
const beacon=ground(-2140,0);
obstacle(beacon,6);
for(let i=0;i<7;i++)box(beacon.clone().add(new V(0,i*5+1,0)),8-i*.5,5,8-i*.5,i%2?0xc63732:0xfaf1de);
box(beacon.clone().add(new V(0,34,0)),8,1,8,steel);
box(beacon.clone().add(new V(0,36,0)),4,3,4,0xffc345);
bake().castShadow=true;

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
 if(high&&lastProbe.distanceToSquared(p)>1600){
  // Refresh the complete reflection after a teleport or a quality switch.
  lastProbe.copy(p);probe.position.set(p.x,p.y+1.65,p.z);
  car.visible=false;env.texture.generateMipmaps=true;
  probe.update(renderer,scene);car.visible=true;face=0;return
 }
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

// Share the same wheel geometry across all four hubs.
function sedanGeometry(name){
 const [xyz,indices]=sedanMeshes[name],g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(xyz.map(mm=>mm/1000),3));
 g.setIndex(indices);
 g.computeVertexNormals();
 return g
}
const finishes={paint:enamel,glass:windowTint,trim,brake,light:new T.MeshBasicMaterial({color:0xfff4cc})};
for(const [name,material] of Object.entries(finishes)){
 part(sedanGeometry(name),material,0,0,0)
}
const tire=sedanGeometry('tire'),rim=sedanGeometry('rim');
for(const side of [-1,1]){
 for(const z of [-1.168,1.168]){
  const hub=new T.Group();
  hub.position.set(side*.706,.42,z);
  hub.scale.x=side;
  car.add(hub);
  wheel.push(hub);
  part(tire,rubber,0,0,0,hub);
  part(rim,alloy,0,0,0,hub)
 }
}
// Recessed rear light bar and twin LED strips.
block(1.79,.164,.044,trim,0,.757,2.219);
for(const side of [-1,1]){
 block(.622,.044,.018,brake,side*.57,.788,2.245);
 block(.464,.024,.018,brake,side*.649,.729,2.245)
}
const oldBody=car.children.filter(o=>!wheel.includes(o));
const plate=texture(512,128,c=>{
 c.fillStyle='#10121a';c.fillRect(0,0,512,128);c.fillStyle='#eff2f4';c.fillRect(7,7,498,114);
 c.fillStyle='#094aaa';c.fillRect(7,7,51,114);c.fillStyle='white';c.font='bold 24px Arial';c.fillText('TR',15,105);
 c.fillStyle='#10161e';c.font='bold italic 88px Arial';c.textAlign='center';c.fillText('V İ R A J',278,97)
});
part(new T.PlaneGeometry(.525,.137),new T.MeshBasicMaterial({map:plate}),0,.385,2.307);

const shadow=texture(128,128,c=>{let g=c.createRadialGradient(64,64,15,64,64,64);g.addColorStop(0,'#000e');g.addColorStop(.55,'#000a');g.addColorStop(1,'#0000');c.fillStyle=g;c.fillRect(0,0,128,128)});
const contact=part(new T.PlaneGeometry(4.4,7.6),new T.MeshBasicMaterial({map:shadow,transparent:true,depthWrite:false}),.18,.031,-.09);contact.rotation.x=-PI/2;
const signTex=texture(128,128,c=>{c.fillStyle='#171c22';c.fillRect(0,0,128,128);c.fillStyle='#ffbf21';c.fillRect(5,5,118,118);c.fillStyle='#141922';c.beginPath();c.moveTo(21,12);for(let p of [[65,12],[108,64],[65,116],[21,116],[65,64]])c.lineTo(...p);c.fill()});
const signMat=new T.MeshBasicMaterial({map:signTex,side:T.DoubleSide});
for(let i=0;i<segments.length;i+=6){
 const s=segments[i],d=s.da,other=segments[i+6];
 if(s.route.highway||!other||s.route!==other.route)continue;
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
 p.y=height(p.x,p.z)-(near.seg?.route.highway?0:.11)*smooth((near.d-5.7)/1.15);
 car.rotation.set(slope(p.x,p.z,yaw),yaw,slope(p.x,p.z,yaw-PI/2)-steer*min(abs(speed)*.001,.032),'YXZ')
}
function toast(t){$('toast').textContent=t;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,1800)}
function reset(all=false){
 if(all){dist=0;started=false}
 const n=all?nearest(-470,0):nearest(car.position.x,car.position.z,true);
 const d=n.seg.d;
 const a=atan2(-d.x,-d.z);
 yaw=heading=a+(!all&&cos(yaw-a)<0?PI:0);
 if(all)yaw=heading=PI/2;
 const lane=n.seg.route.highway?(sin(yaw)>0?-3:3):0;
 car.position.set(n.x,0,all?-3:n.z+lane);speed=steer=0;place()
}
reset(true);
function setQuality(enabled){
 if(enabled&&!graphics){
  graphics=createHighGraphics({T,scene,camera,renderer,sun,ambient,sky,lake,earth,images,
   crossings,approach,deck,buildings,structures,pavements,standardOnly,oldBody,car,
   enamel,windowTint,trim,brake,alloy,contact,vehiclePose,noiseGLSL,box,quad,tri,bake,texture})
 }
 high=enabled;
 graphics?.setEnabled(high);
 resize();
 face=0;lastProbe.set(1e6,0,0);
 $('quality').setAttribute('aria-checked',String(high));
 $('qualityInfo').textContent=high?'Açık · Daha fazla GPU gücü kullanır':'Kapalı · G tuşuyla değiştir';
 try{localStorage.setItem('viraj.high',high?'1':'0')}catch{}
}
let saved=false;
try{saved=localStorage.getItem('viraj.high')==='1'}catch{}
if(saved)setQuality(true);
$('quality').onclick=()=>{
 setQuality(!high);
 if(!paused)toast('Yüksek Grafik Modu '+(high?'açık':'kapalı'))
};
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
const shortcuts={KeyG:'quality',KeyH:'map',KeyC:'cam',KeyR:'reset',KeyM:'sound',Escape:'pause',KeyP:'pause'};
onkeydown=e=>{
 if(paused&&e.code==='Space'&&e.target.tagName==='BUTTON')return;
 if(e.code==='Space'||e.code.startsWith('Arrow'))e.preventDefault();
 if(!e.repeat&&shortcuts[e.code]&&(!paused||['KeyP','Escape','KeyG'].includes(e.code)))$(shortcuts[e.code]).click();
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
 wheel.forEach((h,i)=>{h.rotation.x-=speed*dt/.42;if(i%2===0)h.rotation.y=steer*.32})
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
const atlas=document.createElement('canvas');atlas.width=2880;atlas.height=1200;
const ctx=atlas.getContext('2d');ctx.translate(2280,600);
for(let x=-2280;x<600;x+=6)for(let z=-600;z<600;z+=6){
 const h=terrain(x,z);ctx.fillStyle=h<-5?'#185578':'hsl(150,22%,'+(19+h*.18)+'%)';ctx.fillRect(x,z,6,6)
}
for(const r of routes){
 ctx.beginPath();for(const p of r.pts)ctx.lineTo(p.x,p.z);
 ctx.strokeStyle='#152b32';ctx.lineWidth=17;ctx.stroke();
 ctx.strokeStyle=r.highway?(r.tunnel?'#44e5ed':'#ff755e'):r.loop?'#ffb334':'#edf3ed';ctx.lineWidth=10;ctx.stroke()
}
function toggleMap(){wide=!wide;$('map').classList.toggle('wide',wide);toast(wide?'Bölge haritası':'Yakın harita')}
$('map').onclick=toggleMap;
function hud(){
 const p=car.position,n=nearest(p.x,p.z);
 $('lap').textContent=(n.d<(n.seg?.route.highway?11:8)?n.seg.route.name:'Arazi')+'  •  '+Math.round(p.y+5)+' m';
 let c=map;c.clearRect(-105,-105,210,210);
 circle(c,99,'#091e2ad9');circle(c,98,'#ffffff88',1.5);
 c.save();c.beginPath();c.arc(0,0,94,0,tau);c.clip();
 if(wide){
  c.imageSmoothingQuality="high";
  c.drawImage(atlas,-86.4,-36,172.8,72);
  label(c,'MERCAN',-55,49,'bold 9px Arial');
  label(c,'DAĞ',51,49,'bold 9px Arial');
  c.translate((p.x+840)*.06,p.z*.06);c.rotate(-yaw);c.scale(.66,.66)
 }else{
  c.rotate(yaw);c.scale(.55,.55);c.translate(-p.x,-p.z);
  c.drawImage(atlas,-2280,-600,2880,1200)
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
 let a=heading,p=car.position,far=view===1,hood=view===2,back=hood?-1.12:far?10:6.85;
 const pitch=slope(p.x,p.z,a);
 camera.position.set(p.x+sin(a)*back,p.y+(hood?1.37:far?5:2.93)-Math.tan(pitch)*back,p.z+cos(a)*back);
 if(approach(p.x)>0&&abs(p.z)<12){
  camera.position.z=clamp(camera.position.z,-9.8,9.8);
  camera.position.y=min(camera.position.y,deck(approach(camera.position.x),true)+7.5)
 }
 camera.rotation.set(pitch+(hood?-.095:far?-.315:high?-.142:-.174),a,0,'YXZ');
 camera.fov=(hood?72:56)+min(9,abs(speed)*.22)+max(0,1-camera.aspect)*30;
 camera.updateProjectionMatrix();sky.position.copy(camera.position);
 vehiclePose.set(p.x,p.z,sin(yaw),cos(yaw));waves.value=now*.001;reflectScene(p);
 if(high)graphics.render();else renderer.render(scene,camera);
 hud();if(loading.isConnected)loading.remove()
}
requestAnimationFrame(frame);

}
startDrive().catch(e=>{console.error(e);document.getElementById("loading").textContent="Oyun yüklenemedi. Sayfayı yenile."});

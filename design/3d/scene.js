import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
const V=THREE.Vector3;
const mat=(color,o={})=>new THREE.MeshPhysicalMaterial({color,roughness:.32,clearcoat:.8,clearcoatRoughness:.18,envMapIntensity:1,...o});
const add=(p,g,m,x=0,y=0,z=0)=>{const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;p.add(o);return o};
const cap=(p,m,r,len,x,y,z,rz=0)=>{const o=add(p,new THREE.CapsuleGeometry(r,Math.max(.001,len-2*r),16,40),m,x,y,z);o.rotation.z=rz;return o};
const box=(p,m,w,h,d,r,x=0,y=0,z=0)=>add(p,new RoundedBoxGeometry(w,h,d,12,r),m,x,y,z);
const slab=(w,h,r,d,b)=>{const s=new THREE.Shape(),x=-w/2,y=-h/2;s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.absarc(x+w-r,y+r,r,-Math.PI/2,0);s.lineTo(x+w,y+h-r);s.absarc(x+w-r,y+h-r,r,0,Math.PI/2);s.lineTo(x+r,y+h);s.absarc(x+r,y+h-r,r,Math.PI/2,Math.PI);s.lineTo(x,y+r);s.absarc(x+r,y+r,r,Math.PI,1.5*Math.PI);const g=new THREE.ExtrudeGeometry(s,{depth:d,bevelEnabled:true,bevelSize:b,bevelThickness:b,bevelSegments:14,curveSegments:40});g.center();return g};
const C={white:'#F7F8FF',ink:'#2A4BE0',coral:'#FF4B36',blue:'#3563F5',blue2:'#8FB0FF',teal:'#0FA596',teal2:'#8DE8DA',amber:'#F28A0F',amber2:'#FFD59A',gold:'#FFC145'};
const check=(p,m,x,y,z,s=1)=>{const g=new THREE.Group();cap(g,m,.075,.36,-.13,-.05,0,Math.PI/4);cap(g,m,.075,.6,.11,.035,0,-Math.PI/4);g.position.set(x,y,z);g.scale.setScalar(s);p.add(g)};
const builds={
 // Bentuknya sama dengan design/logo/recapp-mark.svg: satu garis menyambung dan satu titik rekam.
 logo(g,grey,ink){const u=(x,y,z=0)=>new V((x-510)/200,-(y-512)/200,z),w=mat(grey?'#FFFFFF':ink?'#0B0D11':'#F4F6FA',{roughness:ink?.16:.2,clearcoat:1,clearcoatRoughness:.08}),r=mat(grey?'#bdbdbd':'#FF4B36',{roughness:.14,clearcoat:1,clearcoatRoughness:.04,emissive:grey?'#000':'#7a0d02',emissiveIntensity:.35});
  const R=.31;
  class Stroke extends THREE.Curve{getPoint(t,o=new V()){const S=365,A=165*1.5*Math.PI,q=t*(S+A);if(q<=S)return o.copy(u(330,780-q));const an=Math.PI-(q-S)/165;return o.copy(u(495+165*Math.cos(an),415-165*Math.sin(an)))}}
  const P=new Stroke();
  add(g,new THREE.TubeGeometry(P,500,R,64),w);
  add(g,new THREE.TubeGeometry(new THREE.LineCurve3(u(495,580),u(690,780)),60,R,48),w);
  for(const p of [u(330,780),u(495,580),u(690,780)])add(g,new THREE.SphereGeometry(R,48,48),w,p.x,p.y,p.z);
  const d=u(495,415,.12);add(g,new THREE.SphereGeometry(.4,64,64),r,d.x,d.y,d.z);
  g.rotation.set(-.12,-.34,0)},
 meeting(g){const p=(x,z,s,c)=>{const q=new THREE.Group(),m=mat(c);add(q,new THREE.SphereGeometry(.47,64,64),m,0,.78,0);
   const pts=[];for(let i=0;i<=40;i++){const a=i/40*Math.PI/2;pts.push(new THREE.Vector2(.82*Math.cos(a)**.62,-.9+1.05*Math.sin(a)**.8))}pts.reverse();for(let i=1;i<=14;i++){const a=i/14*Math.PI/2;pts.push(new THREE.Vector2(.66+.16*Math.cos(a),-.9-.16*Math.sin(a)))}pts.push(new THREE.Vector2(0,-1.06));pts.reverse();
   add(q,new THREE.LatheGeometry(pts,72),m,0,0,0);q.position.set(x,0,z);q.scale.setScalar(s);g.add(q)};
  p(.62,-.55,1,C.blue2);p(-.42,.45,1.12,C.blue);g.rotation.set(.08,-.12,0);g.position.y=.05},
 briefing(g){const m=mat(C.teal,{side:THREE.DoubleSide}),l=mat(C.teal2),y=mat(C.gold);const q=new THREE.Group();
  const pts=[[.38,-.55],[.42,-.5],[.5,-.1],[.7,.42],[1.02,.84],[1.08,.9],[1.06,.98],[.98,.97],[.62,.5],[.3,.1]].map(a=>new THREE.Vector2(...a));
  add(q,new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(90),80),m);
  add(q,new THREE.CylinderGeometry(.43,.43,.5,64),l,0,-.72,0);add(q,new THREE.SphereGeometry(.43,64,32,0,Math.PI*2,Math.PI/2,Math.PI/2),l,0,-.96,0).scale.y=.45;
  add(q,new THREE.SphereGeometry(.27,48,48),y,0,.42,0);
  const h=cap(q,l,.17,1.0,.62,-.62,0,Math.PI/2);
  q.rotation.z=-Math.PI/2+.32;const o=new THREE.Group();o.add(q);o.rotation.y=-.62;g.add(o);g.position.set(-.05,.02,0);g.rotation.x=.12},
 evaluasi(g){const m=mat(C.amber),w=mat('#FFFFFF'),l=mat(C.amber2),y=mat('#2B303A');
  add(g,slab(1.95,2.45,.34,.16,.1),m);add(g,slab(1.58,2.02,.2,.05,.05),w,0,-.1,.2);
  box(g,y,.95,.36,.34,.15,0,1.24,.2);
  [.5,-.12,-.74].forEach((yy,i)=>{check(g,m,-.46,yy,.33,i==2?.001:.72);if(i==2)add(g,new THREE.SphereGeometry(.13,40,40),l,-.46,yy,.3);cap(g,l,.085,.8,.28,yy,.31,Math.PI/2)});
  g.rotation.set(-.16,-.42,.05)}};
function env(r,neutral){const s=new THREE.Scene();s.background=new THREE.Color(neutral?'#a2a3a6':'#9aa3c4');const L=(w,h,x,y,z,i,c='#fff')=>{const o=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:new THREE.Color(c).multiplyScalar(i),side:2}));o.position.set(x,y,z);o.lookAt(0,0,0);s.add(o)};
 L(7,4,-3,7,4,6);L(3,7,-8,1,2,2.6);L(3,6,8,2,1,1.8,neutral?'#fff':'#c9d6ff');L(10,6,0,-7,2,.35,neutral?'#8d8a86':'#6d7bd0');return new THREE.PMREMGenerator(r).fromScene(s,.03).texture}
window.render=(name,{size,scale=1,bg=null,grey=false,ink=false,shadow=true,dy=0,dx=0})=>{
 const N=size*2,r=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});r.setSize(N,N);r.toneMapping=THREE.NeutralToneMapping;r.toneMappingExposure=name==='logo'?1.12:1.02;r.shadowMap.enabled=true;r.shadowMap.type=THREE.VSMShadowMap;r.setClearColor(0,0);
 const s=new THREE.Scene();s.environment=env(r,name==='logo');s.environmentIntensity=.62;
 const cam=new THREE.PerspectiveCamera(22,1,.1,50);cam.position.set(0,0,10.6/scale);cam.position.x=dx;cam.position.y=dy;
 const g=new THREE.Group(),h=new THREE.Group();builds[name](g,grey,ink);h.add(g);s.add(h);
 const k=new THREE.DirectionalLight('#fff',2.3);k.position.set(-3,5.5,6);k.castShadow=true;k.shadow.mapSize.set(2048,2048);Object.assign(k.shadow.camera,{left:-3,right:3,top:3,bottom:-3});k.shadow.radius=7;k.shadow.blurSamples=25;k.shadow.bias=-.0006;k.shadow.normalBias=.03;s.add(k);
 const rim=new THREE.DirectionalLight(name==='logo'?'#ffffff':'#7f9bff',name==='logo'?.7:1.2);rim.position.set(5,-1,-2);s.add(rim);
 if(shadow){const f=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.ShadowMaterial({color:bg?'#02061f':'#1a2350',opacity:bg?.5:.0}));f.position.z=-1.1;f.receiveShadow=true;}
 r.render(s,cam);
 const c=document.createElement('canvas');c.width=c.height=size;const x=c.getContext('2d');x.imageSmoothingQuality='high';
 if(bg){const G=x.createRadialGradient(size*.34,size*.22,0,size*.5,size*.5,size*.85);bg.forEach((q,i)=>G.addColorStop(i/(bg.length-1),q));x.fillStyle=G;x.fillRect(0,0,size,size)}
 if(bg){x.shadowColor=ink?'rgba(20,24,32,.38)':'rgba(0,0,0,.6)';x.shadowBlur=size*.07;x.shadowOffsetX=size*.02;x.shadowOffsetY=size*.045}x.drawImage(r.domElement,0,0,size,size);r.dispose();r.forceContextLoss();return c.toDataURL('image/png')};
window.ready=true;

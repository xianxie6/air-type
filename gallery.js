import {play} from './play.js'
import {makeXian} from './xian.js'
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {MeshSurfaceSampler} from 'three/addons/math/MeshSurfaceSampler.js'
import raw from './models.js'
import {vert,balloon,architecture,ground,strands,strandVert} from './shaders.js'

const $=s=>document.querySelector(s), canvas=$('canvas'), V=T.Vector3
const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
const scene=new T.Scene(),camera=new T.PerspectiveCamera(56,1,.035,99)
const clamp=T.MathUtils.clamp,pi=Math.PI,sin=Math.sin,cos=Math.cos
let seed=5869
function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const mobile=matchMedia('(pointer:coarse)').matches
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
const bytes=Uint8Array.from(atob(raw),x=>x.charCodeAt(0))
let p=0
function decode(){
 const [n,m]=new Uint32Array(bytes.buffer,p,2);p+=8
 const data=new Int16Array(bytes.buffer,p,n*7);p+=14*n
 const f=new T.InterleavedBuffer(Float32Array.from(data,x=>x/27000),7)
 const g=new T.BufferGeometry()
 for(const [name,len,i] of [['position',3,0],['normal',3,3],['ao',1,6]])g.setAttribute(name,new T.InterleavedBufferAttribute(f,len,i))
 g.setIndex(new T.BufferAttribute(new Uint16Array(bytes.buffer,p,m),1));p+=2*m
 g.computeBoundingSphere()
 return g
}
const alphabet='FIGMA',models={}
for(const c of alphabet)models[c]=[decode(),decode()]
function texCanvas(w,h,paint,repeat=false){
 const el=document.createElement('canvas');el.width=w;el.height=h
 paint(el.getContext('2d'),w,h)
 const t=new T.CanvasTexture(el)
 if(repeat)t.wrapS=t.wrapT=T.RepeatWrapping
 return t
}
const noise=texCanvas(512,512,(ctx,w,h)=>{
 const img=ctx.createImageData(w,h)
 for(let i=0;i<img.data.length;i+=4){img.data[i]=rand()*255;img.data[i+1]=rand()*255;img.data[i+2]=rand()*255;img.data[i+3]=255}
 ctx.putImageData(img,0,0)
},true)
// Sunlight passing through the glazed wall. Keep the shadow frustum fixed in the room.
const shadowSize=mobile?1024:2048
const shadowRT=new T.WebGLRenderTarget(shadowSize,shadowSize,{depthTexture:new T.DepthTexture(shadowSize,shadowSize)})
const sunCam=new T.OrthographicCamera(-23,23,15,-15,.1,60)
sunCam.position.set(-22,16,3);sunCam.lookAt(0,0,-6);sunCam.updateMatrixWorld()
const shadowMatrix=new T.Matrix4().multiplyMatrices(sunCam.projectionMatrix,sunCam.matrixWorldInverse)
const u=v=>({value:v}),common={noiseMap:u(noise),shadowTex:u(shadowRT.depthTexture),sunMatrix:u(shadowMatrix),baking:u(1)}
function shader(fragmentShader,extras={},vertexShader=vert){
 return new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:{...common,...extras}})
}
const wallMat=shader(architecture)
const blocks=[]
function block(x,y,z,w,h,d,id=0){
 const g=new T.BoxGeometry(w,h,d).translate(x,y,z)
 g.setAttribute('ao',new T.BufferAttribute(new Float32Array(g.attributes.position.count).fill(id),1))
 blocks.push(g)
}
block(7.65,4,-6,.3,8,40)
block(0,4,-26.15,15,8,.3)
block(0,4,14.15,15,8,.3)
block(-7.62,4,-6,.18,8,40,1)
block(0,8.22,-6,15,.2,40,2)
for(let side of [-1,1]){
 block(side*5.51,8,-6,4,.2,40)
 block(side*3.52,7.81,-6,.24,.49,40)
 block(side*7.42,.15,-6,.18,.3,40)
 block(side*7.41,.324,-6,.21,.048,40,3)
 block(side*7.36,7.74,-6,.3,.55,40)
}
for(let k=0;k<=10;k++){
 const z=-26+k*4
 block(0,7.69,z,15,.49,.23)
 for(let s of [-1,1]){block(s*7.32,3.75,z,.36,7.5,.34);block(s*7.15,7.4,z,.68,.22,.46)}
 for(let i=1;i<4;i++)if(k<10){
   block(-7.46,3.86,z+i,.085,7.2,.054,3)
   block(0,8,z+i,7,.15,.061,3)
 }
}
for(let i=1;i<=5;i++)block(-7.46,.33+i*1.2,-6,.108,.06,40,3)
for(let i=-2;i<=2;i++)block(i*1.2,8.01,-6,.064,.12,40,3)
const room=new T.Mesh(mergeGeometries(blocks),wallMat);scene.add(room)
// Exact support along world Y for both detail levels, including every rotated stroke.
function verticalRange(mesh,c){
 mesh.updateMatrix()
 const e=mesh.matrix.elements,a=e[1],b=e[5],d=e[9]
 let min=Infinity,max=-Infinity
 for(const geo of models[c]){
  const {array, data}=geo.attributes.position
  for(let i=0;i<array.length;i+=data.stride){
   const y=array[i]*a+array[i+1]*b+array[i+2]*d
   if(y<min)min=y
   if(y>max)max=y
  }
 }
 return {min,max}
}
function confine(m){
 const d=m.userData
 if(d.grounded&&d.age>5)return
 const r=m.scale.x*1.5
 if(m.position.y>r&&m.position.y<7.4-r)return
 const b=verticalRange(m,d.c)
 m.position.y=clamp(m.position.y,(d.grounded?.002:.045)-b.min,7.425-b.max)
}
const letters=[]
function add(c,x,y,z,h,rz=0,ry=0,rx=0){
 const mesh=new T.Mesh(models[c][1],shader(balloon,{kind:u(alphabet.indexOf(c)),sky:u(null)}))
 mesh.scale.setScalar(h/2)
 mesh.rotation.set(rx,ry,rz,'YXZ')
 const grounded=y===0
 const bounds=verticalRange(mesh,c)
 const pad=c==='M'?.04:.002
 y=grounded?pad-bounds.min:clamp(y,.14-bounds.min,7.36-bounds.max)
 mesh.position.set(x,y,z)
 mesh.userData={c,x,y,z,rx,ry,rz,h,grounded,phase:rand()*6.28,kick:0,age:0,slide:0,side:0}
 scene.add(mesh);letters.push(mesh)
}
// A clear path winds between the three human-scale groups at the entrance.
add('G',.03,3.15,1.48,3.02,.08,-.14,.04)
add('F',-3.29,3.77,1.85,3.64,-.28,.26,-.12)
add('M',-2.02,0,3.53,2.41,-.008,.32,-.012)
add('A',2.4,0,2.99,3.09,-.012,-.285,.01)
add('I',2.41,4.56,1.05,3.18,-.27,-.36,.17)
add('A',-.8,5.69,4.17,2.98,.94,.42,.12)
add('M',3.9,5.85,2.88,2.9,-.52,-.4)
add('I',-3.66,1.05,4.45,2.38,.64,.3)
add('G',-3.14,1.16,5.55,1.96,.64,.3)
add('F',4.05,2.78,3.69,2.51,.1,-.7)
add('I',3.24,1.08,5.61,2.19,-.86,-.6)
add('G',-5.83,3.44,-.32,2.93,.24,.35)
add('A',-4.88,0,-.53,2.74,-.12,.18)
add('I',-2.28,0,-.25,2.15,-.41,.36)
add('M',4.89,0,-.56,3.12,.08,-.4)
add('F',4.95,4.02,-1.44,2.65,.31,-.44)
add('A',-2.1,0,-3.6,2.54,.08,.18)
add('F',1.98,0,-3.57,2.08,-.26,-.25)
add('I',-.99,4.81,-3.39,2.32,.4)
add('M',-3.36,5.55,-3.46,2.55,-.41,.26)
add('A',2.84,3.85,-4.25,1.96,.25,-.41)
add('G',5.21,6.21,-4.92,2.68,-.38,.1)
for(let j=0;j<9;j++){
 const z=-6.5-2.25*j
 for(const side of [-1,1]){
   const k=j*2+(side>0?1:0)
   const c=alphabet[(k*3+2)%5]
   add(c,side*(1.57+rand()*1.16),0,z+rand()*.66,1.6+rand()*1.24,(rand()-.5)*.47,-side*rand()*.76)
   add(alphabet[(k+3)%5],side*(4.93+rand()*.8),j%2===0?0:2.37+rand(),z,2.29+rand()*.91,rand()-.5,-side*rand())
   add(alphabet[(k*2+1)%5],side*(1.5+rand()*3),4.46+rand()*1.82,z+rand()*.9,1.8+rand()*1.11,1.83*rand()-.92,rand()-.5)
 }
 if(j%3===1)add('G',-.27,2.14,z-.63,1.96,.2-j*.062,.13)
}
for(let j=0;j<3;j++)for(let i=-2;i<=2;i++){
 if(!i&&j!==1)continue
 add(alphabet[(i+2+3*j)%5],i*2.86,j===1?4.52+rand():0,12.8-j*1.84,2.35+rand()*.44,rand()-.5,pi+rand()-.5)
}
for(let i of [-1,1]){
 add('A',i*5.6,0,6.18,3.4,.12,-i*1.48)
 add('M',i*5.5,4.9,6.42,2.8,-.5,-i*1.53)
}
// Local ambient occlusion at the floor, built from the actual rotated mesh.
const heroZ=4.36
const contact=texCanvas(768,2048,(ctx,w,h)=>{
 ctx.fillStyle='white';ctx.fillRect(0,0,w,h)
 function shadow(x,z,rx,rz,a){
   ctx.save();ctx.translate((x+7.5)*w/15,(z+26)*h/40);ctx.scale(rx*w/15,rz*h/40)
   const g=ctx.createRadialGradient(0,0,0,0,0,1);g.addColorStop(0,'rgba(29,18,15,'+a+')');g.addColorStop(.48,'rgba(29,18,15,'+a*.5+')');g.addColorStop(1,'rgba(29,18,15,0)')
   ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore()
 }
 for(const mesh of letters){
  const {x,y,z,h,grounded}=mesh.userData
  shadow(x,z,h*.87,h*.52,grounded?.22:.08)
  if(!grounded)continue
  mesh.updateMatrixWorld()
  const low=new Map(),pos=mesh.geometry.attributes.position
  for(let j=0;j<pos.count;j++){
   const a=new V().fromBufferAttribute(pos,j).applyMatrix4(mesh.matrixWorld)
   if(a.y>.57)continue
   const key=Math.round(a.x*7)+':'+Math.round(a.z*7)
   if(!low.has(key)||low.get(key).y>a.y)low.set(key,a)
  }
  for(const a of low.values()){
    shadow(a.x,a.z,.39+a.y,.39+a.y,.073*Math.exp(-6*a.y))
    if(a.y<.14)shadow(a.x,a.z,.19,.19,.36*Math.exp(-20*a.y))
  }
 }
})
const mirrorRT=new T.WebGLRenderTarget(640,400,{minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true})
const mirrorCam=new T.PerspectiveCamera()
const floor=new T.Mesh(new T.PlaneGeometry(15,40),shader(ground,{contact:u(contact),footL:u(new V(0,-3,0)),footR:u(new V(0,-3,0)),mirror:u(mirrorRT.texture)}))
floor.rotation.x=-pi/2;floor.position.z=-6;scene.add(floor)
const depthMat=new T.MeshDepthMaterial()
function depthPass(){
 const visible=floor.visible;room.visible=floor.visible=false;scene.overrideMaterial=depthMat
 renderer.setRenderTarget(shadowRT);renderer.render(scene,sunCam);renderer.setRenderTarget(null)
 room.visible=true;floor.visible=visible;scene.overrideMaterial=null
}
depthPass()
const probes=[]
function bake(x,y,z,size){
 const target=new T.WebGLCubeRenderTarget(size,{type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
 const cam=new T.CubeCamera(.06,78,target);cam.position.set(x,y,z)
 for(const m of letters)m.visible=m.position.distanceTo(cam.position)>m.userData.h*.64
 cam.update(renderer,scene);for(const m of letters)m.visible=true
 probes.push({pos:cam.position,tex:target.texture})
}
const size=mobile?256:512
bake(0,3.15,1.48,size);bake(-3.29,3.77,1.85,size)
bake(2.5,2.1,3,256);bake(0,2.2,-9,256);bake(0,2.1,-20,256);bake(0,2.1,9,256)
for(const m of letters){
 const nearest=probes.reduce((a,b)=>a.pos.distanceToSquared(m.position)<b.pos.distanceToSquared(m.position)?a:b)
 m.material.uniforms.sky.value=nearest.tex
}
common.baking.value=0
// Tapered, individually combed fibres over a solid M. All instances share the same buffer.
function coat(){
 const count=mobile?68000:151000
 const pos=new Float32Array(count*15),norm=new Float32Array(count*15),tone=new Float32Array(count*5),ix=new Uint32Array(count*9)
 const sampler=new MeshSurfaceSampler(new T.Mesh(models.M[0])).setRandomGenerator(rand).build()
 const a=new V(),n=new V(),b=new V(),v=new V(),tip=new V(),mid=new V(),flow=new V(),tmp=new V()
 for(let i=0;i<count;i++){
  sampler.sample(a,n)
  const {x,y,z}=a
  const long=rand()<.57
  const wave=sin(19*x+8*y+sin(19*z)+1.24*sin(9*y))
  const tuft=sin(31*x+28*z+2.3*wave+sin(35*y))
  const l=(long?.083+.056*rand():.033+.049*rand())*(1+.13*tuft+.13*wave)
  v.set(rand()-.5,rand()-.5,rand()-.5)
  b.crossVectors(n,v).normalize().multiplyScalar((long?.0023:.0034)+rand()*.0047)
  flow.set(.41*wave+.22*tuft,-.62-.13*wave,.24*sin(x*14+z*16+y*13)+.18*tuft)
  flow.addScaledVector(n,-.58*n.dot(flow))
  mid.copy(a).addScaledVector(n,.57*l).addScaledVector(flow,.29*l).addScaledVector(v,.012)
  tip.copy(a).addScaledVector(n,l*(long?.8:.87)).addScaledVector(flow,l*1.12).addScaledVector(v,.029)
  tip.y-=.12*l
  a.addScaledVector(n,-.004)
  a.add(b).toArray(pos,i*15);a.addScaledVector(b,-2).toArray(pos,i*15+3)
  mid.addScaledVector(b,.63).toArray(pos,i*15+6);mid.addScaledVector(b,-1.26).toArray(pos,i*15+9)
  tip.toArray(pos,i*15+12)
  const j=i*5
  ix.set([j,j+1,j+2,j+2,j+1,j+3,j+2,j+3,j+4],i*9)
  tmp.copy(n).addScaledVector(flow,.18).addScaledVector(v,.22).normalize()
  for(let k=0;k<5;k++)tmp.toArray(norm,(j+k)*3)
  const shade=.92+rand()*.2+.045*tuft+.042*wave
  tone[j]=tone[j+1]=.49*shade;tone[j+2]=tone[j+3]=shade*(long?.91:.79);tone[j+4]=shade*(long?1.27:1.07)
 }
 const geo=new T.BufferGeometry()
 geo.setIndex(new T.BufferAttribute(ix,1))
 for(const [key,data,k] of [['position',pos,3],['normal',norm,3],['tone',tone,1]])geo.setAttribute(key,new T.BufferAttribute(data,k))
 const mat=shader(strands,{},strandVert);mat.side=T.DoubleSide
 const coats=[1,.24,.052].map(f=>{
  const g=new T.BufferGeometry()
  g.setIndex(geo.index)
  for(const [name,a] of Object.entries(geo.attributes))g.setAttribute(name,a)
  g.setDrawRange(0,9*Math.floor(count*f))
  return g
 })
 for(const m of letters)if(m.userData.c==='M'){
  const fur=new T.Mesh(coats[0],mat)
  fur.userData.coats=coats
  m.add(fur)
 }
}

coat()
const xian=makeXian(probes[2].tex)
xian.position.set(0,0,heroZ)
scene.add(xian)
const actor=play(scene,camera,xian,letters,heroZ,floor,reduced,models)
let moveUntil=0
let orbit=false, radius=2.36, orbitY=1.005
const focusButton=$('#focus')
function focusMode(on){
 orbit=on;focusButton.setAttribute('aria-pressed',String(on))
 document.body.classList.toggle('portrait',on)
 keys.clear()
 if(on){
  radius=2.36;orbitY=1.005;tyaw=yaw=0;pitch=tpitch=-.09
  $('#hint').innerHTML='<span>拖动环绕</span><span>滚轮或双指缩放</span>'
 }else $('#hint').innerHTML=hints
 guide()
}
const hints=$('#hint').innerHTML
let yaw=0,pitch=.102,tx=0,tz=8,tyaw=0,tpitch=.102,t=0,then=0,frame=0
const keys=new Set(),points=new Map(),ray=new T.Raycaster()
function entrance(){return 8.55+Math.min(3.55,Math.max(0,(1.43-camera.aspect)*3.45))}
function reset(){
 actor.reset();moveUntil=0
 focusMode(false)
 tyaw=yaw=0;tpitch=pitch=.064;tx=0;tz=entrance();camera.position.set(0,1.42,tz)
 keys.clear();for(const m of letters){m.userData.kick=0;m.userData.slide=m.userData.side=0}
}
function resize(){
 const w=innerWidth,h=innerHeight,atStart=tx===0&&Math.abs(tz-entrance())<.02
 camera.aspect=w/h;camera.fov=56+Math.max(0,1.1-camera.aspect)*19;camera.updateProjectionMatrix()
 renderer.setPixelRatio(Math.min(devicePixelRatio,Math.sqrt((mobile?1550000:3200000)/(w*h)),2))
 renderer.setSize(w,h)
 mirrorRT.setSize(Math.round(730*w/Math.max(w,h)),Math.round(730*h/Math.max(w,h)))
 if(atStart&&!orbit)reset()
}
resize();reset()
addEventListener('resize',resize)
function step(f,s){
 if(!orbit)moveUntil=performance.now()+260
 if(orbit){
  radius=clamp(radius-f*.45,.85,2.88)
  orbitY=1.005+.68*(1-T.MathUtils.smoothstep(radius,.65,2.22))
  tyaw+=s*.44
  return
 }
 tx=clamp(tx-sin(tyaw)*f+cos(tyaw)*s,-6.5,6.5)
 tz=clamp(tz-cos(tyaw)*f-sin(tyaw)*s,-25,13.3)
}
focusButton.onclick=()=>{if(orbit)reset();else focusMode(true)}
let idle
function guide(show=true){
 document.body.classList.toggle('quiet',!show)
 clearTimeout(idle);if(show)idle=setTimeout(()=>guide(false),7000)
}
$('#home').onclick=()=>{reset();guide()}
$('#help').onclick=()=>guide(document.body.classList.contains('quiet'))
function fullscreen(){
 if(document.fullscreenElement)document.exitFullscreen()
 else document.documentElement.requestFullscreen?.().catch(()=>{})
}
if(!document.fullscreenEnabled)$('#full').hidden=true,$('#full').style.display='none'
$('#full').onclick=fullscreen
document.addEventListener('fullscreenchange',()=>{$('#full').title=$('#full').ariaLabel=document.fullscreenElement?'退出全屏':'全屏'})
addEventListener('keydown',e=>{
 const k=e.key.toLowerCase()
 if(e.ctrlKey||e.altKey||e.metaKey)return
 if(k.startsWith('arrow'))e.preventDefault()
 if(e.repeat)return
 if(k==='c')focusButton.click()
 if(k==='escape'&&orbit)reset()
 if(k==='r')$('#home').click()
 if(k==='f')fullscreen()
 if(k==='h')document.body.classList.toggle('clean')
 if(k==='escape')document.body.classList.remove('clean')
 keys.add(k)
})
addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()))
addEventListener('blur',()=>{keys.clear();points.clear()})
canvas.onwheel=e=>{e.preventDefault();guide(false);step(-clamp(e.deltaY*(e.deltaMode?18:1)*.009,-1.3,1.3),clamp(e.deltaX*.007,-1,1))}
function bump(x,y){
 ray.setFromCamera(new T.Vector2(2*x/innerWidth-1,1-2*y/innerHeight),camera)
 let hit=ray.intersectObjects(letters,false)[0]
 // Only evaluate the dense fleece for plausible, closer intersections.
 for(const m of letters){
  const coat=m.children[0]
  if(!coat?.visible||m.position.distanceTo(camera.position)-m.userData.h>(hit?.distance??Infinity))continue
  if(ray.ray.distanceToPoint(m.position)>m.userData.h*.78)continue
  const tuft=ray.intersectObject(coat,false)[0]
  if(tuft&&(!hit||tuft.distance<hit.distance))hit={...tuft,object:m}
 }
 const who=ray.intersectObject(xian,true)[0]
 if(who&&(!hit||who.distance<hit.distance)){focusButton.click();return}
 if(!hit){if(!orbit)actor.follow(x,y,true);return}
 if(orbit){focusMode(false);tyaw=yaw=0;tpitch=pitch=.064;tx=0;tz=entrance();camera.position.set(0,1.42,tz)}
 actor.attack(hit);guide(false)
}
function gap(){let [a,b]=points.values();return Math.hypot(a.x-b.x,a.y-b.y)}
canvas.onpointerdown=e=>{
 canvas.setPointerCapture(e.pointerId)
 points.set(e.pointerId,{x:e.clientX,y:e.clientY,len:0})
 if(points.size>1)for(const a of points.values())a.len=99
}
canvas.onpointermove=e=>{
 const a=points.get(e.pointerId)
 if(!a){
  if(!orbit&&!points.size&&e.pointerType!=='touch'&&!e.buttons){
   const chest=xian.position.clone().add(new V(0,1.17,0)).project(camera)
   const nx=e.clientX/innerWidth*2-1,ny=1-2*e.clientY/innerHeight
   const distance=Math.max(1,xian.position.distanceTo(camera.position))
   if(Math.abs(nx-chest.x)>.41/(distance*camera.aspect)||Math.abs(ny-chest.y)>1.54/distance)
    actor.follow(e.clientX,e.clientY)
  }
  return
 }
 const old=points.size>1?gap():0,dx=e.clientX-a.x,dy=e.clientY-a.y
 a.x=e.clientX;a.y=e.clientY;a.len+=Math.hypot(dx,dy)
 if(old){guide(false);step((gap()-old)*.025,dx*.003);return}
 if(a.len>4){
  guide(false)
  tyaw+=dx*(orbit?-5.3:2.05)/innerHeight
  tpitch=clamp(tpitch+dy*(orbit?-1.24:1.68)/innerHeight,orbit?-.66:-1.32,orbit?Math.min(.31,.82/radius):1.32)
 }
}
canvas.onpointerup=e=>{
 if(points.get(e.pointerId)?.len<6)bump(e.clientX,e.clientY)
 points.delete(e.pointerId)
}
canvas.onlostpointercapture=canvas.onpointercancel=e=>points.delete(e.pointerId)
function render(ms){
 const dt=Math.min((ms-then)/1000,.068);then=ms;t+=dt;frame++
 const key=(a,b)=>Number(keys.has(a)||keys.has(b))
 const f=key('w','arrowup')-key('s','arrowdown'),s=key('d','arrowright')-key('a','arrowleft')
 if(f||s){guide(false);step(f*dt*3.35,s*dt*3.35)}
 const ease=1-Math.exp(-12*dt)
 yaw+=(tyaw-yaw)*ease;pitch+=(tpitch-pitch)*ease
 if(orbit){
  pitch=Math.min(pitch,.84/radius)
  camera.position.set(xian.position.x+sin(yaw)*cos(pitch)*radius,orbitY-sin(pitch)*radius,xian.position.z+cos(yaw)*cos(pitch)*radius)
 }else{
  camera.position.x+=(tx-camera.position.x)*ease
  camera.position.z+=(tz-camera.position.z)*ease

 }
 camera.rotation.set(pitch,yaw,0,'YXZ')
 const cam=camera.position
 for(const m of letters){
  const d=m.userData,dist=m.position.distanceTo(cam),fine=dist<d.h*(mobile?3.1:3.6)
  m.geometry=models[d.c][fine?0:1]
  if(m.children.length){
    const fur=m.children[0],q=dist/d.h
    fur.geometry=fur.userData.coats[q<4.4?0:q<6.3?1:2]
  }
  const floating=!reduced&&!d.grounded
  const w=t*.64+d.phase
  const lift=floating ? .072*sin(w):0
  d.age+=dt;if(d.age>5)d.kick=0
  const spring=d.kick*Math.exp(-d.age*2.1)*sin(d.age*7.9)
  const dx=d.x-cam.x,dz=d.z-cam.z
  const range=Math.hypot(dx,dz)
  const proximity=clamp((d.h*.64+.78-range)/.76,0,1)*clamp((d.h*.58+.54-Math.abs(d.y-cam.y))/.5,0,1)
  if(proximity<.001||!d.side)d.side=dx<0?-1:1
  d.slide+=(proximity*d.side*d.h*.67-d.slide)*(1-Math.exp(-dt*10))
  const push=Math.abs(spring)*.94
  m.position.set(d.x+d.slide+(floating ? .043*cos(w):0)+spring*.26+push*(d.impactX||0),d.y+lift+Math.abs(spring)*.63,d.z+push*(d.impactZ??-.5))
  m.rotation.set(d.rx+spring*.24,d.ry+spring*.58+(floating ? .053*sin(w):0),d.rz+spring*.27+(floating ? .034*cos(w):0),'YXZ')
  confine(m)
  m.updateMatrixWorld()
 }
 actor.tick(t,dt,orbit,ms<moveUntil,yaw)
 mirrorCam.position.set(cam.x,-cam.y,cam.z);mirrorCam.rotation.set(-pitch,yaw,0,'YXZ')
 mirrorCam.projectionMatrix.copy(camera.projectionMatrix)
 floor.visible=false
 for(const m of letters){
   m.userData.prevGeo=m.geometry;m.geometry=models[m.userData.c][1]
   if(m.children.length)m.children[0].visible=false
 }
 if(frame%3===1)depthPass()
 renderer.setRenderTarget(mirrorRT);renderer.render(scene,mirrorCam);renderer.setRenderTarget(null)
 for(const m of letters){
  m.geometry=m.userData.prevGeo
  if(m.children.length)m.children[0].visible=m.position.distanceTo(cam)<m.userData.h*9.25
 }
 floor.visible=true
 renderer.render(scene,camera)
 if(frame===1){$('#load').style.display='none';guide()}
 requestAnimationFrame(render)
}
requestAnimationFrame(render)

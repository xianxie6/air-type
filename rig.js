import * as T from 'three'
const V=T.Vector3,Q=T.Quaternion, {smoothstep:smooth,clamp}=T.MathUtils
const sin=Math.sin,cos=Math.cos,pi=Math.PI
export const scale=1.99/824
export function skeleton(){
 const bones=[],idx=[],weight=[],byName={}
 function joint(name,parent,x,y,z){
  const j=new T.Bone(),p=new V(x,846-y,z)
  j.name=name;j.rest=p;j.idInRig=bones.length
  j.position.copy(p)
  if(parent){parent.add(j);j.position.sub(parent.rest)}
  j.base=j.position.clone();bones.push(j);byName[name]=j
  return j
 }
 const pelvis=joint('pelvis',null,0,394,4),spine=joint('spine',pelvis,0,344,5)
 const head=joint('head',spine,0,159,6),tail=joint('tail',head,0,49,-27)
 const limbs={}
 for(const s of [-1,1]){
  const arm=joint('arm'+s,spine,s*63,219,-8)
  const elbow=joint('elbow'+s,arm,s*87,320,-12)
  const palm=joint('palm'+s,elbow,s*121,420,10)
  const pad=joint('pad'+s,palm,s*125,451,15)
  const thigh=joint('thigh'+s,pelvis,s*40,398,7)
  const knee=joint('knee'+s,thigh,s*40,565,16)
  const boot=joint('boot'+s,knee,s*58,754,4)
  limbs[s]={arm,elbow,palm,pad,thigh,knee,boot}
 }
 function bind(zone,s,y){
  const {arm,elbow,palm,thigh,knee,boot}=limbs[s]
  let a,b,k
  if(zone==='head'){a=b=head;k=0}
  else if(zone==='tail'){a=head;b=tail;k=smooth(y,45,147)}
  else if(zone==='neck'){a=head;b=spine;k=smooth(y,144,172)}
  else if(zone==='arm'){
   if(y<273){a=spine;b=arm;k=.84+.16*smooth(y,200,230)}
   else if(y<362){a=arm;b=elbow;k=smooth(y,299,340)}
   else {a=elbow;b=palm;k=smooth(y,410,430)}
  }else if(zone==='leg'){
   if(y<490){a=pelvis;b=thigh;k=smooth(y,380,445)}
   else if(y<651){a=thigh;b=knee;k=smooth(y,535,592)}
   else {a=knee;b=boot;k=smooth(y,725,771)}
  }else{a=pelvis;b=spine;k=1-smooth(y,301,362)}
  idx.push(a.idInRig,b.idInRig,0,0);weight.push(1-k,k,0,0)
 }
 function attach(g,material){
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute(idx,4))
  g.setAttribute('skinWeight',new T.Float32BufferAttribute(weight,4))
  const mesh=new T.SkinnedMesh(g,material)
  mesh.add(pelvis);mesh.bind(new T.Skeleton(bones))
  mesh.scale.setScalar(scale)
  mesh.frustumCulled=false
  mesh.boundingSphere=new T.Sphere(new V(0,410,0),615)
  return mesh
 }
 // Solve a two-link chain in its parent's frame with a bend preference.
 function solve(a,b,end,goal,pole,amount){
  const dir=goal.clone().sub(a.position)
  const l1=b.base.length(),l2=end.length(),d=clamp(dir.length(),Math.abs(l1-l2)+.001,l1+l2-.01)
  dir.normalize()
  pole.addScaledVector(dir,-pole.dot(dir)).normalize()
  const along=(l1*l1-l2*l2+d*d)/(2*d)
  const mid=dir.clone().multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,l1*l1-along*along)))
  const q1=new Q().setFromUnitVectors(b.base.clone().normalize(),mid.clone().normalize())
  const v=dir.multiplyScalar(d).sub(mid).normalize().applyQuaternion(q1.clone().invert())
  const q2=new Q().setFromUnitVectors(end.clone().normalize(),v)
  a.quaternion.slerp(q1,amount);b.quaternion.slerp(q2,amount)
 }
 function pose({t,phase,speed,aim,look,wind,reach,side,goal,air,crouch,effort}){
  const gait=sin(phase),stride=speed*gait,breath=sin(t*2.43)
  pelvis.position.copy(pelvis.base)
  pelvis.position.y-=speed*(24+14*cos(2*phase))+crouch*48
  pelvis.position.x+=6*stride
  pelvis.rotation.set(0,-stride*.105,.036*stride)
  spine.rotation.set(speed*.16+.012*breath+crouch*.19-.065*air,.24*stride+side*(.31*wind-.24*reach),-.033*stride+.055*side*reach)
  head.rotation.set(-.12*speed-.009*breath-look,-.11*stride+aim,-.018*sin(t*1.65))
  tail.rotation.set(-.28*speed-.12*air+.06*sin(phase*2)*speed+.04*sin(t*2.25),.12*stride,.095*stride+.043*sin(t*1.55))
  for(const s of [-1,1]){
   const {arm,elbow,palm,pad,thigh,knee,boot}=limbs[s]
   const swing=s*gait, lift=Math.max(0,cos(phase)*s)
   const h=lift*lift*speed*85+crouch*8+air*(s===side?110:56)
   const foot=new V(58*s,92+h,4+swing*speed*132+air*(s===side?-108:70))
   foot.sub(pelvis.position).applyQuaternion(pelvis.quaternion.clone().invert())
   thigh.quaternion.identity();knee.quaternion.identity()
   solve(thigh,knee,boot.base,foot,new V(.15*s,0,1),Math.min(1,speed*5+crouch*6+air*4))
   boot.quaternion.copy(pelvis.quaternion).multiply(thigh.quaternion).multiply(knee.quaternion).invert()
   boot.rotateX(-.41*speed*lift-.32*air)
   arm.rotation.set(stride*s*.72-.085-speed*.19+.41*wind*(s===side?1:-1),0,s*(.025+.06*speed+.05*air+.2*wind))
   elbow.rotation.set(-.1-.79*speed-(s===side?1.35*wind:.36*air),0,0)
   palm.rotation.set(.075*speed,0,0)
   if(reach>0&&s===side&&goal){
    const g=goal.clone().multiplyScalar(1/scale).sub(pelvis.position).applyQuaternion(pelvis.quaternion.clone().invert()).sub(spine.position).applyQuaternion(spine.quaternion.clone().invert())
    const fore=pad.rest.clone().sub(elbow.rest)
    solve(arm,elbow,fore,g,new V(.7*s,-1,-.48),reach)
   }
  }
 }
 return {bind,attach,pose,limbs,head}
}

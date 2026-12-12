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
  const fingers=joint('fingers'+s,palm,s*127,457,15)
  const thigh=joint('thigh'+s,pelvis,s*40,398,7)
  const knee=joint('knee'+s,thigh,s*40,565,16)
  const boot=joint('boot'+s,knee,s*58,754,4)
  limbs[s]={arm,elbow,palm,pad,fingers,thigh,knee,boot}
 }
 function bind(zone,s,y){
  const {arm,elbow,palm,fingers,thigh,knee,boot}=limbs[s]
  let a,b,k
  if(zone==='head'){a=b=head;k=0}
  else if(zone==='tail'){a=head;b=tail;k=smooth(y,45,147)}
  else if(zone==='neck'){a=head;b=spine;k=smooth(y,144,172)}
  else if(zone==='arm'){
   if(y<273){a=spine;b=arm;k=.84+.16*smooth(y,200,230)}
   else if(y<362){a=arm;b=elbow;k=smooth(y,299,340)}
   else if(y<442){a=elbow;b=palm;k=smooth(y,410,430)}
   else {a=palm;b=fingers;k=smooth(y,451,466)}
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
 // The feet have a stance phase in world space. A contact is released at
 // toe-off or if the support leg must pivot to follow a change of direction.
 const plants={1:{},'-1':{}}
 const yAxis=new V(0,1,0)
 const followHair={x:0,z:0,vx:0,vz:0}
 const fract=n=>n-Math.floor(n)
 const ease=(a,b,k)=>a+(b-a)*k
 function reset(){
  for(const foot of Object.values(plants)){foot.anchor=null}
  for(const key in followHair)followHair[key]=0
 }
 function pose({brace,t,dt,phase,speed,pace,velocity,origin,yaw,aim,look,wind,reach,side,goal,air,crouch,
                twist,lean,brake,rest,followThrough,effort,turnStep,vertical,ready,retreat,back,pocketSide,adjust,style}){
  const breath=sin(t*1.96+.29*sin(t*.64)),slow=sin(t*.86)
  const fast=smooth(speed,1.3,3.45),move=smooth(speed,.04,1.42)
  const restSide=rest*pocketSide
  const swing=cos(phase*2*pi-.38)*move
  const landing=cos(phase*4*pi-1.12)*move
  const weight=restSide*(.78+.17*slow)-.35*side*wind+.51*side*reach
  const sway=sin(phase*2*pi+.42)*move
  const turn=clamp(twist*.24,-1,1)
  const tilt=.064*weight+.043*sway
  const hips=.112*swing-.092*restSide+side*(.125*wind-.156*reach)
  const bend=move*(.072+.108*fast)+.061*lean-.077*brake+.25*crouch+.023*ready
  const roll=-.038*sway+.074*turn-.079*weight+.04*air*side
  pelvis.position.copy(pelvis.base)
  pelvis.position.x+=23*weight+7*sway+5.5*turn
  pelvis.position.z+=8*reach-10*wind-13*crouch
  pelvis.position.y-=7.5+move*(13+10*fast+(8+7*fast)*landing)+crouch*58+brake*8+ready*5
  pelvis.rotation.set(.04*move,hips,tilt,'YXZ')
  const chestYaw=-.225*swing+.235*restSide+side*(.42*wind-.42*reach-.25*followThrough)+.11*turn
  spine.rotation.set(bend+.013*breath-.079*air+.082*followThrough,chestYaw,roll,'YXZ')
  head.rotation.set(-bend*.81-look-.009*breath+.046*followThrough,
    clamp(aim-.82*(hips+chestYaw),-.96,.96),
    -tilt-roll*.64+.058*restSide+.023*sin(1.16*t)-.053*turn,'YXZ')
  // Integrate the ponytail separately, with lag after a turn and after landing.
  const lag=followHair
  const targetX=-.31*move-.07*fast-.11*air+.061*landing+.088*vertical-.18*crouch+.028*breath
  const targetZ=.41*turn+.067*swing-.105*side*followThrough+.016*slow
  const count=Math.max(1,Math.ceil(dt/.012))
  for(let i=0;i<count;i++){
   const h=dt/count
   lag.vx+=((targetX-lag.x)*103-12*lag.vx)*h
   lag.vz+=((targetZ-lag.z)*74-10*lag.vz)*h
   lag.x+=lag.vx*h;lag.z+=lag.vz*h
  }
  tail.rotation.set(lag.x,.11*swing-.12*aim,lag.z)
  const feet=[]
  const speedLocal=velocity.clone().applyAxisAngle(yAxis,-yaw)
  const pull=back?.clone().applyAxisAngle(yAxis,-yaw).multiplyScalar(1/scale)
  const vel=speedLocal.clone().multiplyScalar(1/scale)
  for(const s of [-1,1]){
   const f=plants[s],limb=limbs[s]
   const cycle=fract(phase+(s===1?0:.5))
   const support=.586-.232*fast
   const flying=clamp((cycle-support)/(1-support),0,1)
   const kick=sin(pi*flying)
   const contact=cycle<support&&speed>.16&&air<.03
   // Cubic swing with a continuous backwards velocity at heel strike.
   const stride=cycle<support?support*.5-cycle:
     -support*.5-(1-support)*flying+smooth(flying,0,1)
   const lift=kick*kick*(1+.37*cos(flying*pi))
   const toe=sin(flying*2*pi)*kick
   const free=s===(air>0?side:pocketSide)?0:1
   const march=turnStep*(.5+.5*sin(phase*2*pi*s))
   const heel=move*(.22+.37*fast)*Math.max(0,toe)
   const step=pull?(s*pull.x>=0?smooth(retreat,0,.62):smooth(retreat,.38,1)):0
   const liftBack=sin(pi*step)
   const angle=heel+.09*liftBack+.17*air-(.11+.08*fast)*Math.max(0,-toe)*move+.085*free*rest
   const ankle=new V(s*(51-19*move+5*wind),0,6+free*41*rest-17*rest*(1-free)+side*s*(21*wind+29*reach+12*ready))
   ankle.addScaledVector(vel,stride/pace)
   if(pull)ankle.addScaledVector(pull,step-retreat)
   const desired=ankle.clone().multiplyScalar(scale).applyAxisAngle(yAxis,yaw).add(origin)
   if(contact){
    if(!f.anchor){
     f.anchor=desired.clone()
    }
    const fixed=f.anchor.clone().sub(origin).applyAxisAngle(yAxis,-yaw).multiplyScalar(1/scale)
    const pin=(1-smooth(Math.abs(twist),1.3,5.4))*(1-smooth(fixed.distanceTo(ankle),26,94))*smooth(speed,.16,.84)
    ankle.lerp(fixed,pin)
   }else f.anchor=null
   ankle.x+=s*air*(12+8*free)
   ankle.z=ease(ankle.z,free?-117:79,air)
   const sole=91*cos(angle)+Math.max(94*sin(angle),-43*sin(angle))
   ankle.y=sole+1.2+liftBack*34+lift*move*(38+48*fast)+march*26+air*(free?80:118)
   if(air<.05){
    // Clamp pelvis height to the reach of the planted foot.
    const hip=limb.thigh.base.clone().applyQuaternion(pelvis.quaternion)
    const dx=ankle.x-pelvis.position.x-hip.x,dz=ankle.z-pelvis.position.z-hip.z
    const leg=limb.knee.base.length()+limb.boot.base.length()-1.2
    pelvis.position.y=Math.min(pelvis.position.y,ankle.y-hip.y+Math.sqrt(Math.max(0,leg*leg-dx*dx-dz*dz)))
   }
   feet.push({s,limb,ankle,angle})
  }
  const invHip=pelvis.quaternion.clone().invert(),invSpine=spine.quaternion.clone().invert()
  for(const {s,limb,ankle,angle} of feet){
   const {arm,elbow,palm,pad,thigh,knee,boot,fingers}=limb
   const foot=ankle.sub(pelvis.position).applyQuaternion(invHip)
   thigh.quaternion.identity();knee.quaternion.identity()
   solve(thigh,knee,boot.base,foot,new V(.085*s,0,1),1)
   boot.quaternion.copy(pelvis.quaternion).multiply(thigh.quaternion).multiply(knee.quaternion).invert()
   boot.rotateY(s*(.105+.085*rest-.076*move))
   boot.rotateX(angle)
   const active=s===side
   const hit=active?reach:0
   const counter=active?0:reach+.5*followThrough
   const run=move*(.46+.54*fast)
   const armArc=s*cos(phase*2*pi-.39)
   // Hip and shoulder girdles turn in opposition. Keep a soft elbow even
   // between steps, and let the free arm balance the reaching hand.
   arm.position.copy(arm.base)
   arm.position.y+=breath*1.7+5*hit+4*wind+3*run*s*sin(phase*2*pi)
   arm.position.z+=hit*9-6*wind
   arm.rotation.set(.105+(.43+.19*fast)*armArc*move+.29*run+
    (active?.57:-.24)*wind+.53*counter-.19*air+.23*brake,
    -.088*s+.09*turn,.02*s+s*(.11*move+.13*air+.27*counter+.045*breath+.15*wind),'YXZ')
   elbow.rotation.set(-.23-.92*run-.14*ready-(active?.93:.32)*wind-.24*air-.12*counter-.055*breath,0,-.055*s)
   palm.rotation.set(.074+.11*run-.046*breath, .16*s*(1-move),-.075*s)
   fingers.rotation.z=-s*(.16+.28*run+.09*wind)*(1-hit)
   if(s===pocketSide&&rest>.001){
    // Rest one hand by the pocket, with the elbow angled out and back.
    const pocket=new V(s*83,481+4*slow,56).sub(pelvis.position).applyQuaternion(invHip).sub(spine.position).applyQuaternion(invSpine)
    solve(arm,elbow,palm.base,pocket,new V(s*.94,-.22,-.92),rest)
    const relax=palm.quaternion.clone()
    palm.quaternion.copy(arm.quaternion).multiply(elbow.quaternion).invert()
    palm.rotateZ(-s*.36);palm.rotateY(.34*s)
    palm.quaternion.slerp(relax,1-rest)
   }
   if(s!==pocketSide&&adjust>.001){
    // The fingertips track the side of the visor even while the head tilts.
    const temple=new V(s*44,97,22).applyQuaternion(head.quaternion).add(head.position)
    const axis=new V(-s*.38,.81,-.46).normalize()
    const wrist=temple.addScaledVector(axis,-60)
    solve(arm,elbow,palm.base,wrist,new V(s*.82,-.65,1),adjust)
    const q=new Q().setFromUnitVectors(pad.base.clone().normalize(),axis)
    palm.quaternion.slerp(arm.quaternion.clone().multiply(elbow.quaternion).invert().multiply(q),adjust)
    fingers.rotation.z*=1-adjust
   }
   if(brace&&brace.side===s){
    const amount=brace.strength
    const wrist=brace.pos.clone().multiplyScalar(1/scale).sub(pelvis.position).applyQuaternion(invHip).sub(spine.position).applyQuaternion(invSpine)
    const palmDir=new V(.075*s,.68,.73).normalize()
    wrist.addScaledVector(palmDir,-pad.base.length())
    solve(arm,elbow,palm.base,wrist,new V(s*.78,-.8,-.42),amount)
    const q=new Q().setFromUnitVectors(pad.base.clone().normalize(),palmDir)
    palm.quaternion.slerp(arm.quaternion.clone().multiply(elbow.quaternion).invert().multiply(q),amount)
    fingers.rotation.z*=1-amount
   }
   if(active&&goal&&reach>0){
    const g=goal.clone().multiplyScalar(1/scale).sub(pelvis.position).applyQuaternion(invHip).sub(spine.position).applyQuaternion(invSpine)
    const wristDir=new V(.07*s,.52+.27*effort,.84-.28*effort).normalize()
    const handAxis=pad.base.clone().normalize()
    const handRotation=new Q().setFromUnitVectors(handAxis,wristDir)
    const wrist=g.clone().addScaledVector(wristDir,-pad.base.length())
    const extension=wrist.distanceTo(arm.position)-(elbow.base.length()+palm.base.length()-1)
    if(extension>0){
     const extra=wrist.clone().sub(arm.position).normalize().multiplyScalar(Math.min(14,extension))
     arm.position.addScaledVector(extra,reach)
    }
    solve(arm,elbow,palm.base,wrist,new V(s*(.62+.33*style),-.94+.43*effort,-.37),reach)
    const local=arm.quaternion.clone().multiply(elbow.quaternion).invert().multiply(handRotation)
    palm.quaternion.slerp(local,reach)
   }
  }
 }
 return {bind,attach,pose,limbs,head,reset}
}

import * as T from 'three'
import {createSpace} from './space.js'
const V=T.Vector3,{clamp,smoothstep:smooth}=T.MathUtils
const {sin,cos,PI,atan2,abs}=Math
const delta=(a,b)=>atan2(sin(b-a),cos(b-a))

export function play(scene,camera,hero,letters,homeZ,ground,reduced,models){
 const space=createSpace(hero,letters,models)
 let path=[],nextPlan=0,planned=new V()
 const rig=hero.rig,footL=new V(),footR=new V(),to=new V(),p=hero.position
 const feet=ground.material.uniforms
 feet.footL={value:footL};feet.footR={value:footR}
 let deferred=null,phase=0,walk=0,mode='idle',action=null,lock=0,look=0,aim=0
 let adjust=0,queued=null,tracking=false
 const velocity=new V(),up=new V(0,1,0)
 let twist=0,rest=1,restSide=1,pause=0,still=3,lastLook=0,count=0
 const pointer=new T.Vector2(),camRight=new V(),camFwd=new V(),dir=new V()
 const spark=new T.Group()
 const tipGeo=new T.OctahedronGeometry(1)
 const flashMat=new T.MeshBasicMaterial({color:0xfff2ae,transparent:true,depthWrite:false})
 for(let i=0;i<9;i++){
  const m=new T.Mesh(tipGeo,flashMat)
  spark.add(m)
 }
 scene.add(spark);spark.visible=false
 let since=10
 function reset(){
  action=null;deferred=null;mode='idle';lock=0;phase=0;walk=0;since=10;aim=look=0
  path=[];nextPlan=0;space.reset();adjust=0;queued=null;tracking=false;velocity.set(0,0,0);twist=pause=lastLook=count=0;rest=restSide=1;still=3;rig.reset()
  p.set(0,0,homeZ);hero.rotation.y=0;to.copy(p)
  pointer.set(0,0);spark.visible=false
 }
 function follow(x,y,force=false){
  if(!force&&x<0)return
  if(action||lock>0){deferred=[x,y];return}
  pointer.set(2*x/innerWidth-1,1-2*y/innerHeight)
  
  if(mode!=='follow'){nextPlan=0;planned.x=Infinity;path=[]}
  mode='follow'
 }
 function choose(hit,forward){
  const obj=hit.object,geo=obj.geometry,points=geo.attributes.position,normals=geo.attributes.normal
  const pt=new V(),n=new V(),eye=new V(),best=new V()
  const front=new V(0,0,1).applyQuaternion(obj.quaternion)
  if(front.dot(camera.position.clone().sub(obj.position))<0)front.negate()
  let score=Infinity
  // The contact must be on a visible lobe, never in a glyph's counter.
  for(let j=0;j<points.count;j+=3){
   pt.fromBufferAttribute(points,j).applyMatrix4(obj.matrixWorld)
   if(pt.y<1.27||pt.x>7.08||pt.x< -7.08)continue
   eye.subVectors(camera.position,pt).setY(0).normalize()
   n.fromBufferAttribute(normals,j).transformDirection(obj.matrixWorld)
   const a=n.dot(eye)
   if(a<.17)continue
   const cost=pt.distanceToSquared(hit.point)*.28+1.18*(1+n.dot(forward))+3.7*(1-n.dot(front))+Math.max(0,pt.y-1.91)**2*5.8+(pt.y-1.58)**2*.88+(1-a)*.48+.032*pt.distanceToSquared(p)
   if(cost<score){score=cost;best.copy(pt)}
  }
  if(!isFinite(score))best.copy(hit.point)
  return obj.worldToLocal(best)
 }
 const target=new V(),face=new V(),sideAxis=new V()
 function stance(){
  const a=action
  target.copy(a.point).applyMatrix4(a.obj.matrixWorld)
  face.copy(a.forward)
  if(a.obj.userData.c==='M')target.addScaledVector(face,-a.obj.scale.x*.152)
  sideAxis.set(face.z,0,-face.x)
  to.copy(target).setY(0).addScaledVector(face,-.493).addScaledVector(sideAxis,-.165*a.side)
  to.x=clamp(to.x,-7.06,7.06);to.z=clamp(to.z,-25.65,13.62)
 }
 function attack(hit){
  const obj=hit.object
  deferred=null
  // A new click can redirect a run. During a strike keep the latest target
  // until the landing, so a second click cannot snap a raised limb down.
  if(mode==='swing'){
   queued={object:obj,local:obj.worldToLocal(hit.point.clone())}
   return
  }
  queued=null
  const forward=new V().subVectors(hit.point,camera.position).setY(0).normalize()
  const side=(hit.point.clone().sub(p).dot(new V(forward.z,0,-forward.x))>0?1:-1)
  const hand=side
  // Keep the approach oblique so the hand isn't hidden by the head.
  forward.applyAxisAngle(up,.49*hand)
  const startHeight=p.y
  action={style:[.22,.93,.54][count++%3],obj,forward,point:choose(hit,forward),side:hand,time:0,age:0,startHeight,hit:false}
  // Approach along the outward surface normal with the striking shoulder
  // slightly offset, rather than standing inside the next stroke.
  const normal=action.point.clone().applyMatrix4(obj.matrixWorld).sub(obj.position)
  const front=new V(0,0,1).applyQuaternion(obj.quaternion).setY(0).normalize()
  if(front.dot(normal)<0)front.negate()
  if(front.dot(forward)<-.1)forward.lerp(front.negate(),.64).normalize()
  stance()
  path=space.route(to);planned.copy(to);nextPlan=.32
  let prev=p,total=0
  for(const v of [...path,to]){total+=prev.distanceTo(v);prev=v}
  action.velocity=clamp(2.6+total*.43,2.45,4.55)
  mode='run';lock=0
 }
 function release(){
  const a=action,d=a.obj.userData
  const hand=rig.limbs[a.side].palm.localToWorld(new V(0,-62,10))
  const surface=a.point.clone().applyMatrix4(a.obj.matrixWorld)
  if(d.c!=='M')hand.lerp(surface,.45)
  d.kick=a.side;d.age=0
  d.impactX=a.forward.x;d.impactZ=a.forward.z
  since=0;spark.position.copy(hand);a.hit=true
  a.plant=p.clone().setY(0)
  const back=camera.position.clone().sub(a.plant).setY(0).normalize().multiplyScalar(.48)
  const end=a.plant.clone().add(back)
  end.x=clamp(end.x,-7.06,7.06);end.z=clamp(end.z,-25.65,13.62)
  a.back=end.sub(a.plant)
 }
 function tick(t,dt,orbit,travel,yaw){
  space.begin(dt)
  nextPlan-=dt
  const cam=camera.position
  camRight.set(cos(yaw),0,-sin(yaw));camFwd.set(-sin(yaw),0,-cos(yaw))
  const decay=k=>1-Math.exp(-k*dt),previous=hero.rotation.y
  let heading=previous,faceYaw=0,facePitch=0,wind=0,reach=0,air=0,crouch=0,goal=null,
      followThrough=0,effort=0,ready=0,turn=6.4,brake=0,lean=0,vertical=0
  let side=action?.side??restSide,retreat=0,back=null
  lock=Math.max(0,lock-dt)
  if(!action&&!orbit&&queued){
   const {object,local}=queued
   attack({object,point:object.localToWorld(local)})
  }
  if(!action&&!orbit&&!lock&&deferred){
   const [x,y]=deferred;deferred=null;follow(x,y)
  }
  if(orbit){
   deferred=null;queued=null;mode='idle';action=null;p.y=0;velocity.set(0,0,0);to.copy(p);heading=0
  }else if(!action&&travel){if(mode!=='follow'){path=[];nextPlan=0;planned.x=Infinity}pointer.set(0,-.05);mode='follow'}
  if(mode==='follow'){
   const depth=clamp(4.16+pointer.y*2.47+(camera.aspect<.8?2.1:0),3.35,7.35)
   const width=Math.tan(camera.fov*PI/360)*camera.aspect*depth
   to.copy(cam).addScaledVector(camFwd,depth).addScaledVector(camRight,clamp(pointer.x*width*.86,-4.8,4.8))
   to.set(clamp(to.x,-6.78,6.78),0,clamp(to.z,-25.1,13.24))
   faceYaw=.42*pointer.x;facePitch=.25*pointer.y
  }
  if(action){
   action.age+=dt
   if(!action.hit)stance()
   if(mode==='run')p.y=action.startHeight*(1-smooth(action.age,0,.33))
   facePitch=clamp(atan2(target.y-p.y-1.71,Math.max(.7,Math.hypot(target.x-p.x,target.z-p.z))),-.32,.61)
  }
  const priorSpeed=velocity.length()
  if(mode==='follow'||mode==='run'){
   if(nextPlan<=0&&planned.distanceToSquared(to)>.045){
    path=space.route(to);planned.copy(to);nextPlan=.18
   }
   while(path.length&&path[0].distanceTo(p)<.25)path.shift()
   const next=path[0]||to
   dir.subVectors(next,p).setY(0)
   const dist=dir.length(),last=next===to
   if(dist>.016)dir.normalize()
   else dir.set(0,0,0)
   const targetYaw=dist>.04?atan2(dir.x,dir.z):previous
   const viewYaw=atan2(cam.x-p.x,cam.z-p.z)
   heading=targetYaw
   if(action&&last){
    const near=1-smooth(dist,.09,.84)
    heading+=near*delta(heading,atan2(face.x,face.z))
    ready=near
    turn=8.6
   }else if(!action&&last){
    // Short cursor corrections are side steps. Use a wider threshold to
    // start a full turn than to finish one, so tiny movements stay quiet.
    tracking=dist>(tracking?.28:.67)
    if(!tracking)heading=viewYaw+pointer.x*.26
    else{
     const focus=viewYaw+pointer.x*.26
     heading+=delta(heading,focus)*(1-smooth(dist,.28,.68))
    }
   }
   // Keep the chest turned toward the hand until the push is complete.
   if(!action&&space.pressure>.03){
    const dir=space.contact
    const handYaw=atan2(dir.x,dir.z)
    heading+=delta(heading,handYaw)*smooth(space.pressure,.03,.81)
   }
   const lead=delta(previous,heading)
   faceYaw=clamp(lead*.67+faceYaw*.55,-.75,.75)
   const cruise=(action?action.velocity:3.15)*(1-.6*space.pressure)
   const slowing=last?Math.min(Math.sqrt(2*10.2*dist),dist*6.6):Math.min(3.55,1.75+dist*3.2)
   const orient=1-.73*smooth(abs(lead),.65,2.75)
   const desired=Math.min(cruise,slowing)*orient*(dist>.036?1:0)
   const dv=dir.multiplyScalar(desired).sub(velocity)
   const limit=(priorSpeed>desired?15.6:10.8)*dt
   if(dv.length()>limit)dv.setLength(limit)
   velocity.add(dv)
   if(velocity.length()*dt>dist&&last)velocity.setLength(dist/dt)
   p.addScaledVector(velocity,dt)
   lean=clamp((velocity.length()-priorSpeed)/(dt*10.8),0,1)
   brake=clamp((priorSpeed-velocity.length())/(dt*14),0,1)
   if(path.length&&dist<Math.max(.18,priorSpeed*.085))path.shift()
   if(action&&last&&dist<.138){
    mode='swing';action.time=0
    action.approach=p.clone().sub(to)
    const height=target.y
    action.jump=height>1.86?height-1.735:0
    action.effort=clamp((height-1.22)/.92,0,1)
    action.load=.155+.065*action.effort+.025*action.style
    action.flight=action.jump?Math.sqrt(2*action.jump/10.45):.15+.027*action.style
    action.contact=action.load+action.flight
    action.land=action.jump?action.contact+action.flight:action.contact+.18
    velocity.set(0,0,0)
   }
  }
  if(mode==='swing'){
   const a=action
   heading=atan2(face.x,face.z);turn=14
   a.time+=dt
   if(!a.hit&&a.time>=a.contact)a.time=a.contact
   const k=a.time,{load,contact,land,jump,style}=a
   effort=a.effort
   const recover=k-contact
   ready=(1-smooth(recover,.12,.52))
   if(!a.hit){
    const advance=1-smooth(k,0,load+.04)
    p.x=to.x+a.approach.x*advance;p.z=to.z+a.approach.z*advance
   }
   if(jump){
    const j=clamp((k-load)/(2*a.flight),0,1)
    air=4*j*(1-j);p.y=jump*air
    vertical=(1-2*j)*smooth(air,0,.24)
   }else p.y=0
   const down=smooth(k,0,load*.65)*(1-smooth(k,load*.65,load+.042))
   const settle=jump?smooth(k,land-.045,land+.078)*(1-smooth(k,land+.078,land+.32)):0
   crouch=down*(jump?.87:.29+.21*style)+settle*(.56+.33*effort)
   wind=smooth(k,0,load*.74)*(1-smooth(k,contact-.19,contact-.014))
   reach=smooth(k,contact-(.186+.042*effort),contact)*(1-smooth(recover,.018,.27+.07*style))
   followThrough=smooth(recover,0,.095)*(1-smooth(recover,.095,.41))
   if(a.hit){
    // Settle onto the back foot, then bring the front foot under the hip.
    retreat=smooth(k,land-(jump?.043:.112),land+.38)
    back=a.back
    p.x=a.plant.x+back.x*retreat;p.z=a.plant.z+back.z*retreat
    // Let her gaze stay with the balloon while her hand comes back.
    const now=a.point.clone().applyMatrix4(a.obj.matrixWorld).sub(p)
    faceYaw=clamp(delta(previous,atan2(now.x,now.z)),-.47,.47)
    facePitch=clamp(atan2(now.y-1.7,Math.max(.84,Math.hypot(now.x,now.z))),-.23,.51)
   }
   if(k>land+.4){
    path=[];mode='return';lock=.045;action=null;to.copy(p);p.y=0
    restSide=-side;pause=0;lastLook=previous
   }
  }
  if(mode==='return'){
   pause+=dt
   const camHeading=atan2(cam.x-p.x,cam.z-p.z)
   const arc=delta(lastLook,camHeading+.26*restSide)
   heading=lastLook+arc*smooth(pause,.092,.68)
   faceYaw=clamp(delta(previous,camHeading),-.57,.57)*smooth(pause,0,.24)
  }
  const rate=clamp(delta(previous,heading)*turn,-6.8,6.8)
  hero.rotation.y=previous+rate*dt
  if(mode==='swing'){
   goal=target.clone().sub(p).applyAxisAngle(up,-hero.rotation.y)
   goal.x+=side*.076*followThrough;goal.y+=.104*followThrough
  }
  twist+=(rate-twist)*decay(12)
  const speed=velocity.length()
  walk+=(speed-walk)*decay(speed>walk?13:16)
  const turnStep=smooth(abs(twist),.64,3.8)*(1-smooth(speed,.3,1.7))*(1-air)
  const pace=1.02+.205*Math.min(speed,5.2)+turnStep*.46
  if(speed>.05||turnStep>.04)phase=(phase+pace*dt)%1
  const waiting=!action&&speed<.08&&abs(twist)<.58
  if(waiting)still+=dt
  else still=0
  rest+=((waiting?smooth(still,.19,.84):0)-rest)*decay(waiting?5.9:17)
  if(!reduced&&waiting){
   faceYaw+=.068*sin(.93*t)+.055*sin(t*.42)
   facePitch+=.029*cos(t*1.21)
  }
  const idleTime=still%14
  const touch=!reduced&&!orbit&&waiting?smooth(idleTime,6,6.55)*(1-smooth(idleTime,6.86,7.45)):0
  adjust+=(touch-adjust)*decay(waiting?16:21)
  facePitch-=.13*adjust;faceYaw-=.14*restSide*adjust
  aim+=(faceYaw-aim)*decay(10);look+=(facePitch-look)*decay(9.8)
  const brace=space.brace(dt,velocity,hero.rotation.y,mode==='follow'||mode==='run',action?.obj)
  const pose={brace,t:reduced?0:t,dt,phase,speed:Math.min(4.25,walk),pace,velocity:velocity.clone().clampLength(0,4.25),
   origin:p,yaw:hero.rotation.y,aim,look,wind,reach,side,goal,air,crouch,twist,lean,brake,rest,
   followThrough,effort,turnStep,vertical,ready,retreat,back,pocketSide:restSide,adjust,style:action?.style??0}
  rig.pose(pose)
  hero.updateMatrixWorld(true)
  space.resolve(dt,velocity,action?.obj)
  if(mode==='swing'&&!action.hit&&reach===1)release()
  rig.limbs[-1].boot.getWorldPosition(footL);rig.limbs[1].boot.getWorldPosition(footR)
  since+=dt
  spark.visible=since<.34&&!reduced
  if(spark.visible){
   spark.quaternion.copy(camera.quaternion)
   const k=since/.34
   flashMat.opacity=1-smooth(k,.15,1)
   for(let i=0;i<9;i++){
    const a=i*2*PI/9+.32,r=(.07+.32*(1-(1-k)**3))*(1+.18*sin(i*37))
    const m=spark.children[i]
    m.position.set(r*cos(a),r*sin(a),.13)
    m.rotation.z=a;m.scale.set(.078*(1-k),.017,.017)
   }
  }
 }
 reset()
 return {reset,follow,attack,tick,get busy(){return !!action||!!queued}}
}

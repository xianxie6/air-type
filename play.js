import * as T from 'three'
const V=T.Vector3,{clamp,smoothstep:smooth}=T.MathUtils
const {sin,cos,PI,atan2,abs}=Math
const delta=(a,b)=>atan2(sin(b-a),cos(b-a))
const towards=(a,b,rate,dt)=>a+delta(a,b)*(1-Math.exp(-rate*dt))
export function play(scene,camera,hero,letters,homeZ,ground,reduced){
 const rig=hero.rig,footL=new V(),footR=new V(),to=new V(),p=hero.position
 const feet=ground.material.uniforms
 feet.footL={value:footL};feet.footR={value:footR}
 let deferred=null,phase=0,walk=0,mode='idle',action=null,lock=0,look=0,aim=0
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
  p.set(0,0,homeZ);hero.rotation.y=0;to.copy(p)
  pointer.set(0,0);spark.visible=false
 }
 function follow(x,y,force=false){
  if(!force&&x<0)return
  if(action||lock>0){deferred=[x,y];return}
  pointer.set(2*x/innerWidth-1,1-2*y/innerHeight)
  
  mode='follow'
 }
 function choose(hit,forward){
  const obj=hit.object,geo=obj.geometry,points=geo.attributes.position,normals=geo.attributes.normal
  const pt=new V(),n=new V(),eye=new V(),best=new V()
  let score=Infinity
  // The contact must be on a visible lobe, never in a glyph's counter.
  for(let j=0;j<points.count;j+=3){
   pt.fromBufferAttribute(points,j).applyMatrix4(obj.matrixWorld)
   if(pt.y<1.27||pt.x>7.08||pt.x< -7.08)continue
   eye.subVectors(camera.position,pt).setY(0).normalize()
   n.fromBufferAttribute(normals,j).transformDirection(obj.matrixWorld)
   const a=n.dot(eye)
   if(a<.17)continue
   const cost=pt.distanceToSquared(hit.point)*.28+1.55*(1+n.dot(forward))+Math.max(0,pt.y-1.91)**2*5.8+(pt.y-1.58)**2*.88+(1-a)*.48+.032*pt.distanceToSquared(p)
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
  sideAxis.set(face.z,0,-face.x)
  to.copy(target).setY(0).addScaledVector(face,-.445).addScaledVector(sideAxis,-.165*a.side)
  to.x=clamp(to.x,-7.06,7.06);to.z=clamp(to.z,-25.65,13.62)
 }
 // Plan the last approach in the target's local floor plane. When she is
 // behind a standing letter she first rounds its near end, then comes in.
 function pathAround(obj){
  if(obj.position.y-obj.userData.h*.53>1.92)return []
  const z=new V(0,0,1).applyQuaternion(obj.quaternion).setY(0).normalize()
  if(z.dot(camera.position.clone().sub(obj.position))<0)z.negate()
  const x=new V(z.z,0,-z.x),from=p.clone().sub(obj.position),depth=from.dot(z)
  const width=obj.userData.h*({M:.524,A:.47,I:.21,G:.48,F:.425}[obj.userData.c])+.31
  const thickness=.25+.19*obj.userData.h
  const lateral=from.dot(x)
  if(depth>thickness-.12||depth>=0&&Math.abs(lateral)<width)return []
  const sign=lateral>=0?1:-1
  const turn=(v,w)=>obj.position.clone().setY(0).addScaledVector(x,v*sign).addScaledVector(z,w)
  const path=[]
  if(depth<-.22&&Math.abs(lateral)<width)path.push(turn(width,-thickness))
  path.push(turn(width+.08,thickness*.62),turn(width-.18,thickness+.1))
  return path.filter(a=>a.x>-6.9&&a.x<6.9&&a.z>-25.45&&a.z<13.4)
 }
 function attack(hit){
  const obj=hit.object
  deferred=null
  const forward=new V().subVectors(hit.point,camera.position).setY(0).normalize()
  const side=(hit.point.clone().sub(p).dot(new V(forward.z,0,-forward.x))>0?1:-1)
  const hand=side
  // Keep the approach oblique so the hand isn't hidden by the head.
  forward.applyAxisAngle(new V(0,1,0),.76*hand)
  const startHeight=p.y
  action={obj,forward,point:choose(hit,forward),side:hand,time:0,age:0,startHeight,hit:false}
  stance()
  action.path=pathAround(obj)
  let prev=p,total=0
  for(const v of [...action.path,to]){total+=prev.distanceTo(v);prev=v}
  action.velocity=clamp(total/1.64,3.85,12.4)
  mode='run';lock=0
 }
 function release(){
  const a=action,d=a.obj.userData
  const hand=rig.limbs[a.side].pad.getWorldPosition(new V())
  if(hand.distanceTo(target)>.085)return false
  d.kick=a.side;d.age=0
  d.impactX=a.forward.x;d.impactZ=a.forward.z
  since=0;spark.position.copy(hand);a.hit=true
  return true
 }
 function tick(t,dt,orbit,travel,yaw){
  const cam=camera.position
  camRight.set(cos(yaw),0,-sin(yaw));camFwd.set(-sin(yaw),0,-cos(yaw))
  let wind=0,reach=0,air=0,crouch=0,side=1,heading=hero.rotation.y,turn=10
  let faceYaw=0,facePitch=0,step=0,goal=null
  lock=Math.max(0,lock-dt)
  if(!action&&!orbit&&!lock&&deferred){
   const [x,y]=deferred;deferred=null;follow(x,y)
  }
  if(orbit){deferred=null;mode='idle';action=null;to.copy(p);p.y=0;heading=0;walk=0}
  else if(!action&&travel){pointer.set(0,-.05);mode='follow'}
  if(mode==='follow'){
   const depth=clamp(4.16+pointer.y*2.47+(camera.aspect<.8?2.1:0),3.35,7.35)
   const width=Math.tan(camera.fov*PI/360)*camera.aspect*depth
   to.copy(cam).addScaledVector(camFwd,depth).addScaledVector(camRight,clamp(pointer.x*width*.86,-4.8,4.8))
   to.set(clamp(to.x,-6.78,6.78),0,clamp(to.z,-25.1,13.24))
   // Keep the walker on the camera-facing side of obstacles under the cursor.
   for(const m of letters){
    if(m.position.y-m.userData.h*.48>1.87)continue
    const offset=dir.subVectors(m.position,cam).dot(camFwd)
    const lateral=abs(dir.subVectors(m.position,to).dot(camRight))
    const gap=dir.dot(camFwd)
    if(offset>2.85&&gap<.84&&gap> -1.16&&lateral<m.userData.h*.42)
      to.addScaledVector(camFwd,gap-.84)
   }
   to.x=clamp(to.x,-6.78,6.78);to.z=clamp(to.z,-25.1,13.24)
   faceYaw=.42*pointer.x;facePitch=.28*pointer.y
  }
  if(action){
   action.age+=dt
   side=action.side
   if(!action.hit)stance()
   p.y=action.startHeight*Math.max(0,1-action.age*4.3)
   facePitch=clamp((target.y-1.7)*.47,-.32,.57)
  }
  if(mode==='follow'||mode==='run'){
   const path=action?.path
   const next=path?.[0]||to
   dir.subVectors(next,p).setY(0)
   const dist=dir.length()
   const speed=action?action.velocity:clamp(dist*4.8,0,3.7)
   step=Math.min(speed*dt,dist)
   if(dist>.018){
    dir.normalize()
    heading=atan2(dir.x,dir.z)
    p.addScaledVector(dir,step)
   }
   if(!action&&dist<.17)heading=atan2(cam.x-p.x,cam.z-p.z)
   if(path?.length&&dist<step+.064)path.shift()
   if(action&&next===to&&dist<.5){
    heading=atan2(face.x,face.z);turn=18
    if(dist<.068){mode='swing';action.time=0}
   }
  }
  if(mode==='swing'){
   const a=action
   heading=atan2(face.x,face.z);turn=23
   const boost=clamp(target.y-1.74,0,5.95)
   const contact=.34+.13*Math.sqrt(boost)
   
   a.time+=dt
   if(!a.hit&&a.time>=contact)a.time=contact
   const k=a.time, span=contact-.115
   const jump=boost>.125?boost:0
   const land=contact+span
   const j=clamp((k-.115)/(2*span),0,1)
   air=jump>0?4*j*(1-j):0
   p.y=jump*air
   if(!a.hit){p.x=to.x;p.z=to.z;hero.rotation.y=towards(hero.rotation.y,heading,turn,dt)}
   crouch=.65*Math.max(0,1-abs(k-.102)/.102)+.52*Math.max(0,1-abs(k-land)/.119)
   wind=smooth(k,0,.10)*(1-smooth(k,contact-.18,contact-.035))
   reach=smooth(k,contact-.19,contact)*(1-smooth(k,contact+.035,contact+.27))
   goal=target.clone().sub(p).applyAxisAngle(new V(0,1,0),-hero.rotation.y)
   if(k>=land+.16){
    mode='return';p.y=0;lock=.18;action=null;to.copy(p)
   }
  }
  if(mode==='return'){heading=atan2(cam.x-p.x,cam.z-p.z)}
  hero.rotation.y=towards(hero.rotation.y,heading,turn,dt)
  if(step>0)phase+=Math.min(step*4.64,dt*17)
  walk+=(Math.min(1,step/Math.max(.001,dt*2.35))-walk)*(1-Math.exp(-dt*13))
  aim+=(faceYaw-aim)*(1-Math.exp(-dt*7));look+=(facePitch-look)*(1-Math.exp(-dt*8))
  rig.pose({t:reduced?0:t,phase,speed:walk,aim,look,wind,reach,side,goal,air,crouch})
  hero.updateMatrixWorld(true)
  if(mode==='swing'&&!action.hit&&reach===1){
   if(!release()){
    // Correct for outlying folds and for targets at the edge of the walkable area.
    const hand=rig.limbs[side].pad.getWorldPosition(new V())
    const diff=target.clone().sub(hand)
    p.add(diff);p.y=Math.max(0,p.y);hero.updateMatrixWorld(true)
    if(!release()){action=null;mode='return';p.y=0}
   }
  }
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
 return {reset,follow,attack,tick,get busy(){return !!action}}
}

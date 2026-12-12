import * as T from 'three'
const V=T.Vector3, {clamp}=T.MathUtils
const {abs,hypot,min,max,ceil,round,sin,cos,PI}=Math

// Cover all vertices influenced by each bone. A skinned vertex is a convex
// combination of transformed points, so a separating plane for these bounds
// separates the complete posed character, including her hair and boot tips.
function bodyBounds(hero){
 const mesh=hero.children.find(m=>m.isSkinnedMesh)
 const {position,skinIndex,skinWeight}=mesh.geometry.attributes
 const sk=mesh.skeleton,groups=new Map(),v=new V()
 for(let i=0;i<position.count;i++){
  v.fromBufferAttribute(position,i)
  for(let j=0;j<4;j++){
   if(!skinWeight.getComponent(i,j))continue
   const bone=skinIndex.getComponent(i,j)
   const fine=/^(palm|fingers)/.test(sk.bones[bone].name)
   const key=bone*65536+Math.floor(v.y/(fine?8:34))*128+Math.floor(v.z/(fine?10:54))
   if(!groups.has(key))groups.set(key,{bone,box:new T.Box3()})
   groups.get(key).box.expandByPoint(v)
  }
 }
 const matrices=sk.bones.map(()=>new T.Matrix4()),points=[]
 for(const {bone,box} of groups.values()){
  const a=box.min,b=box.max
  for(let i=0;i<8;i++)points.push({m:matrices[bone],q:new V(i&1?a.x:b.x,i&2?a.y:b.y,i&4?a.z:b.z),world:new V()})
 }
 return ()=>{
  for(let i=0;i<matrices.length;i++)matrices[i].multiplyMatrices(sk.bones[i].matrixWorld,sk.boneInverses[i])
  for(const pt of points)pt.world.copy(pt.q).applyMatrix4(pt.m)
  return points
 }
}

// Precompute support planes once for the two mesh resolutions and the fur.
function hull(geos){
 const axes=[new V(0,1,0)]
 for(let i=0;i<8;i++){
  const x=sin(i*PI/8),z=cos(i*PI/8)
  for(const y of [0,-.62,.62])axes.push(new V(x,y,z).normalize())
 }
 const planes=[]
 for(const n of axes){
  let lo=Infinity,hi=-Infinity
  for(const g of geos){
   const pos=g.attributes.position,arr=pos.array,stride=pos.data?.stride||3
   for(let i=0;i<arr.length;i+=stride){
    const d=n.x*arr[i]+n.y*arr[i+1]+n.z*arr[i+2]
    if(d<lo)lo=d
    if(d>hi)hi=d
   }
  }
  planes.push({n,h:hi},{n:n.clone().negate(),h:-lo})
 }
 return planes
}

// Grid costs are finite: a balloon can yield if there is no usable aisle.
// Keep a margin for the sweep of the arms, the heel and turning steps.
const step=.2,W=69,H=193,N=W*H
const gx=x=>clamp(round(x/step)+34,0,W-1),gz=z=>clamp(round(z/step)+127,0,H-1)
const world=i=>new V((i%W-34)*step,0,(Math.floor(i/W)-127)*step)
function plan(obstacles,from,to){
 const start=gz(from.z)*W+gx(from.x),end=gz(to.z)*W+gx(to.x)
 const cost=new Float32Array(N)
 for(const o of obstacles){
  const {x,z,dx,dz,rx,rz,weight}=o,r=rx+rz+.72
  for(let j=gz(z-r);j<=gz(z+r);j++)for(let i=gx(x-r);i<=gx(x+r);i++){
   const u=(i-34)*step-x,v=(j-127)*step-z
   const a=max(0,abs(u*dx-v*dz)-rx),b=max(0,abs(u*dz+v*dx)-rz)
   const d=Math.sqrt(a*a+b*b)
   const k=j*W+i
   if(d<.62)cost[k]+=weight*(d<.36?3.6+(1-d/.36)*2:(.62-d)*4)
  }
 }
 const best=new Float64Array(N).fill(Infinity),via=new Int32Array(N).fill(-1),done=new Uint8Array(N)
 const heap=[]
 const push=(i,g)=>{
  best[i]=g
  const f=g+hypot(i%W-end%W,Math.floor(i/W)-Math.floor(end/W))
  let k=heap.length
  while(k>0&&heap[(k-1)>>1].f>f){heap[k]=heap[(k-1)>>1];k=(k-1)>>1}
  heap[k]={i,f}
 }
 push(start,0)
 while(heap.length){
  const {i}=heap[0],last=heap.pop()
  if(i===end)break
  if(heap.length){
   let k=0
   for(;;){
    let l=k*2+1
    if(l>=heap.length)break
    if(l+1<heap.length&&heap[l+1].f<heap[l].f)l++
    if(last.f<=heap[l].f)break
    heap[k]=heap[l];k=l
   }
   heap[k]=last
  }
  if(done[i])continue
  done[i]=1
  for(let z=-1;z<=1;z++)for(let x=-1;x<=1;x++){
   const j=i+x+z*W
   if(i%W+x<0||i%W+x>=W||j<0||j>=N||done[j])continue
   const g=best[i]+(1+(cost[i]+cost[j])*.5)*(x*z?Math.SQRT2:1)
   if(g<best[j]){via[j]=i;push(j,g)}
  }
 }
 const path=[]
 for(let i=end;i!==-1;i=via[i])path.push(i)
 path.reverse()
 // String pulling, retaining the cost of a passage through a narrow gap.
 const route=[]
 for(let a=0;a<path.length-1;){
  let b=path.length-1
  const i=path[a],x=i%W,z=Math.floor(i/W)
  for(;b>a+1;b--){
   const j=path[b],u=j%W-x,v=Math.floor(j/W)-z,length=hypot(u,v)
   const count=ceil(length*1.5)
   let g=length
   for(let k=0;k<count;k++){
    const t=(k+.5)/count
    g+=cost[round(x+u*t)+W*round(z+v*t)]*length/count
    if(g>best[j]-best[i]+.55)break
   }
   if(g<=best[j]-best[i]+.55)break
  }
  if(b<path.length-1)route.push(world(path[b]))
  a=b
 }
 return route
}

export function createSpace(hero,letters,models){
 const sampleBody=bodyBounds(hero),cache={},axes=new V(),diff=new V(),flat=new V(),normal=new V()
 const items=letters.map(m=>{
  const {c,h}=m.userData
  const geos=models?.[c]||[m.geometry]
  if(!cache[c])cache[c]=hull(m.children.length?[...geos,m.children[0].geometry]:geos)
  const box=new T.Box3()
  for(const g of geos){
   if(!g.boundingBox)g.computeBoundingBox()
   box.union(g.boundingBox)
  }
  const size=box.getSize(new V()).multiplyScalar(h*.25),center=box.getCenter(new V()).multiplyScalar(h*.5)
  if(c==='M')size.addScalar(.09*h)
  return {m,size,center,hull:cache[c],shift:new V(),last:new V(Infinity,0,0),base:new V(),hold:0}
 })
 const p=hero.position,room=new T.Box3(),correction=new V()
 function reset(){
  for(const o of items){
   o.shift.set(0,0,0);o.hold=0;o.last.x=Infinity
  }
  pushing=null;pressure=linger=0
 }
 // gallery.js computes the unopposed floating / spring pose before each tick.
 function begin(dt){
  for(const o of items){
   const m=o.m
   if(m.position.equals(o.last)&&o.shift.lengthSq()){m.position.copy(o.base);m.updateMatrixWorld(true)}
   o.base.copy(m.position)
   o.hold=max(0,o.hold-dt)
   if(!o.hold){
    const len=o.shift.length()
    if(len>0)o.shift.multiplyScalar(max(Math.exp(-dt*3.8),1-2.4*dt/len))
   }
   if(o.shift.lengthSq()<1e-8)o.shift.set(0,0,0)
  }
 }
 function route(to){
  const obstacles=[]
  for(const o of items){
   const {m,size,center}=o
   const c=center.clone().applyQuaternion(m.quaternion).add(m.position)
   const y=m.rotation.y,dx=cos(y),dz=sin(y)
   const e=new T.Matrix4().makeRotationY(-y).multiply(new T.Matrix4().makeRotationFromQuaternion(m.quaternion)).elements
   const extent=i=>abs(e[i])*size.x+abs(e[i+4])*size.y+abs(e[i+8])*size.z
   const bottom=c.y-extent(1)
   if(bottom>2.1)continue
   obstacles.push({x:c.x,z:c.z,dx,dz,rx:extent(0),rz:extent(2),weight:bottom>1?.1:1})
  }
  return plan(obstacles,p,to)
 }
 // Keep an actual supporting plane between the meshes, including on landing,
 // after a turn, or when a previously displaced letter floats back.
 function resolve(dt,velocity,target){
  const points=sampleBody()
  room.makeEmpty()
  for(const pt of points)room.expandByPoint(pt.world)
  correction.set(max(0,-7.12-room.min.x)-max(0,room.max.x-7.12),0,
    max(0,-25.98-room.min.z)-max(0,room.max.z-13.98))
  if(correction.lengthSq()){
   p.add(correction);hero.updateMatrixWorld(true)
   for(const pt of points)pt.world.add(correction)
   room.translate(correction)
  }
  for(const o of items){
   const {m,base,shift}=o
   // If a balloon has travelled with her, peel it off to the nearer
   // side instead of letting her carry it along the whole corridor.
   const speed=velocity.length()
   if(m!==target&&speed>.35&&o.hold&&shift.lengthSq()>.04){
    flat.copy(velocity).normalize()
    const across=axes.set(flat.z,0,-flat.x)
    diff.subVectors(m.position,p)
    const travel=shift.dot(flat)
    if(travel>.17&&diff.dot(flat)<.54){
     const sign=(diff.dot(across)+shift.dot(across))>=0?1:-1
     shift.addScaledVector(across,sign*dt*min(4.6,speed*1.38))
    }
   }
   m.position.copy(base).add(shift)
   const r=m.scale.x*1.68
   if(room.distanceToPoint(m.position)>r){
    finish(o);continue
   }
   let depth=Infinity
   const rise=m!==target&&!m.userData.grounded&&base.y>2.04&&m.position.y+r<7.05
   for(const plane of o.hull){
    axes.copy(plane.n).applyQuaternion(m.quaternion)
    const border=plane.h*m.scale.x+.005
    const lift=rise&&axes.y<-.67
    const horizontal=lift?1:hypot(axes.x,axes.z)
    let low=Infinity
    const limit=depth*horizontal
    const offset=axes.dot(m.position)+border
    for(const pt of points){
     const d=axes.dot(pt.world)-offset
     if(d<low)low=d
     if(low< -limit)break
    }
    if(low>=0){depth=0;break}
    if(horizontal>.17&&-low/horizontal<depth){
     depth=-low/horizontal
     normal.set(axes.x/horizontal,lift?axes.y:0,axes.z/horizontal)
    }
   }
   if(depth>0&&isFinite(depth)){
    shift.addScaledVector(normal,-depth-.001)
    m.position.copy(base).add(shift)
    o.hold=m===target?0:.17
   }
   finish(o)
  }
 }
 function finish(o){
  o.last.copy(o.m.position)
  if(o.shift.lengthSq()>0)o.m.updateMatrixWorld(true)
 }
 const contact=new V()
 let pushing=null,pressure=0,linger=0
 // Reach for a real point on a blocking stroke, on the leading side.
 function brace(dt,velocity,yaw,allow,target){
  const speed=velocity.length()
  let best=Infinity,selected=null
  if(allow&&speed>.22){
   flat.copy(velocity).normalize()
   for(const o of items){
    const {m,shift}=o
    if(m===target||p.distanceToSquared(m.position)>(m.scale.x*1.65+2.2)**2)continue
    const pos=m.geometry.attributes.position
    const v=new V()
    for(let j=0;j<pos.count;j+=13){
     v.fromBufferAttribute(pos,j).applyMatrix4(m.matrixWorld).add(shift).sub(p)
     if(v.y<1.02||v.y>1.78)continue
     const f=v.dot(flat),side=v.x*flat.z-v.z*flat.x
     if(f<.08||f>1.28||abs(side)>.51)continue
     const cost=hypot(f,side)+side*side*.9+(v.y-1.42)**2*1.7-(pushing?.o===o?.058:0)
     if(cost<best){best=cost;selected={o,v:v.clone(),side:side>=0?1:-1}}
    }
   }
  }
  if(selected&&best<1.04){
   const {o,v}=selected
   const pos=v.clone().applyAxisAngle(T.Object3D.DEFAULT_UP,-yaw)
   const side=o===pushing?.o?pushing.side:abs(pos.x)<.06?selected.side:(pos.x>0?1:-1)
   if(pos.z>-.1){
    contact.copy(v).setY(0).normalize()
    linger=.10
    pos.x=clamp(pos.x,-.53,.53);pos.z=clamp(pos.z-.038,.14,.54)
    if(pushing?.o===o)pos.lerp(pushing.pos,Math.exp(-dt*15))
    pushing={o,pos,side}
    pressure+=(1-pressure)*(1-Math.exp(-dt*16))
    // A glancing push sends the letter towards the side of the aisle.
    if(best<.59&&pressure>.72){
     const sign=diff.subVectors(o.base,p).dot(axes.set(flat.z,0,-flat.x))>0?1:-1
     o.shift.addScaledVector(axes,sign*dt*min(2.9,speed*1.24)*pressure)
     o.hold=.38
    }
    return {...pushing,strength:pressure}
   }
  }
  linger-=dt
  if(linger<=0)pressure*=Math.exp(-dt*10)
  if(!allow||pressure<.015){pressure=0;pushing=null}
  return pushing&&{...pushing,strength:pressure}
 }
 return {route,resolve,begin,brace,reset,contact,get pressure(){return pressure}}
}

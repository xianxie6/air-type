import closeup from './closeup.js'
import {skeleton} from './rig.js'
import * as T from 'three'
import sheet from './portrait.js'
// Calibrated orthographic turntable. A cross-section is [height on sheet,
// lateral offset, half width, near and far contour on the profile].
const vertexShader=`
#include <skinning_pars_vertex>
attribute vec4 detail;
varying vec4 features;
attribute vec4 atlas;
attribute vec4 blend;
varying vec4 views;
varying vec4 info;
varying vec3 world,wn;
void main(){
 views=atlas;info=blend;features=detail;
 vec3 transformed=position, objectNormal=normal;
 #include <skinbase_vertex>
 #include <skinnormal_vertex>
 #include <skinning_vertex>
 world=(modelMatrix*vec4(transformed,1.)).xyz;
 wn=normalize(mat3(modelMatrix)*objectNormal);
 gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`
const fragmentShader=`
varying vec4 features;
uniform sampler2D faceMap;
uniform sampler2D sheet;
uniform samplerCube probe;
varying vec4 views;
varying vec4 info;
varying vec3 world,wn;
vec3 sampleAt(vec2 q){return texture2D(sheet,vec2(q.x/1774.,1.-q.y/887.)).rgb;}
void main(){
 vec3 n=normalize(wn),v=normalize(cameraPosition-world);
 vec3 c=mix(sampleAt(views.xy),sampleAt(views.zw),info.x);
 float metal=info.y, hair=info.z;
 vec3 r=reflect(-v,n);
 float rim=pow(1.-abs(dot(n,v)),3.);
 float key=dot(n,normalize(vec3(-.63,.75,.26)));
 float sky=clamp(.5+.5*n.y,0.,1.);
 vec3 e=textureLod(probe,r,3.75).rgb;
 float glint=pow(max(0.,dot(r,normalize(vec3(-.4,.7,.56)))),19.);
 float part=floor(features.x+.5);
 if(part==1.){
   float x=features.y,y=features.z,front=features.w;
   float horiz=10.17-1.9*smoothstep(112.,137.,y)-1.9*smoothstep(136.,154.,y);
   float u=x*horiz + 839.+6.*smoothstep(93.,117.,y);
   float w=y<110.?390.+9.05*(y-110.):390.+10.86*(y-110.);
   w+=20.*exp(-pow(abs(y-127.)/6.,2.));
   vec2 st=vec2(u/1664.,1.-clamp(w,12.,876.)/936.);
   vec3 face=texture2D(faceMap,st).rgb;
   face=face*vec3(1.04,1.10,1.08)+vec3(.029,.034,.025);
   float mask=smoothstep(.11,.61,front)*smoothstep(72.,83.,y)*(1.-smoothstep(29.5,35.8,abs(x)));
   vec3 skin=vec3(.889,.632,.555)+.048*key;
   skin+=vec3(.07,.005,.018)*exp(-pow(abs(y-126.)*.071,2.));
   float jaw=smoothstep(123.,141.,y);
   float hairline=smoothstep(81.,107.,y)*smoothstep(-.61,-.09,front);
   float cheek=max(hairline,smoothstep(115.,129.,y)*smoothstep(-.9,-.15,front));
   c=mix(c,skin*(1.-.11*jaw),cheek);
   c=mix(c,face,mask);
   c+=vec3(.082,.033,.026)*pow(1.-abs(dot(n,v)),2.)*mask;
 }else if(part==2.){
   float strand=features.y;
   float lum=dot(c,vec3(.25,.52,.23));
   float k=(.38+.62*smoothstep(0.,.67,lum));
   float f=1.-smoothstep(.65,2.6,fwidth(strand));
   float lines=(sin(strand)+.46*sin(2.37*strand)+.31*sin(3.31*strand))*.029*f;
   float shine=pow(max(0.,dot(n,normalize(vec3(-.28,.72,.61)))),5.);
   c=vec3(.28,.194,.355)*k+vec3(.068,.05,.081)*lum+lines;
   c+=vec3(.14,.085,.205)*shine+.058*e*rim;
 }else if(part==3.){
   c=mix(c,vec3(.97,.63,.53),.42);
 }else if(part==4.){
   c=vec3(.095,.063,.16)+e*vec3(.31,.26,.44)+glint*.41;
   c+=vec3(.15,.084,.31)*pow(abs(n.x),2.);
 }else if(part==5.){
   c=vec3(.085,.058,.135)+e*.13;
 }else if(part==6.){
   c=vec3(.785,.93,.08)+e*.12+glint*.45;
 }else if(part==7.){
   c=vec3(.972,1.,.61);
 }else if(part==8.){
   c=vec3(.57,.53,.66)+e*.47+glint*.61;
 }else if(part==12.){
   c=vec3(.24,.16,.335)+e*.24+.36*glint;
 }else if(part==13.){
   c=vec3(.61,.51,.805)+e*.32+.24*glint;
 }else if(part==14.){
   float z=abs(features.y-2.)+40.*(1.-smoothstep(.83,.97,features.w));
   float teeth=smoothstep(.25,.72,sin(features.z*2.84));
   c=mix(c,vec3(.10,.065,.15),.63*(1.-smoothstep(3.1,3.6,z)));
   c=mix(c,vec3(.67,.63,.73)+.156*e,(1.-smoothstep(1.4,1.78,z))*(.65+.35*teeth));
 }else if(part==11.){
   c=vec3(.87,.607,.532)*(.79+.2*smoothstep(145.,166.,features.z)+.13*n.z);
 }else if(part>=9.){
   c=(part>9.5?vec3(.345,.226,.41):vec3(.108,.064,.16))+.12*e;
 }

 c*=.915+.087*key+.105*sky;
 c+=metal*((e-.57)*.235+vec3(.21,.205,.24)*glint+.13*rim);
 c+=vec3(.92,.87,1.)*(.035+.115*hair)*rim*(.4+sky);
 c+=.07*hair*glint;
 c*=info.w*(1.-.46*exp(-max(world.y,0.)*31.));
 gl_FragColor=vec4(c,1.);
}`
export function makeXian(probe){
 const texture=new T.TextureLoader().load(sheet)
 texture.anisotropy=4
 const body=new T.Group()
 body.name='弦 · 银紫外套'
 const rig=skeleton(),detail=[];let zone="head"
 const joins=[],pos=[],atlas=[],blend=[],index=[]
 const PI=Math.PI,abs=Math.abs,sin=Math.sin,cos=Math.cos,pow=Math.pow
 const clamp=T.MathUtils.clamp, smooth=T.MathUtils.smoothstep
 const gauss=(x,w)=>Math.exp(-x*x/(w*w))
 const signed=(x,p)=>Math.sign(x)*pow(abs(x),p)
 const interpolate=(a,b,c,d,t)=>b+.5*t*((c-a)+t*((2*a-5*b+4*c-d)+t*(3*(b-c)+d-a)))
 function section(rows,o={}){
  const {mirror=1,segments=52,squircle=1,metal=0,hair=0}=o
  const grid=[]
  for(let i=0;i<rows.length-1;i++){
   const a=rows[Math.max(i-1,0)],b=rows[i],c=rows[i+1],d=rows[Math.min(rows.length-1,i+2)]
   const count=Math.max(2,Math.ceil((c[0]-b[0])/(o.stride||4)))
   for(let k=0;k<count;k++){
    const t=k/count
    grid.push(b.map((v,j)=>j===0?v+(c[0]-v)*t:clamp(interpolate(a[j],v,c[j],d[j],t),Math.min(v,c[j])-1,Math.max(v,c[j])+1)))
   }
  }
  grid.push(rows.at(-1))
  const start=pos.length/3, width=segments+2
  for(let i=0;i<grid.length;i++){
   const [y,xc,rx,front,back]=grid[i]
   const row=start+i*width
   joins.push([row,row+width-1],[row+segments/2,row+segments/2+1])
   for(let j=0;j<width;j++){
    const face=j<=segments/2
    const theta=2*PI*(face?j:j-1)/segments-PI/2, sx=signed(sin(theta),squircle),sz=signed(cos(theta),squircle)
    let x=mirror*xc+sx*rx, u=(front+back)/2-(back-front)*sz*.5
    const m={x,y,u,sx,sz,theta,xc,rx,front,back,face,shade:1}
    if(o.shape)o.shape(m)
    if(o.style===1)m.u=u+(m.u-u)*smooth(m.sz,0,.35)
    pos.push(m.x,846-m.y,880-m.u)
    rig.bind(zone,mirror,m.y)
    detail.push(o.style||0,o.style===2 ? theta*(o.hairFreq||73)+1.25*sin(m.y*.068+theta*3) : m.x-1,m.y,m.sz)
    const margin=o.margin??1.55
    const dx=mirror*xc+sx*Math.max(.1,rx-margin)
    const fy=clamp(y,rows[0][0]+.9,rows.at(-1)[0]-.9)
    const f=m.face?[380.6+dx,fy]:[1394.4-dx,fy]
    const s=[clamp(m.u,front+1.65,back-1.65),fy]
    let q=smooth(abs(sx),.64,.985)
    if(o.uv)q=o.uv(m,f,s,q)
    atlas.push(...f,...s)
    blend.push(q,metal,hair,m.shade)
    if(i>0&&j!==segments/2&&j!==width-1){
     const a=start+(i-1)*width+j,b=a+1
     index.push(a,a+width,b,b,a+width,b+width)
    }
   }
  }
  for(let i=1;i<width-1;i++){
   const end=start+width*(grid.length-1)
   index.push(start,start+i,start+i+1,end,end+i+1,end+i)
  }
 }
 // Cheeks, brows, recessed sockets, nose bridge, lips and jaw.
 section([[39,1,3,867,890],[48,1,25,849,908],[62,1,35,841,916],[78,1,40,836,920],[91,1,40.7,834,918],[103,1,40,835,916],[111,1,39.5,836,911],[121,1,38,835,904],[129,1,35,834,898],[139,1,29,835,894],[146,1,24,835.5,882],[153,1,16,837,871],[157,1,9,840,862],[159,1,2.5,845,853]],{
  segments:128,stride:1.15,squircle:.92,style:1,
  shape(m){
   if(!m.face)return
   const x=abs(m.x-1),y=m.y
   m.u+=1.85*gauss(x-16,9)*gauss(y-109,6)-2.6*gauss(x-21,13)*gauss(y-125,9)
   m.u-=5.18*gauss(x,5.1)*gauss(y-126,5.1)+2.3*gauss(x,4.8)*gauss(y-117,10)
   m.u-=1.75*gauss(x,11)*gauss(y-140,3.88)
  },
  uv(m,f,s,q){
   f[0]=(m.face?381.6:1394.4)+(m.face?1:-1)*(m.x-1)*(.99-.095*smooth(m.y,120,139))
   s[0]=clamp(m.u,853,893);s[1]=Math.min(m.y,141);if(m.y>123&&m.face){s[0]=clamp(m.u,852,866);s[1]=Math.min(m.y,137)}
   if(!m.face)return 1.-smooth(-m.sz,.01,.72)
   return smooth(abs(m.sx),.83,.998)*smooth(m.y,73,99)
  }})
 // Crown and temples under the high ponytail
 section([[25,0,4,872,881],[31,0,23,855,907],[43,0,35,848,916],[59,0,41,842,920],[78,0,45,838,924],[98,0,44,846,921],[120,0,34,880,908],[135,0,27,888,902],[144,0,16,889,898],[146,0,4,891,895]],{
 hair:1,style:2,uv(m,f,s,q){
  f[0]=1394+22*m.sx;f[1]=clamp(m.y,57,131);return 0
 }})
 // Curved shield and continuous edging, modelled in the head's bind pose.
 function part(g,style){
  const attr=g.attributes.position,base=pos.length/3
  for(let k=0;k<attr.count;k++){
   const x=attr.getX(k),y=attr.getY(k),z=attr.getZ(k)
   pos.push(x,846-y,880-z);rig.bind(style===9||style===10?'tail':zone,1,y)
   detail.push(style,x,y,z);atlas.push(379,65,858,81);blend.push(0,0,0,1)
  }
  if(g.index)for(const n of g.index.array)index.push(base+n)
  else for(let k=0;k<attr.count;k++)index.push(base+k)
 }
 function line(points,r,style,closed=false){
  part(new T.TubeGeometry(new T.CatmullRomCurve3(points,closed),Math.max(24,points.length*2),r,8,closed),style)
 }
 function bead(x,y,z,r,style){
  part(new T.SphereGeometry(r,24,16).translate(x,y,z),style)
 }
 const top=[],under=[],lens=new T.PlaneGeometry(2,2,80,12),p=lens.attributes.position
 function lensPos(t,v){
  const x=43.4*sin(t*1.32),edge=abs(t)
  const a=42+7.5*edge*edge+3*pow(edge,8)
  const b=65.7+6*edge-9*gauss(x,8.1)-2.2*pow(edge,12)
  return new T.Vector3(x+1,a+(b-a)*v,829.8+42*(1-cos(1.32*t))-1.8*sin(v*PI))
 }
 for(let j=0;j<p.count;j++)p.setXYZ(j,...lensPos(p.getX(j),(1-p.getY(j))/2).toArray())
 for(let j=0;j<=64;j++){top.push(lensPos(j/32-1,0));under.push(lensPos(j/32-1,1))}
 part(lens,4)
 const contour=top.concat(under.reverse())
 line(contour,2.3,5,true)
 line(contour.map(a=>a.clone().add(new T.Vector3(0,-.35,-2.17))),2.15,6,true)
 line(contour.map(a=>a.clone().add(new T.Vector3(0,-.78,-4.21))),.31,7,true)
 for(const s of [-1,1]){
  line([[41,57,854],[45,64,869],[44,79,892],[38,96,908],[27,100,916]].map(([x,y,z])=>new T.Vector3(1+x*s,y,z)),3.95,5)
  for(let j=0;j<2;j++)line([new T.Vector3(1+44*s,55+4*j,859+7*j),new T.Vector3(1+45*s,65+4*j,857+7*j)],1.85,8)
  bead(41*s,125,879,2.28,8)
  // Only fine tapered locks, with roots buried in the main ponytail.
  for(let j=0;j<29;j++){
   const points=[]
   const phi=j*.85
   for(let k=0;k<=35;k++){
    const t=k/35, wave=sin(15*t+phi*.34)
    const x=(13+42*sin(2.73*t)+6*wave+6*sin(phi))*(1-.31*t*t*t)
    const z=913+44*t+(21+6*wave)*cos(phi+.9*t)
    points.push(new T.Vector3(s*x,42+(208+34*sin(phi*.83))*t,z))
   }
   const tube=new T.TubeGeometry(new T.CatmullRomCurve3(points),48,.44+.146*sin(phi),5,false)
   const p=tube.attributes.position
   for(let k=0;k<=48;k++){
    const ctr=tube.parameters.path.getPointAt(k/48)
    const thick=1.-smooth(k/48,.51,1.)
    for(let n=0;n<6;n++){
     const i=k*6+n,pt=new T.Vector3().fromBufferAttribute(p,i).lerp(ctr,1-thick)
     p.setXYZ(i,pt.x,pt.y,pt.z)
    }
   }
   part(tube,j%6?9:10)
  }
 }
 for(const side of [-1,1]){
  section([[106,39,1,880,888],[110,40,4.7,877,892],[119,40,4.3,877,890],[128,38,3,878,886],[132,37,1,880,883]],{
   mirror:side,segments:24,style:3,uv(m,f,s){s[0]=clamp(m.u,879,888);s[1]=clamp(m.y,110,126);return 1}
  })
 }
 zone="neck"
 section([[129,0,19,858,894],[147,0,19,852,896],[158,0,17,853,896],[169,0,18,854,898],[188,0,23,851,903]],{style:11,uv(m,f,s){f[0]=381+m.sx*12;f[1]=162+m.sz;return 0}})
 zone="torso"
 for(const y of [166,182]){
  const pts=[]
  for(let i=0;i<56;i++){
   const a=i*PI/28
   pts.push(new T.Vector3(1+23*cos(a),y,878+27*sin(a)))
  }
  line(pts,.95,8,true)
 }
 bead(2,174,851,6.2,12)
 bead(2,174,849,4.94,8)
 bead(2,174,846,2.84,7)
 for(const s of [-1,1]){
  const pts=[[8,217,835],[15,207,836],[30,198,838],[50,191,848],[65,187,863],[73,186,885],[74,189,903],[68,194,931],[40,196,954]]
  line(pts.map(([x,y,z])=>new T.Vector3(s*x+1,y,z)),2.8,12)
  line(pts.map(([x,y,z])=>new T.Vector3(s*x+1,y-1.1,z-1.95)),1.24,13)
 }
 line([new T.Vector3(3,216,831),new T.Vector3(3,222,827),new T.Vector3(3,229,821)],1.84,8)

 section([[165,1,20,854,900],[167,1,23,852,903],[182,1,24,851,905],[185,1,21,852,902]],{metal:.91})
 // jacket, hood and its outer piping
 section([[177,0,22,856,901],[184,0,43,849,909],[201,0,67,842,916],[214,0,65,835,921],[232,0,56,824,918],[247,0,53,815,916],[260,0,52,816,913],[279,0,47,825,911],[303,0,43,821,909],[318,0,45,819,912],[337,0,54,815,918],[348,0,58,811,920],[351,0,57,813,919]],{
  metal:.94,style:14,squircle:.88,stride:3,shape(m){
   m.u-=4*gauss(abs(m.x)-23,16)*gauss(m.y-247,23)*Math.max(0,m.sz)
   m.u-=2.3*gauss(m.x-3,2)*Math.max(0,m.sz)
   m.u+=.66*sin(m.y*.46+m.x*.14)*smooth(m.y,267,315)
  },uv(m,f,s,q){
   if(m.face&&m.y<185)f[1]=185
   if(!m.face&&m.y<286)f[0]=1394-m.x
   s[0]=clamp(m.u,818,859)
   return q*(.53+.47*smooth(abs(m.sx),.92,1))
  }})
 section([[172,0,42,889,934],[176,0,69,866,954],[186,0,77,854,965],[199,0,70,864,964],[220,0,59,897,950],[246,0,41,914,937],[257,0,12,920,929]],{
  metal:.9,uv(m,f,s,q){if(m.face){f[1]=clamp(m.y,181,203);f[0]=381+Math.sign(m.x)*(42+abs(m.sx)*23)}s[0]=clamp(m.u,875,946);return q*.58}})
 section([[347,0,55,815,916],[352,0,59,812,918],[364,0,62,811,921],[370,0,61,813,922]],{metal:.45,squircle:.84,uv(m,f,s,q){return q*.33}})
 section([[359,0,57,815,920],[369,0,63,814,925],[389,0,72,815,933],[405,0,75,818,934],[423,0,65,820,927],[431,0,13,849,900]],{
  metal:.38,squircle:.8,uv(m,f,s,q){return q*.3}})
 for(const side of [-1,1]){
  zone="leg"
  section([[385,36,33,819,929],[404,39,40,818,934],[436,42,43,818,922],[445,42,43,821,920],[451,41,40,825,916]],{
  mirror:side,metal:.4,squircle:.76,shape(m){m.y-=smooth(m.y,425,451)*(side*m.sx+1)*5.5},
  uv(m,f,s,q){f[1]=m.y-1.4;s[1]=m.y-4;return q*.4}})
  // Hanging reflective tabs on the two front pockets.
  section([[369,33,5,833,843],[384,37,5,827,841],[412,42,5,814,828],[444,46,5,810,820],[461,48,5,810,816],[463,48,4,811,816]],{
   mirror:side,metal:.8,segments:16,squircle:.48,
   uv(m,f,s,q){f[0]=(side>0?418:347)+side*(m.y-374)*.146+m.sx*3.4;f[1]=m.y;return 0}
  })
  zone="arm"
  // shoulders, fabric bunching at elbows, knitted cuffs
  section([[196,62,5,884,902],[204,66,16,873,912],[220,68,21,871,915],[244,71,19,875,914],[264,74,18,876,910],[289,81,17,875,909],[311,85,21,874,913],[319,87,19,873,910],[325,90,21,870,911],[336,92,18,868,905],[354,100,20,864,902],[377,110,19,857,896],[393,115,20,855,891],[403,118,16,855,887],[415,119,13,855,886]],{
   mirror:side,metal:.88,shape(m){const k=sin(m.y*.36+1.6*sin(m.theta*2))*smooth(m.y,262,311);m.u+=k*1.9;m.x+=.98*k*m.sx},
   uv(m,f,s,q){s[0]=clamp(m.u,m.front+4,m.back-4);return q*.92}})
  section([[201,69,8,887,901],[214,74,16,875,913],[234,76,14,876,914],[247,79,10,879,911],[258,84,4,887,902]],{mirror:side,metal:1,uv(m,f,s,q){return q*.91}})
  section([[404,119,13,855,885],[410,120,14,854,886],[421,121,13,854,884],[424,121,11,857,881]],{mirror:side,metal:.77,uv(m,f,s,q){f[1]=clamp(f[1],407,419);return q}})
  // Palm and five separate digits
  const handMap=(m,f,s,q)=>{s[0]=clamp(m.u,855,880);s[1]=clamp(m.y,425,459);f[1]=clamp(m.y,425,454);f[0]=381+side*(122+(m.sx*5));return q}
  section([[416,121,9,859,882],[428,121,11,854,883],[446,124,11,849,883],[456,126,9,851,881],[461,127,6,856,877]],{mirror:side,segments:28,uv:handMap})
  for(let j=0;j<4;j++){
   const mid=855+7*j,len=[28,33,31,25][j]
   section([[450,126,4.1,mid-4,mid+4],[460,129,3.7,mid-3.6,mid+3.6],[450+.72*len,128,3.2,mid-3.1,mid+3.1],[450+len,120+j,2.5,mid-3,mid+2],[452+len,119+j,.6,mid-2,mid+1]],{mirror:side,segments:14,uv:handMap})
  }
  section([[435,115,3,852,864],[446,114,4.3,847,856],[461,114,3.6,846,854],[466,115,1.4,848,853]],{mirror:side,segments:18,uv:handMap})
  zone="leg"
  section([[422,40,35,823,918],[450,40,35,828,915],[476,40.5,33,831,909],[514,40,28,834,900],[545,39,24.3,838,891],[561,39,23,837,886],[575,40,23,840,889],[586,43,23,844,894],[609,49,25,847,900],[636,53,25,851,903],[660,55,22.5,855,899],[698,57,17,861,893],[715,57,16,862,894]],{
    mirror:side,uv(m,f,s,q){
     const y=clamp(m.y,455,695)
     f[1]=y;f[0]=m.face?380+side*(m.x*side-1)*.97:1394-side*(m.x*side)*.94
     s[1]=Math.max(489,y);s[0]=clamp(m.u,m.front+8,m.back-8)
     if(y<485) f[1]=Math.max(475,y)
     return q*.84
    },shape(m){m.shade=1-.28*gauss(m.y-446,12)}})
  // Tongue, laces, heel, toe box and ridged outsole
  section([[698,57,18,859,896],[702,57,20,856,898],[710,57,20,856,898],[715,57,18,858,896],[721,57,20,855,899],[739,58,20,854,899],[760,58,18,851,899],[774,58,18,841,899],[788,59,21,828,904],[800,60,23,809,907],[807,60,25,794,909],[815,60,26,790,911],[826,61,28,788,914],[840,61,29,785,919],[845,61,28,786,919]],{
   mirror:side,metal:.75,squircle:.76,shape(m){
    m.u+=.98*sin(m.y*.60)*smooth(m.y,747,771)*(1.-smooth(m.y,800,816))*Math.max(0,m.sz)
    if(m.y>822)m.y-=6*gauss(m.u-861,10)*smooth(m.y,822,846)
   },uv(m,f,s,q){s[1]=clamp(m.y,703,840);s[0]=clamp(m.u,m.front+3,m.back-4);f[1]=clamp(m.y,701,842);return q}})
  section([[731,58,21,854,902],[735,58,23,852,907],[748,58,23,852,907],[751,58,21,854,903]],{mirror:side,metal:.91,uv(m,f,s,q){s[1]+=3;return q}})
 }
 // Ponytail volume and curved locks. Preserve curl patterns on the rear projection.
 zone="tail"
 const tail=[[22,0,8,901,920],[31,-1,22,895,940],[54,1,31,897,961],[78,2,39,905,977],[107,-1,48,910,982],[130,2,53,910,994],[153,-1,55,911,988],[176,1,58,923,993],[199,-2,52,936,989],[221,-1,47,929,981],[246,1,43,921,973],[268,-2,29,928,959],[283,0,20,933,944],[295,0,5,935,938]]
 section(tail,{style:2,hair:1,segments:80,stride:2.5,
  shape(m){m.x+=2.4*sin(m.y*.105+1.9*m.theta);m.u+=2.3*sin(m.theta*14+sin(m.y*.11)*1.33)},
  uv(m,f,s,q){
   f[0]=1394-clamp(m.x*.81,-32,32);f[1]=clamp(m.y,32,274)
   s[0]=clamp(m.u,926,958);s[1]=clamp(m.y,63,249)
   return q*.87
  }})
 for(let i=0;i<18;i++){
  const side=i%2?1:-1,k=Math.floor(i/2),a=k/9
  const end=206+76*a+13*cos(3*i)
  const rows=[]
  for(let j=0;j<=30;j++){
   const f=j/30,y=45+f*(end-45)
   const x=(18+(1-a)*44)*sin(Math.pow(f,.82)*2.3)+10*sin(y*.099+k*2.9+side)*f
   const u=916+f*29+(a-.46)*73*sin(f*2.6)+8*sin(y*.092+.7*i)
   const r=(4+3.6*sin(f*PI))*(1.-smooth(f,.63,1))+.06
   rows.push([y,x,r,u-r,u+r])
  }
  section(rows,{style:2,hairFreq:22,hair:1,mirror:side,segments:14,stride:6,uv(m,f,s,q){
   f[0]=1394-clamp(m.x*.57,-29,29);f[1]=clamp(m.y,48,243)
   s[0]=946+8*m.sx;s[1]=clamp(m.y,78,243)
   return .37*q
  }})
 }
 const g=new T.BufferGeometry()
 for(const [attr,values,n] of [['position',pos,3],['atlas',atlas,4],['blend',blend,4]])g.setAttribute(attr,new T.Float32BufferAttribute(values,n))
 g.setAttribute('detail',new T.Float32BufferAttribute(detail,4))
 g.setIndex(index);g.computeVertexNormals()
 // The two UV islands share their seam in 3D space, including the tangent normal.
 const normal=g.attributes.normal, pair=new T.Vector3(), other=new T.Vector3()
 for(const [a,b] of joins){
  pair.fromBufferAttribute(normal,a).add(other.fromBufferAttribute(normal,b)).normalize()
  normal.setXYZ(a,pair.x,pair.y,pair.z);normal.setXYZ(b,pair.x,pair.y,pair.z)
 }
 g.computeBoundingSphere()
 const hd=new T.TextureLoader().load(closeup)
 hd.anisotropy=4
 const mat=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:{faceMap:{value:hd},sheet:{value:texture},probe:{value:probe}}})
 const model=rig.attach(g,mat)
 body.rig=rig
 model.name='Xian'

 body.add(model)
 return body
}

export const vert=`
attribute float ao;
varying vec3 P,N,L,D;
varying float occ;
varying vec4 clip;
void main(){
  L=position;D=normal;occ=ao;
  P=(modelMatrix*vec4(position,1.)).xyz;
  N=normalize(mat3(modelMatrix)*normal);
  clip=projectionMatrix*viewMatrix*vec4(P,1.);
  gl_Position=clip;
}`
const shared=`
varying vec3 P,N,L,D;
varying float occ;
varying vec4 clip;
uniform float baking;
uniform sampler2D noiseMap,shadowTex;
uniform mat4 sunMatrix;
const vec3 sun=vec3(-.768,.559,.314);
float sat(float a){return clamp(a,0.,1.);}
float noise(vec2 st){return texture2D(noiseMap,st/512.).r;}
float fbm(vec2 q){return noise(q)*.48+noise(q*2.5)*.25+noise(q*5.4)*.16+noise(q*10.1)*.11;}
float windowLight(vec3 p){
  vec3 w=p+sun*((p.x+7.45)/.768);
  float s=.026+.004*max(0.,p.x+7.5);
  float h=abs(fract(w.z+.5)-.5),v=abs(fract((w.y-.33)/1.2+.5)-.5);
  float a=smoothstep(.03-s,.04+s,h)*smoothstep(.025-s,.03+s,v);
  a*=smoothstep(.16-s,.18+s,abs(mod(w.z,4.)-2.));
  a*=1.-smoothstep(7.33-s,7.43+s,w.y);
  vec3 t=p+sun*((8.-p.y)/.559);
  float b=1.-smoothstep(3.16-s,3.25+s,abs(t.x));
  b*=smoothstep(.14-s,.16+s,abs(mod(t.z,4.)-2.));
  b*=smoothstep(.03-s,.04+s,abs(fract(t.z+.5)-.5))*smoothstep(.025-s,.03+s,abs(fract(t.x/1.2+.5)-.5));
  return sat(a+b);
}
float sunlight(vec3 p){
  float f=windowLight(p);
  if(f<.002)return 0.;
  vec3 sc=(sunMatrix*vec4(p,1.)).xyz*.5+.5;
  float vis=0.;
  for(int i=0;i<12;i++){
   float a=float(i)*2.39996;
   vec2 dir=vec2(cos(a),sin(a))*sqrt(float(i)+.5)*.00044;
   vis+=smoothstep(-.0007,.0007,texture2D(shadowTex,sc.xy+dir).r-sc.z+.00045);
  }
  return f*vis/12.;
}
vec3 finish(vec3 col){
  col=mix(col,vec3(.88,.86,.85),smoothstep(6.,42.,length(cameraPosition-P))*.26);
  return max(vec3(.0),col);
}
`
export const architecture=shared+`
void main(){
 vec3 n=normalize(N);
 vec2 uv=P.xz;
 if(abs(n.y)<.5)uv=vec2(abs(n.x)>.5?P.z:P.x,P.y);
 float po=fbm(uv*1.8)-.5;
 vec3 c=vec3(.85,.834,.807);
 float ao=1.-.24*exp(-max(.0,P.y)*2.5)-.12*exp(-abs(7.5-abs(P.x))*2.7)-.15*exp(-abs(8.-P.y)*4.);
 float shade=.91+.12*n.y-.086*n.x+.043*n.z;
 c*=ao*shade*(1.+po*.086+(noise(uv*216.)-.5)*.046);
 c+=vec3(.35,.30,.236)*sunlight(P)*max(.0,dot(n,sun));
 if(occ>2.5)c*=.56;
 else if(occ>1.5)c=vec3(.88,1.01,1.17)*(1.+po*.03);
 else if(occ>.5){
  vec3 dir=normalize(P-cameraPosition);
  vec2 q=dir.zy/max(.2,abs(dir.x));
  q+=cameraPosition.zy*.019;
  float tree=fbm(q*9.)*.71+fbm(q*90.)*.29;
  float leaves=1.-smoothstep(.48,.55,tree+.34*q.y-.067);
  c=mix(vec3(.963,1.04,1.115),vec3(.68,.736,.574)+.54*po,leaves);
 }
 gl_FragColor=vec4(finish(c),1.);
}`
export const ground=shared+`
uniform sampler2D mirror,contact;
uniform vec3 footL,footR;
float footprint(vec3 foot){
 float h=max(foot.y-.22,0.);
 vec2 delta=(P.xz-foot.xz)/vec2(.124,.195);
 return (1.-exp(-dot(delta,delta)*1.04)*.69*exp(-h*6.5));
}
void main(){
 vec2 uv=P.xz;
 float f=fbm(uv*2.)-.5;
 float grit=noise(uv*220.)-.5;
 float detail=noise(uv*37.)-.5;
 vec2 seam=abs(fract(uv/3.96+.5)-.5)/max(fwidth(uv/3.96),vec2(.0001));
 float line=1.-smoothstep(.0,.96,min(seam.x,seam.y));
 float ao=texture2D(contact,vec2(P.x/15.+.5,(14.-P.z)/40.)).r;
 vec3 c=vec3(.702,.682,.662)*(.99+f*.15+detail*.042+grit*.07-.092*line);
 c*=1.-.24*exp(-abs(7.5-abs(P.x))*2.);
 c+=sunlight(P)*vec3(.33,.289,.223);
 if(baking<.5){
   vec2 st=clip.xy/clip.w*vec2(.5,-.5)+.5;
   vec2 skew=(texture2D(noiseMap,uv*.1).xy-.5)*.004;
   float d=length(cameraPosition-P);
   vec3 refl=textureLod(mirror,st+skew,1.9+min(1.6,d*.11)+f).rgb;
   float w=.21+.24*pow(1.-sat(cameraPosition.y/d),3.);
   c=mix(c,refl,w+detail*.027+grit*.035);
   vec2 anchor=.5*(footL.xz+footR.xz);
   float broad=exp(-dot(uv-anchor,uv-anchor)*3.8)*.19/(1.+max(.0,footL.y+footR.y-.45));
   ao*=footprint(footL)*footprint(footR)*(1.-broad);
 }
 gl_FragColor=vec4(finish(c*ao),1.);
}`
export const balloon=shared+`
uniform float kind;
uniform mat4 modelMatrix;
uniform samplerCube sky;
float square(float x){return x*x;}
float crease(vec3 q){
 vec2 u=q.xy;
 float t=abs(q.z);
 float thin=exp(-square((t-.012)*96.));
 float edge=exp(-square(t*46.));
 float ripple=(noise(48.*u+q.z*1.3)-.5)*.56+(noise(104.*u)-.5)*.26;
 float w=kind>3.5?1.:.18;
 return .0032*edge-.0019*thin+w*(.0037*ripple*exp(-square(t*6.7))+.00069*(noise(u*9.)-.5));
}
vec3 surface(vec3 n){
 vec3 a=dFdx(P),b=dFdy(P),x=cross(b,n),y=cross(n,a);
 float h=crease(L);
 float det=dot(a,x);
 return normalize(n-(x*dFdx(h)+y*dFdy(h))*length(mat3(modelMatrix)[0])/max(abs(det),.00000001)*sign(det));
}
void main(){
 vec3 v=normalize(cameraPosition-P);
 vec3 n=normalize(N);
 if(kind==.0||kind==2.||kind==4.)n=surface(n);
 vec3 r=reflect(-v,n);
 float nv=sat(dot(n,v));
 float edge=pow(1.-nv,3.);
 float lighting=sat(.49+.28*n.y-.19*n.x+.057*n.z);
 float sunlit=sunlight(P)*sat(dot(n,sun));
 float ao=occ*(1.-.64*exp(-max(P.y,0.)*5.8));
 vec3 c;
 float grain=texture2D(noiseMap,gl_FragCoord.xy/512.).g-.5;
 if(kind==3.){
  c=vec3(.98,.935,.867)*(.395+.44*lighting+sunlit*.19+grain*.2);
 }else{
  bool vinyl=kind==4.,silk=kind==1.;
  vec3 env;
  if(baking>.5)env=vec3(.61+.39*r.y+.25*pow(max(.0,-r.x),8.));
  else env=textureLod(sky,r,silk?5.55:(vinyl?3.62:2.63)).rgb;
  float softbox=smoothstep(.72,.995,dot(r,normalize(vec3(-.54,.86,.3))));
  float band=smoothstep(.76,.991,dot(r,normalize(vec3(.84,.26,.53))));
  float glint=pow(sat(dot(r,sun)),66.);
  if(vinyl){
    vec3 base=vec3(1.,.259,.027);
    c=base*(.53+lighting*.59)+vec3(.06,.049,.01)*sunlit;
    c+=vec3(.02,.055,.042)*lighting+(.09+.46*edge)*(env-.44);
    c+=vec3(1.,.924,.867)*(.46*softbox*softbox+.19*band*band+.16*glint+.25*edge+.18*smoothstep(.88,1.25,env.g));
    float gloss=pow(sat(dot(r,normalize(vec3(-.36,.75,.59)))),14.);
    float strip=pow(sat(dot(r,normalize(vec3(.83,.22,.48)))),18.);
    c+=vec3(.98,.92,.88)*(.46*gloss+.55*strip+.29*pow(sat(r.y),5.));
    // Tension ridges run from the weld towards the inflated faces.
    vec2 axis=normalize(D.xy+vec2(.001));
    vec2 weld=L.xy+axis*(.247*(1.-length(D.xy)));
    float comb=noise(weld*102.)-.5;
    float banding=1.-smoothstep(.065,.218,abs(L.z));
    float k=pow(abs(comb)*2.,4.)*banding;
    c+=k*sign(comb)*.26;
    c+=.018*grain;
  }else if(silk){
    c=vec3(.596,.491,.902)*(.46+.63*lighting)+.14*(env-.53)+.043;
    c+=.22*softbox+.18*band+.14*sunlit+.104*edge+grain*.132+.22*pow(sat(r.y),4.);
  }else{
    vec3 silver=vec3(1.,.99,.995),blue=vec3(.405,.851,1.);
    vec3 tint=kind==2.?blue:silver;
    vec3 chrome=mix(env,env*env, .58)*1.06-.065;
    chrome=mix(chrome,vec3(dot(chrome,vec3(.28,.56,.16))),.43);
    chrome*=.70+.30*smoothstep(-.41,-.08,r.y);
    chrome+=.048+.047*lighting;
    chrome+=.34*softbox+.18*band+.19*glint;
    chrome+=.14*smoothstep(.04,.64,r.y);
    c=max(vec3(.045),chrome)*mix(tint,vec3(1.),.41*edge+.60*smoothstep(.96,1.33,env.b));
    c+=.075*edge+grain*.013;
  }
  if(!silk){
    float seam=abs(L.z);
    c*=1.-.25*exp(-square(seam*169.))-.067*exp(-square((seam-.022)*234.));
    c+=.135*exp(-square((seam-.009)*210.));
  }
 }
 gl_FragColor=vec4(finish(c*ao),1.);
}`
export const strandVert=`
attribute float tone;
varying float lightness;
varying vec3 world;
void main(){
 vec3 n=normalize(mat3(modelMatrix)*normal);
 world=(modelMatrix*vec4(position,1.)).xyz;
 world.y=max(.001,world.y);
 float rim=pow(1.-abs(dot(n,normalize(cameraPosition-world))),3.);
 lightness=(.768+.195*n.y-.166*n.x+.194*rim)*tone;
 gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`
export const strands=`
varying float lightness;
varying vec3 world;
void main(){
 float l=lightness*(1.-.43*exp(-max(world.y,0.)*4.));
 gl_FragColor=vec4(vec3(1.,.959,.918)*l,1.);
}`

# Implicit inflated strokes. Coordinates in units of half a capital height.
import numpy as np, base64, struct
from skimage.measure import marching_cubes
from scipy.ndimage import gaussian_filter,map_coordinates
def fuse(a,b,k):
    return np.minimum(a,b)-np.maximum(k-np.abs(a-b),0)**2/(4*k)
def shape(c,x,y,z):
    z=z*(1.04 if c=='I' else 1.13)
    def line(a,b,p,q,r=.29):
        dx=p-a;dy=q-b
        t=np.clip(((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy),0,1)
        return np.sqrt((x-a-dx*t)**2+(y-b-dy*t)**2+z*z)-r
    if c=='A':
        a=fuse(line(-.683,-.747,-.073,.737,.252),line(.683,-.747,.073,.737,.252),.118)
        return fuse(a,line(-.52,-.432,.52,-.432,.179),.087)
    if c=='F':
        a=fuse(line(-.476,-.708,-.476,.708),line(-.476,.708,.505,.708,.284),.175)
        return fuse(a,line(-.47,.014,.394,.014,.247),.166)
    if c=='I':return line(0,-.655,0,.655,.355)
    if c=='M':
        a=fuse(line(-.704,-.71,-.611,.702,.275), line(-.611,.702,0,-.272,.265),.12)
        b=fuse(line(.704,-.71,.611,.702,.275), line(.611,.702,0,-.272,.265),.12)
        return fuse(a,b,.14)
    u=np.arctan2(y,x)
    u=np.where(u<0,u+2*np.pi,u)
    t=np.clip(u,.744,2*np.pi-.39)
    t=np.where(u<.12,2*np.pi-.39,t)
    a=np.sqrt((x-.664*np.cos(t))**2+(y-.727*np.sin(t))**2+z*z)-.267
    b=fuse(line(.63,-.367,.63,-.131,.246),line(.63,-.131,.14,-.131,.222),.16)
    return fuse(a,b,.16)
def gen(c,step):
    # Align folds symmetrically across the heat-sealed equator
    n=np.ceil(np.array([1.13,1.15,.445])/step).astype(int)
    xyz=np.ogrid[tuple(slice(-s,s+1) for s in n)]
    d=shape(c,*(v.astype('f')*step for v in xyz))
    d=gaussian_filter(d,.042/step)
    pts,tri,_,_=marching_cubes(d,0,allow_degenerate=False)
    p=(pts-n)*step
    norm=np.stack([map_coordinates(g,pts.T,order=1) for g in np.gradient(d)],axis=1)
    norm/=np.linalg.norm(norm,axis=1,keepdims=True)
    ao=np.ones(len(p))
    for dist,factor in [(.13,.28),(.32,.24),(.66,.17)]:
        dt=shape(c,*(p+norm*dist).T)
        ao-=np.maximum(1-dt/dist,0)*factor
    if np.cross(p[tri[0,1]]-p[tri[0,0]],p[tri[0,2]]-p[tri[0,0]])@norm[tri[0,0]]<0:tri=tri[:,::-1]
    print(c,len(p),len(tri))
    assert len(p)<65536
    return struct.pack('<II',len(p),tri.size)+np.round(np.column_stack((p,norm,ao))*27000).astype('<i2').tobytes()+tri.astype('<u2').tobytes()
data=b''.join(gen(c,h) for c in 'FIGMA' for h in [.019 if c!='M' else .031,.057])
open('models.js','w').write('export default "'+base64.b64encode(data).decode()+'"')

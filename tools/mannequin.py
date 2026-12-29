"""Build the original, clothed sports-form mesh in metres.

Run with Python, NumPy, SciPy and scikit-image. Outputs plain glTF geometry
with a single material. Procedural fabric and strain overlays live in the demo.
"""
from pathlib import Path
import json
import struct
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.sparse import csr_matrix
from skimage.measure import marching_cubes

OUTPUT=Path(__file__).resolve().parents[1] / 'assets' / 'form.glb'


def blend(a,b,k):
    h=np.clip(.5+.5*(b-a)/k,0,1)
    return b+(a-b)*h-k*h*(1-h)


def form(x,y,z):
    # Cross sections of a sport dress form, with capped sleeve heads.
    a=abs(x)
    profile=np.array([
        [-.41,.191,.125,-.018],[-.355,.174,.116,-.014],
        [-.302,.145,.105,-.009],[-.23,.121,.097,-.003],
        [-.185,.121,.096,-.003],[-.133,.130,.102,-.008],
        [-.072,.144,.109,-.009],[-.010,.151,.116,-.011],
        [ .049,.162,.120,-.016],[.100,.181,.115,-.020],
        [ .130,.175,.102,-.021],[.152,.150,.090,-.023],
        [ .167,.108,.075,-.026],[.180,.075,.061,-.025],
        [ .208,.056,.055,-.018],[.253,.053,.052,-.005],
        [ .300,.056,.052,.014]
    ])
    w,d,cz=PchipInterpolator(profile[:,0],profile[:,1:],axis=0)(y.ravel()).T
    w,d,cz=[b[None,:,None] for b in (w,d,cz)]
    # Seams converge toward the waist. The front has a broad fabric bridge.
    shape=2.18
    cross=((a/w)**shape+(abs(z-cz)/d)**shape)**(1/shape)-1
    body=cross*d
    chest_z=.077+.011*np.tanh((.046-a)/.045)
    bend=(y+.008-.12*(a-.081))
    dome=(((a-.076)/.088)**2+(bend/.098)**2+
           ((z-chest_z+.13*bend)/.103)**2)**.5
    breast=(dome-1)*.096
    bridge=(((a/.144)**2+((y+.007)/.092)**2+((z-.084+.15*y)/.076)**2)**.5-1)*.083
    body=blend(body,blend(breast,bridge,.018),.042)
    # Sculpted clavicle above the garment and a narrow waist transition.
    body+=.0031*np.exp(-((y-.126-.021*np.sin(a*14))/.012)**2-((a-.066)/.06)**2)*np.clip(z/.05,0,1)
    body-=.0024*np.exp(-((y+.19)/.07)**2-((a-.035)/.019)**2)*np.clip(z/.06,0,1)
    body+=.0026*np.exp(-((y+.099)/.009)**2)*np.clip(z/.064,0,1)
    # Rounded sleeve caps and outward-facing cut planes.
    rx=(a-.164)*.96+(y-.112)*.28
    ry=-(a-.164)*.28+(y-.112)*.96
    arm=(((rx/.056)**2+((ry+.025)/.100)**2+((z+.015)/.070)**2)**.5-1)*.066
    arm=-blend(-arm,ry+.113,.004)
    body=blend(body,arm,.023)
    body=-blend(-body,.244-y,.005)
    body=-blend(-body,y+.336,.006)
    return body


def smooth_mesh(v,f,passes=4):
    a=f.reshape(-1)
    b=f[:,[1,2,0]].reshape(-1)
    adj=csr_matrix((np.ones(len(a)),(a,b)),(len(v),len(v)))
    adj=adj+adj.T
    norm=np.asarray(adj.sum(1))
    for _ in range(passes):
        v+=.47*((adj@v)/norm-v)
    return v


def write(v,f,path):
    # Preserve outward orientation across scikit-image versions.
    a,b,c=v[f[:,0]],v[f[:,1]],v[f[:,2]]
    if np.sum(np.cross(b-a,c-a)*a)<0:
        f=f[:,[0,2,1]]
    n=np.zeros_like(v)
    face=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]])
    for k in range(3):
        np.add.at(n,f[:,k],face)
    n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
    # Verify watertightness of the base mesh.
    ids=np.stack([f,f[:,[1,2,0]]],axis=2).reshape(-1,2)
    _,freq=np.unique(np.sort(ids,axis=1),axis=0,return_counts=True)
    assert np.all(freq==2)
    j={'asset':{'version':'2.0','generator':'Yuzu SoftMotion / sport form'},
       'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'name':'Motion form','mesh':0}],
       'meshes':[{'primitives':[{'attributes':{'POSITION':0,'NORMAL':1},'indices':2,'material':0}]}],
       'materials':[{'name':'Performance knit','pbrMetallicRoughness':{
         'baseColorFactor':[.048,.12,.65,1],'metallicFactor':0,'roughnessFactor':.68}}],
       'bufferViews':[],'accessors':[]}
    blob=bytearray()
    for data,dtype,kind,component in [(v,'<f4','VEC3',5126),(n,'<f4','VEC3',5126),
                                       (f.flatten(),'<u4','SCALAR',5125)]:
        part=np.array(data,dtype=dtype).tobytes()
        j['accessors'].append({'bufferView':len(j['bufferViews']),'componentType':component,
                               'count':len(data),'type':kind})
        j['bufferViews'].append({'buffer':0,'byteOffset':len(blob),'byteLength':len(part),
                                 'target':34963 if kind=='SCALAR' else 34962})
        blob+=part
    for key,fn in [('min',np.min),('max',np.max)]: j['accessors'][0][key]=fn(v.astype('float32'),axis=0).tolist()
    j['buffers']=[{'byteLength':len(blob)}]
    h=json.dumps(j,separators=(',',':')).encode()
    h+=b' '*(-len(h)%4)
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(h)+len(blob),len(h),b'JSON')+h+
                     struct.pack('<I4s',len(blob),b'BIN\x00')+blob)


if __name__=='__main__':
    step=.004
    low=np.array([-.28,-.38,-.20])
    x,y,z=np.ogrid[-.28:.281:step,-.38:.28:step,-.20:.23:step]
    volume=form(x,y,z)
    v,f,*_=marching_cubes(volume,level=0,spacing=(step,)*3,allow_degenerate=False)
    v=smooth_mesh(v.astype('float64')+low,f)
    write(v,f,OUTPUT)
    print(len(v),'vertices,',len(f),'triangles,',OUTPUT.stat().st_size,'bytes')

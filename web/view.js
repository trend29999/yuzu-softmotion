import {Scene,Mesh,Quaternion,Euler,WebGLRenderer,PerspectiveCamera,Vector2,Vector3,Raycaster,BufferGeometry,BufferAttribute} from 'three'
import {makeFabric} from './material.js'
import {fitForm} from './form.js'
import {surface} from './surface.js'

export function loadForm(bin){
  // Read the single indexed primitive emitted by tools/mannequin.py.
  const dv=new DataView(bin)
  if(dv.getUint32(0,true)!==0x46546c67)throw Error('Invalid form')
  const length=dv.getUint32(12,true),start=28+length
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(bin,20,length)))
  const g=new BufferGeometry()
  for(const [i,name] of ['position','normal','index'].entries()){
    const a=doc.accessors[i],offset=doc.bufferViews[a.bufferView].byteOffset
    if(i===2)g.setIndex(new BufferAttribute(new Uint32Array(bin,start+offset,a.count),1))
    else g.setAttribute(name,new BufferAttribute(new Float32Array(bin,start+offset,3*a.count),3))
  }
  return g
}

export function createView(canvas,geometryData){
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'high-performance'})
  if(!gl)return createMap(canvas)
  const renderer=new WebGLRenderer({canvas,context:gl,alpha:true,antialias:true})
  renderer.setClearColor(0,0)
  const scene=new Scene(),fabric=makeFabric(),form=new Mesh(loadForm(geometryData),fabric.material)
  scene.add(form)
  const geo=form.geometry,mesh=geo.attributes.position
  const baseline=mesh,displaced=new Float32Array(mesh.array.length)
  form.frustumCulled=false
  const pickGeometry=new BufferGeometry()
  pickGeometry.setIndex(geo.index)
  pickGeometry.setAttribute('position',mesh.clone())
  const pickMesh=new Mesh(pickGeometry,fabric.material)
  let activeFields=null,current=null,viewKey=''
  const guide=new Quaternion()
  const camera=new PerspectiveCamera(27,1,.08,6)
  const cast=new Raycaster(),ndc=new Vector2()
  let width=0,height=0,yaw=.35,pitch=.035,zoom=1
  const target=new Vector3(0,-.036,0)
  function orbit(){
    const compact=width<540
    const radius=(compact?1.76:1.64)*Math.max(1,.78/camera.aspect)/zoom
    camera.position.set(radius*Math.sin(yaw)*Math.cos(pitch),radius*Math.sin(pitch),
                         radius*Math.cos(yaw)*Math.cos(pitch)).applyQuaternion(guide).add(target)
    camera.up.set(0,1,0).applyQuaternion(guide)
    camera.lookAt(target)
    camera.updateMatrixWorld()
  }
  function resize(){
    width=canvas.clientWidth
    height=canvas.clientHeight
    if(!width||!height)return
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.8,1750/Math.max(width,height)))
    renderer.setSize(width,height,false)
    camera.aspect=width/height
    camera.updateProjectionMatrix()
    orbit()
  }
  function hit(x,y){
    ndc.set(2*x/width-1,1-2*y/height)
    cast.setFromCamera(ndc,camera)
    if(!current)return null
    const pick=pickGeometry.attributes.position
    if(activeFields)surface(baseline.array,baseline.array,activeFields,displaced)
    else displaced.set(baseline.array)
    fitForm(displaced,pick.array,current.forms,current.stance,current.supportSide)
    pickGeometry.computeBoundingSphere()
    pickMesh.matrixWorld.copy(form.matrixWorld)
    const first=cast.intersectObject(pickMesh,false)[0]
    if(!first)return null
    // Barycentric coordinates map the animated triangle back to its rest UV.
    const {a,b,c}=first.face,w=first.barycoord
    const at=i=>new Vector3().fromBufferAttribute(baseline,i)
    const p=at(a).multiplyScalar(w.x).addScaledVector(at(b),w.y).addScaledVector(at(c),w.z)
    const inv=form.quaternion.clone().invert().multiply(camera.quaternion)
    const right=new Vector3(1,0,0).applyQuaternion(inv)
    const up=new Vector3(0,1,0).applyQuaternion(inv)
    if(p.z<.070||Math.abs(p.x)>.17||p.y<-.108||p.y>.109)return null
    const side=Number(p.x>0)
    return {side,point:p,right,up,u:Math.min(.68,Math.max(-.68,(Math.abs(p.x)-.086)/.095)),
      v:Math.min(.68,Math.max(-.68,(p.y+.005)/.117))}
  }
  resize()
  return {
    resize, hit, map:false,
    rotate(dx,dy){
      yaw-=dx
      pitch=Math.max(-.88,Math.min(.88,pitch+dy))
      orbit()
    },
    zoom(delta){zoom=Math.max(.77,Math.min(1.48,zoom*delta));orbit()},
    reset(){yaw=.35;pitch=.035;zoom=1;orbit()},
    draw(motion,mode,enabled,spot){
      const st=motion.stance
      current=motion
      const orbitKey=st.slice(0,3).join('/')
      if(orbitKey!==viewKey){
        viewKey=orbitKey
        const rad=Math.PI/180
        guide.setFromEuler(new Euler(st[0]*rad*.64,st[2]*rad*.29,0,'YXZ'))
        target.set(0,-.036,0).applyEuler(new Euler(st[0]*rad,st[2]*rad,st[1]*rad,'YXZ'))
        orbit()
      }
      activeFields=enabled?motion.fields:null
      form.quaternion.copy(motion.rot)
      form.position.copy(motion.pos)
      fabric.update(motion,mode,enabled,spot)
      renderer.render(scene,camera)
    }
  }
}

// A quantitative fallback for browsers without WebGL2. It still runs both
// streams and supports the same local press/drag inputs.
function createMap(canvas){
  const ctx=canvas.getContext('2d')
  let w,h,size
  function resize(){
    const ratio=Math.min(window.devicePixelRatio||1,2)
    w=canvas.clientWidth
    h=canvas.clientHeight
    canvas.width=w*ratio
    canvas.height=h*ratio
    ctx.setTransform(ratio,0,0,ratio,0,0)
    size=Math.min(w*.43,h*.60)
  }
  function hit(x,y){
    const side=Number(x>w/2),d=side*2-1
    const u=2*((x-w/2)*d/size-.53),v=(h/2-y)*2/size
    return Math.max(Math.abs(u),Math.abs(v))<=1?{side,u,v}:null
  }
  function draw(motion,mode,enabled){
    ctx.clearRect(0,0,w,h)
    for(let side=0;side<2;side++){
      const field=motion.fields[side],s=2*side-1
      for(let y=0;y<9;y++)for(let x=0;x<9;x++){
        const j=3*(9*y+x),f=enabled ? .0017 : 0
        const r=enabled?Math.hypot(field[j],field[j+1],field[j+2]):0
        ctx.beginPath()
        ctx.arc(w/2+s*size*(.13+x/10+f*field[j]),h/2-size*(-.4+y/10+f*field[j+1]),size*.039,0,Math.PI*2)
        ctx.fillStyle='hsl('+Math.max(18,228-r*6)+' 73% 49%)'
        ctx.fill()
      }
    }
  }
  resize()
  const ignore=()=>{}
  return {resize,hit,draw,map:true,rotate:ignore,reset:ignore,zoom:ignore}
}

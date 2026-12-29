// Signed local-volume and area checks at selected pose and pressure frames.
// These finite samples cannot detect every possible self-intersection.
import {readFileSync} from 'node:fs'
import {loadForm} from '../web/view.js'
import {PROFILES,ASYMMETRIC,POSES,fitForm} from '../web/form.js'
import {surface} from '../web/surface.js'
import {Motion} from '../web/motion.js'
import {SoftMotion} from '../web/softmotion.js'

const bytes=name=>{
  const b=readFileSync(name)
  return b.buffer.slice(b.byteOffset,b.byteOffset+b.length)
}
const net=new SoftMotion(bytes(process.argv[2]||'model.safetensors'))
const g=loadForm(bytes('assets/form.glb')),bind=g.attributes.position.array
const triangle=g.index.array,base=Float64Array.from(bind)
const shifted=base.map((v,i)=>v+.00003*g.attributes.normal.array[i])
const shape=base.slice(),shapeN=base.slice(),mobile=base.slice(),mobileN=base.slice()
const summary={vertices:base.length/3,triangles:triangle.length/3,samples:0,collapsed:0,reversed:0,
  minimum_area_ratio:1,minimum_signed_volume_ratio:1}
const rest=new Float64Array(triangle.length/3),area=rest.slice()
function inspect(p,n,initial=false){
  let tiny=0,negative=0,min=1,vol=1,at
  for(let j=0;j<triangle.length;j+=3){
    const a=3*triangle[j],b=3*triangle[j+1],c=3*triangle[j+2]
    const ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2]
    const vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2]
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx
    const signed=nx*(n[a]-p[a])+ny*(n[a+1]-p[a+1])+nz*(n[a+2]-p[a+2])
    const size=nx*nx+ny*ny+nz*nz
    if(initial){rest[j/3]=signed;area[j/3]=size;continue}
    const ratio=signed/rest[j/3],squared=size/area[j/3]
    if(!Number.isFinite(ratio+squared))throw Error('Degenerate geometry')
    if(squared<.0001)tiny++
    if(ratio<=0)negative++
    if(ratio<vol){vol=ratio;at=a}
    min=Math.min(min,squared)
  }
  return {tiny,negative,min:Math.sqrt(min),vol,at}
}
inspect(base,shifted,true)
const groups={...Object.fromEntries(Object.entries(PROFILES).map(([k,v])=>[k,[v,v]])),uneven:ASYMMETRIC}
if(process.argv.includes('--corners')){
  for(let n=0;n<64;n++){
    const s=Array.from({length:6},(_,j)=>n&(1<<j)?1:-1)
    groups['corner'+n]=[s,s.map(v=>-v)]
  }
}
for(const [profile,forms] of Object.entries(groups)){
  const fixed=process.argv.includes('--static')
  const list=profile.startsWith('corner')?['compress','reach']:Object.keys(POSES)
  for(const name of list){
    const stance=POSES[name]
    const m=new Motion(net,'rest')
    m.setForms(forms)
    m.setStance(stance)
    const support=profile.startsWith('corner')?(+profile.slice(6)%2):.38
    const soft=profile.startsWith('corner')?1:.54
    for(let i=0;i<135;i++){
      if(i===72)m.impulse=55
      if(fixed){
        if(i!==71)continue
        m.stance=stance
        m.supportSide=[support,support]
      }else{
        m.advance(soft,support)
        if(![24,71,100,131].includes(i))continue
      }
      surface(base,base,m.fields,shape)
      surface(shifted,shifted,m.fields,shapeN)
      fitForm(shape,mobile,forms,m.stance,m.supportSide)
      fitForm(shapeN,mobileN,forms,m.stance,m.supportSide)
      const {tiny,negative,min,vol,at}=inspect(mobile,mobileN)
      summary.samples++
      summary.collapsed+=tiny
      summary.reversed+=negative
      if(negative&&process.argv.includes('--verbose'))console.log(profile,name,i,negative,vol.toFixed(2),[...base.slice(at,at+3)].map(x=>Math.round(x*1e3)))
      summary.minimum_area_ratio=Math.min(summary.minimum_area_ratio,min)
      if(vol<summary.minimum_signed_volume_ratio){
        summary.minimum_signed_volume_ratio=vol
        summary.worst={profile,pose:name,frame:i,rest_position:[...base.slice(at,at+3)]}
      }
    }
  }
}
console.log(JSON.stringify(summary,null,2))
if(summary.reversed||summary.collapsed)process.exitCode=1

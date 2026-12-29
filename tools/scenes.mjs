// Feed the actual interactive motion controller to the synthetic reference.
// Binary traces stay in a temporary directory created by tools.poses.
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {PROFILES,POSES,ASYMMETRIC} from '../web/form.js'
import {Motion} from '../web/motion.js'
import {SoftMotion} from '../web/softmotion.js'

const folder=process.argv[2]
const bytes=readFileSync('model.safetensors')
const net=new SoftMotion(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length))
const shapes={...Object.fromEntries(Object.entries(PROFILES).map(([k,v])=>[k,[v,v]])),uneven:ASYMMETRIC}
const cases=[]
for(const [name,forms] of Object.entries(shapes)){
  for(const [pose,values] of Object.entries(POSES)){
    cases.push({name,pose,values,forms,softness:[.54,.54],support:[.38,.38]})
  }
}
let seed=5705119
function rng(){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0
  return seed/4294967296
}
const signed=()=>2*rng()-1
for(let i=0;i<128;i++){
  const values=[90*signed(),100*signed(),55*signed(),rng(),rng(),rng()]
  const forms=[0,1].map(()=>Array.from({length:6},signed))
  cases.push({name:'manual',pose:'manual',forms,values,softness:[rng(),rng()],support:[rng(),rng()]})
}
const frames=384,rows=cases.length*2*frames
const x=new Float32Array(rows*22)
const y=new Float32Array(rows*243)
for(const [i,c] of cases.entries()){
  const m=new Motion(net,'rest')
  m.setForms(c.forms)
  m.setStance(c.values)
  for(let t=0;t<frames;t++){
    if(t===100)m.impulse=55
    if(t===186)m.setStance(POSES.upright)
    m.advance(c.softness,c.support)
    for(let side=0;side<2;side++){
      const row=(i*2+side)*frames+t
      x.set(m.drives[side],row*22)
      y.set(m.fields[side],row*243)
    }
  }
}
writeFileSync(join(folder,'cases.json'),JSON.stringify({cases,frames}))
writeFileSync(join(folder,'x.bin'),x)
writeFileSync(join(folder,'y.bin'),y)

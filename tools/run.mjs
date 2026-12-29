// Usage from the repository root: node tools/run.mjs
import {readFile} from 'node:fs/promises'
import {SoftMotion,STUDIO_REST} from '../web/softmotion.js'
import {pool} from '../web/hybrid.js'

const bytes=await readFile(new URL('../studio/yuzu-softmotion-studio.safetensors',import.meta.url))
const domain=JSON.parse(await readFile(new URL('../studio/studio-domain.json',import.meta.url)))
const model=new SoftMotion(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),domain)
for(const [condition,water,bearing] of [['Dry',0,0],['Immersed',1,0],['Braced',0,1]]){
  const stream=model.stream(), frame=Float32Array.from(STUDIO_REST)
  frame[22]=water
  frame[23]=bearing
  stream.equilibrium(frame,true)
  let peak=0
  for(let i=0;i<240;i++){
    frame[1]=-14*Math.exp(-(((i-60)/4)**2))
    const xyz=pool(stream.step(frame),1)
    peak=Math.max(peak,1000*xyz.length())
  }
  console.log(condition, '· peak pooled displacement', peak.toFixed(3), 'mm')
}

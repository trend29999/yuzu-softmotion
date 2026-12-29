import {performance} from 'node:perf_hooks'
import {readFileSync} from 'node:fs'
import {cpus} from 'node:os'
import {SoftMotion} from '../web/softmotion.js'
const data=readFileSync(new URL('../studio/yuzu-softmotion-studio.safetensors',import.meta.url))
const domain=JSON.parse(readFileSync(new URL('../studio/studio-domain.json',import.meta.url)))
const net=new SoftMotion(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),domain)
const frames=JSON.parse(readFileSync(new URL('../reports/studio-fixture.json',import.meta.url))).inputs
const a=net.stream(), b=net.stream(), times=[]
let check=0
for(let i=0;i<6600;i++){
  const x=frames[i%frames.length], y=frames[(i+84)%frames.length]
  const start=performance.now()
  const l=a.step(x),r=b.step(y)
  if(i>=600)times.push(performance.now()-start)
  check+=l[120]+r[122]
}
if(!Number.isFinite(check)||!check)throw Error('Invalid output')
times.sort((a,b)=>a-b)
const q=p=>+times[Math.floor(p*times.length)].toFixed(5)
console.log(JSON.stringify({checkpoint:'Yuzu SoftMotion 2.1',cpu:cpus()[0].model,runtime:process.version,streams:2,
  warmup:600,samples:times.length,median_ms:q(.5),p95_ms:q(.95),p99_ms:q(.99),
  scope:'Two streaming inference calls, including features and decoding. No rendering.'},null,2))

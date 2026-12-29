import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {Vector3} from 'three'
import {SoftMotion, STUDIO_REST, HISTORY} from '../web/softmotion.js'
import {AdaptiveSpring,projectPair,pool} from '../web/hybrid.js'
import {Motion} from '../web/motion.js'

const read=file=>readFileSync(new URL('../'+file,import.meta.url))
const json=file=>JSON.parse(read(file))
const bytes=read('studio/yuzu-softmotion-studio.safetensors')
const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length)
const domain=json('studio/studio-domain.json')
const net=new SoftMotion(buffer,domain)

test('2.1 release checksum, input count and domain',()=>{
  const config=json('studio/config.json')
  assert.equal(config.bytes,bytes.length)
  assert.equal(config.receptive_field_frames,HISTORY)
  assert.equal(config.input.channels.length,24)
  assert.deepEqual(config.input.rest, STUDIO_REST)
  assert.equal(config.sha256,json('reports/studio-benchmark.json').checkpoint_sha256)
  assert.equal(createHash('sha256').update(bytes).digest('hex'),json('reports/studio-benchmark.json').checkpoint_sha256)
  assert.throws(()=>new SoftMotion(buffer))
  assert.throws(()=>new SoftMotion(buffer,{...domain,low:domain.high}))
  assert.throws(()=>net.stream().step(new Float32Array(22)))
  assert.throws(()=>net.stream().step([...STUDIO_REST.slice(0,23),NaN]))
  assert(net.stream().step(STUDIO_REST).every(x=>x===0))
})

test('browser and PyTorch agree at extended shape, water and changing load',()=>{
  const {inputs,fields}=json('reports/studio-fixture.json')
  const stream=net.stream()
  let max=0,count=0
  for(const [i,frame] of inputs.entries()){
    const y=stream.step(frame)
    if(fields[i])for(let j=0;j<243;j++){
      max=Math.max(max,Math.abs(y[j]-fields[i][j]))
      count++
    }
  }
  console.log('Studio parity',count,'values, max absolute error',max,'mm')
  assert.equal(count,9*243)
  assert(max<.001)
})

test('equilibrium queries preserve time and priming replaces a full static history',()=>{
  const a=net.stream(),b=net.stream()
  const x=[...STUDIO_REST]
  x[10]=1.65;x[15]=-1.4;x[17]=.4;x[22]=.26;x[23]=.5
  for(let i=0;i<HISTORY;i++)a.step(x)
  assert.deepEqual(a.output,b.equilibrium(x,true))
  assert.equal(b.time,0)
  for(let i=0;i<200;i++){
    x[0]=Math.sin(i*.14)*12
    b.equilibrium(STUDIO_REST)
    assert.deepEqual(a.step(x),b.step(x))
  }
})

test('same frame replay lets a visitor compare conditions while paused',()=>{
  const m=new Motion(net)
  for(let i=0;i<365;i++)m.advance(.58,.26)
  const y=m.fields[0].slice()
  for(const load of ['hybrid','water','bearing']){
    m.setLoad(load)
    assert(m.fields[0].every(Number.isFinite))
    assert.notDeepEqual(m.fields[0],y)
    assert.equal(m.tick,365)
  }
  m.setLoad('dry')
  assert.deepEqual(m.fields[0],y)
  assert.throws(()=>m.setLoad('invalid'))
})

test('hybrid skips direct contact, fades steady bias and stays within its 2 mm cap',()=>{
  const blend=new AdaptiveSpring(), ref=new Vector3(), raw=new Vector3(.01,.01,0)
  for(let i=0;i<180;i++){
    ref.y=Math.sin(i*.3)*.04
    const v=blend.apply(raw.clone(),ref,{run:true})
    assert(v.distanceTo(raw)<=.002000001)
    assert(v.length()<=Math.max(raw.length(),ref.length())+1e-9)
    assert(v.distanceTo(blend.apply(raw.clone(),ref,{dt:0}))<1e-9)
  }
  for(let i=0;i<380;i++)blend.apply(raw.clone(),ref)
  assert(blend.delta.length()<1e-8)
  assert.deepEqual(blend.apply(raw.clone(),ref,{bypass:true}),raw)
  assert.equal(blend.gain,0)
  const pooled=pool(new Float32Array(243).fill(20),-1)
  assert(pooled.distanceTo(new Vector3(-.02,.02,.02))<1e-10)
})

test('projection respects slack, lowers added stretch and separates loaded witnesses',()=>{
  const left=new Vector3(.03,0,0),right=new Vector3(),normal=new Vector3(1,0,0)
  const edge={rest:new Vector3(.05,0,0),l:1,r:0,max:.09}
  projectPair(left,right,{normal,edges:[edge]})
  assert.equal(left.x,.03)
  edge.max=.06
  projectPair(left,right,{normal,edges:[edge]})
  assert(left.x<.011)
  left.x=-.009;right.x=.009
  const d=projectPair(left,right,{normal,pairs:[{rest:new Vector3(.01,0,0),l:1,r:1}]})
  assert(d>0 && d<=.08)
  assert(left.x-right.x+.01>.0015)
})

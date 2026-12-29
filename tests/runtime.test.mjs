import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {SoftMotion,HZ,HISTORY,REST,OUTPUTS,sample} from '../web/softmotion.js'
import {Motion,PLOT_FRAMES} from '../web/motion.js'
import {PROFILES,POSES,ASYMMETRIC} from '../web/form.js'
import {parseProfile,scenePreset} from '../web/controls.js'

const bytes=readFileSync(new URL('../model.safetensors',import.meta.url))
const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length)
const fixture=JSON.parse(readFileSync(new URL('../reports/fixture.json',import.meta.url)))
const net=new SoftMotion(buffer)

test('published configuration matches the streaming runtime',()=>{
  const config=JSON.parse(readFileSync(new URL('../config.json',import.meta.url)))
  assert.equal(config.sample_rate_hz,HZ)
  assert.equal(config.receptive_field_frames,HISTORY)
  assert.deepEqual(config.input.rest,REST)
  assert.equal(config.output.shape.slice(2).reduce((a,b)=>a*b,1),OUTPUTS)
  assert.equal(config.hidden_width,net.weights.width)
  assert.equal(config.spatial_modes,net.weights.modes)
})

test('full fields match the Python reference, including release and wraparound',()=>{
  const stream=net.stream()
  let max=0,checked=0
  for(const clip of [fixture,...fixture.extra]){
    stream.reset()
    clip.drives.forEach((frame,i)=>{
      const f=stream.step(frame)
      const truth=clip.fields[i]
      if(truth)for(let k=0;k<f.length;k++){
        max=Math.max(max,Math.abs(f[k]-truth[k]))
        checked++
      }
    })
  }
  console.log('Float32 parity:',checked,'components, max abs error',max,'mm')
  assert.equal(checked,243*13*8)
  assert(max<.001)
})

test('rest is exact, streams are independent and a reset clears every state',()=>{
  const a=net.stream(), b=net.stream()
  for(const frame of fixture.drives.slice(0,115)){
    a.step(frame)
    assert(b.step(REST).every(x=>x===0))
  }
  assert(Math.max(...a.output.map(Math.abs))>1)
  for(let i=0;i<HISTORY;i++)a.step(REST)
  assert(a.output.every(x=>x===0))
  a.step(fixture.drives[70])
  a.reset()
  assert(a.step(REST).every(x=>x===0))
})

test('inputs are bounded and invalid values fail before history is changed',()=>{
  const a=net.stream(), b=net.stream()
  assert.throws(()=>a.step([]))
  assert.throws(()=>a.step(REST.map(()=>NaN)))
  assert.throws(()=>new SoftMotion(buffer.slice(0,57)))
  assert.deepEqual(a.step([2000,-18,0,0,0,0,0,0,2,8]),b.step([18,-18,0,0,0,0,0,0,1,1,...Array(12).fill(0)]))
})

test('a pinned rim surrounds the 9x9 field',()=>{
  const f=new Float32Array(243).fill(1)
  assert.deepEqual([...sample(f,-2,.12)],[0,0,0])
  assert.deepEqual([...sample(f,.86,1)],[0,0,0])
  assert.deepEqual([...sample(f,.9,0)],[.5,.5,.5])
  assert.deepEqual([...sample(f,0,.1)],[1,1,1])
})

test('interactive actions and rapid switches stay finite at the control limits',()=>{
  const m=new Motion(net)
  let peak=0
  for(const softness of [0,1])for(const support of [0,1]){
    for(const name of m.actions){
      m.choose(name)
      for(let t=0;t<200;t++){
        if(t===62)m.impulse=55
        m.advance(softness,support)
        for(const f of m.fields)for(let i=0;i<f.length;i+=3)
          peak=Math.max(peak,Math.hypot(f[i],f[i+1],f[i+2]))
      }
    }
  }
  console.log('Peak field over motion + pressure stress suite:',peak,'mm')
  assert(peak>10&&peak<120)
})

test('a long side hold is stationary and has opposite signed outward offsets',()=>{
  const m=new Motion(net,'rest')
  m.setForms(ASYMMETRIC)
  m.setStance(POSES.side)
  for(let i=0;i<275;i++)m.advance(.54,.38)
  const snapshot=m.fields.map(a=>a.slice())
  assert(snapshot[0][120]<-3 && snapshot[1][120]>3)
  for(let i=0;i<1800;i++)m.advance(.54,.38)
  assert.deepEqual(m.fields,snapshot)
  m.setStance(POSES.upright)
  for(let i=0;i<210;i++)m.advance(.54,.38)
  assert(m.fields.every(f=>f.every(v=>v===0)))
})

test('profile switching replays the history of the new shape',()=>{
  const a=new Motion(net),b=new Motion(net)
  const subjects=[PROFILES.compact,PROFILES.low]
  b.setForms(subjects)
  for(let i=0;i<186;i++){a.advance(.52,.33);b.advance(.52,.33)}
  a.setForms(subjects)
  assert.deepEqual(a.fields,b.fields)
  const payload={format:'Yuzu-SoftMotion-2',right:subjects[0],left:subjects[1]}
  assert.deepEqual(parseProfile(payload),subjects)
  assert.throws(()=>parseProfile({...payload,left:[0,0,0,0,0,4]}))
  assert.throws(()=>parseProfile({...payload,left:[NaN,0,0,0,0,0]}))
})

test('independent material settings change the side that receives them',()=>{
  const a=new Motion(net,'rest'),b=new Motion(net,'rest')
  a.setStance(POSES.supine)
  b.setStance(POSES.supine)
  for(let i=0;i<210;i++){
    a.advance(.54,.38)
    b.advance([.54,.94],[.38,.07])
  }
  assert.deepEqual(a.fields[0],b.fields[0])
  assert(Math.abs(a.fields[1][122]-b.fields[1][122])>1)
})

test('shape replay reconstructs the full plot after wraparound without advancing time',()=>{
  const a=new Motion(net),b=new Motion(net),history=[]
  b.setForms(ASYMMETRIC)
  for(let i=0;i<428;i++){
    for(const m of [a,b]){
      if(i===197)m.setStance(POSES.reach)
      if(i===286)m.impulse=55
      m.advance([.25,.85],[.33,.52])
    }
    history.push(b.fields.map(f=>f.slice()))
  }
  const before=[a.clock,a.tick]
  let checked=0
  a.setForms(ASYMMETRIC,true,(side,age,f)=>{
    assert.deepEqual(f,history.at(-age)[side])
    checked++
  })
  assert.equal(checked,2*PLOT_FRAMES)
  assert.deepEqual(before,[a.clock,a.tick])
  a.advance(.37,.25);b.advance(.37,.25)
  assert.deepEqual(a.fields,b.fields)
})

test('direct examples select named profiles and ignore unsupported parameters',()=>{
  assert.deepEqual(scenePreset('?shape=close&pose=side&view=map'),{
    shape:'close',pose:'side',action:'rest',axis:0,mode:2,panel:'posing'})
  assert.equal(scenePreset('?pose=supine').axis,2)
  assert.equal(scenePreset('?shape=uneven&pose=reach&motion=jump').action,'jump')
  assert.deepEqual(scenePreset('?shape=constructor&pose=custom&view=bad&panel=foo&motion=bar'),scenePreset(''))
})

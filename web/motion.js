// Rigid motion is authored here. The optional blend acts on a copy of the field.
import {Euler,Quaternion,Vector3} from 'three'
import {FormBlend} from './hybrid.js'
import {HZ,HISTORY} from './softmotion.js'
import {PROFILES,POSES} from './form.js'

const pi=Math.PI, sin=Math.sin, cos=Math.cos
export const PLOT_FRAMES=3*HZ
// Include the model history before the first visible graph sample.
const RETAIN=HISTORY+PLOT_FRAMES-1
function ease(t){return t<=0?0:t>=1?1:t*t*(3-2*t)}
const pulse=(x,centre,radius)=>Math.exp(-.5*((x-centre)/radius)**2)
export function bodyAt(action,t){
  const r={x:0,y:0,z:0,rx:0,ry:0,rz:0}
  if(action==='run'){
    const p=2*pi*t*1.46
    r.x=.019*sin(p)
    r.y=-.0175*cos(p*2)
    r.z=.003*sin(2*p+.6)
    r.rx=.091+.029*sin(2*p-.83)
    r.ry=.19*cos(p-.45)
    r.rz=-.063*sin(p+.28)
  }else if(action==='jump'){
    const q=t%2.65
    r.y=.074*pulse(q,.92,.14)-.040*pulse(q,.56,.119)-.038*pulse(q,1.228,.077)
    r.rx=.15*pulse(q,.53,.14)-.037*pulse(q,.90,.13)+.135*pulse(q,1.235,.103)
    r.ry=.057*sin(2*pi*q/2.65)
  }else if(action==='turn'){
    const a=t%4.2
    r.ry=-.64*ease((a-.33)/.43)+1.28*ease((a-1.45)/.63)-.64*ease((a-2.80)/.39)
    r.x=.045*r.ry
    r.rx=.09*r.ry*r.ry
    r.rz=-.11*r.ry
  }
  return r
}

export class Motion {
  constructor(net,initial='run'){
    this.streams=[net.stream(),net.stream()]
    const size=net.weights.domain?24:22
    this.fields=this.streams.map(s=>s.output.slice())
    this.drives=this.streams.map(()=>new Float32Array(size))
    this.frames=this.drives.map(()=>Array.from({length:RETAIN},()=>new Float32Array(size)))
    this.running=new Uint8Array(RETAIN)
    this.load='dry'
    this.blend=new FormBlend()
    this.forms=[new Float32Array(PROFILES.neutral),new Float32Array(PROFILES.neutral)]
    this.revision=0
    this.points=[new Vector3(-.085,0,.152),new Vector3(.085,0,.152)]
    this.rot=new Quaternion()
    this.pos=new Vector3()
    this.actions=['run','jump','turn','rest']
    this.reset(initial)
  }
  reset(action){
    this.action=action
    this.clock=0
    this.from=bodyAt('rest',0)
    this.pose={...this.from}
    this.stance=POSES.upright.slice()
    this.poseStart=this.poseGoal=this.stance.slice()
    this.poseBlend=1
    this.past=this.points.map(p=>[p.clone(),p.clone()])
    this.contact=null
    this.impulse=0
    this.tick=0
    this.inferMs=0
    this.softSide=[.54,.54]
    this.supportSide=[.38,.38]
    this.streams.forEach(s=>s.reset())
    this.fields.forEach(f=>f.fill(0))
    this.blend.reset()
  }
  setStance(values){
    if(values.length!==6||!values.every(Number.isFinite))throw new Error('Bad pose')
    this.poseStart=this.stance.slice()
    this.poseGoal=values.slice()
    this.poseBlend=0
  }
  setForms(forms,refit=true,onReplay){
    // Replay the same motion for the new subject. When a trace is visible,
    // recompute it without advancing the simulation clock, even on pause.
    for(let side=0;side<2;side++){
      const form=forms[side]
      if(form.length!==6||!form.every(x=>Number.isFinite(x)&&Math.abs(x)<=1))throw new Error('Bad profile')
      this.forms[side].set(form)
    }
    if(refit)this.replay(onReplay)
    this.revision++
  }
  setLoad(load,onReplay){
    if(this.drives[0].length!==24||!['dry','water','bearing','hybrid'].includes(load))
      throw Error('Unknown studio load')
    this.load=load
    this.replay(onReplay)
    this.revision++
  }
  solve(inputs,run){
    for(let i=0;i<2;i++){
      const f=inputs[i]
      if(f.length===24){
        f[22]=Number(this.load==='water')
        f[23]=Number(this.load==='bearing')
      }
      this.fields[i].set(this.streams[i].step(f))
    }
    if(this.load==='hybrid')this.blend.step(this.fields,inputs,run)
  }
  replay(onReplay){
    this.streams.forEach(s=>s.reset())
    this.blend.reset()
    for(let j=Math.max(0,this.tick-RETAIN);j<this.tick;j++){
      const inputs=this.frames.map((side,i)=>{
        const f=side[j%RETAIN]
        f.set(this.forms[i],10)
        return f
      })
      this.solve(inputs,this.running[j%RETAIN])
      if(onReplay&&j>=this.tick-PLOT_FRAMES)
        for(let i=0;i<2;i++)onReplay(i,this.tick-j,this.fields[i])
    }
  }
  choose(action){
    if(!this.actions.includes(action)||this.action===action)return
    // Baseline motion cross-fades independently of the persistent pose.
    this.from={...this.pose,rx:this.pose.rx-this.stance[0]*pi/180,
      rz:this.pose.rz-this.stance[1]*pi/180,ry:this.pose.ry-this.stance[2]*pi/180}
    this.clock=0
    this.action=action
  }
  advance(softness,support){
    for(let i=0;i<2;i++){
      this.softSide[i]+=.12*((softness[i]??softness)-this.softSide[i])
      this.supportSide[i]+=.12*((support[i]??support)-this.supportSide[i])
    }
    const pose=this.pose,goal=bodyAt(this.action,this.clock)
    const fade=ease(this.clock/.42)
    for(const key in goal)pose[key]=this.from[key]+(goal[key]-this.from[key])*fade
    if(this.poseBlend<1){
      this.poseBlend=Math.min(1,this.poseBlend+1/(HZ*.72))
      const k=ease(this.poseBlend)
      for(let i=0;i<6;i++)this.stance[i]=this.poseStart[i]+k*(this.poseGoal[i]-this.poseStart[i])
    }
    const [pitch,roll,twist,liftL,liftR,squeeze]=this.stance
    pose.rx+=pitch*pi/180
    pose.rz+=roll*pi/180
    pose.ry+=twist*pi/180
    this.rot.setFromEuler(new Euler(pose.rx,pose.ry,pose.rz,'YXZ'))
    this.pos.set(pose.x,pose.y,pose.z)
    const inv=this.rot.clone().invert()
    const a=new Vector3(),cur=new Vector3()
    const gravity=new Vector3(0,-1,0).applyQuaternion(inv)
    gravity.y+=1
    for(let side=0;side<2;side++){
      const [p1,p2]=this.past[side],sign=2*side-1,drive=this.drives[side]
      cur.copy(this.points[side]).applyQuaternion(this.rot).add(this.pos)
      // Opposite of the anchor's world acceleration, plus the change in
      // gravity direction relative to the already posed upright rest shape.
      a.copy(p1).multiplyScalar(2).sub(cur).sub(p2).multiplyScalar(HZ*HZ)
      a.applyQuaternion(inv)
      p2.copy(p1)
      p1.copy(cur)
      drive[0]=sign*a.x
      drive[1]=a.y
      drive[2]=a.z
      drive.fill(0,3,8)
      if(this.contact?.side===side){
        const q=this.contact
        drive[3]=sign*q.x
        drive[4]=q.y
        drive[5]=q.z
        drive[6]=q.u
        drive[7]=q.v
      }else if(this.impulse>0){
        const age=(55-this.impulse)/HZ
        const strength=ease(age/.22)
        drive[3]=strength*7
        drive[4]=strength*11
        drive[5]=-strength*37
        drive[6]=-.12
        drive[7]=.27*sin(age*3.9)
      }
      drive[8]=this.softSide[side]
      drive[9]=this.supportSide[side]
      drive.set(this.forms[side],10)
      drive[16]=sign*gravity.x
      drive[17]=gravity.y
      drive[18]=gravity.z
      drive[19]=side?liftL:liftR
      drive[20]=squeeze
      drive[21]=sign*twist/55
      this.frames[side][this.tick%RETAIN].set(drive)
    }
    const start=performance.now()
    this.running[this.tick%RETAIN]=Number(this.action==='run')
    this.solve(this.drives,this.action==='run')
    const elapsed=performance.now()-start
    this.inferMs+=.065*(elapsed-this.inferMs)
    if(this.impulse>0)this.impulse--
    this.tick++
    this.clock+=1/HZ
  }
}

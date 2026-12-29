// Portable form of the Studio adaptive residual and projection stages.
// Vectors are metres in a shared torso frame. A rig can supply its own spring
// translation and measured constraints. No character skeleton is required.
import {Vector3, MathUtils} from 'three'

const smooth = MathUtils.smoothstep
const weight = Float32Array.from({length:81}, (_,i) =>
  (1-((i%9-4)*.2)**2)*(1-((Math.floor(i/9)-4)*.2)**2))
const scale = .001/weight.reduce((a,b)=>a+b,0)

export function pool(field, sign, out=new Vector3()){
  out.setScalar(0)
  for(let j=0;j<81;j++){
    out.x+=weight[j]*field[j*3]
    out.y+=weight[j]*field[j*3+1]
    out.z+=weight[j]*field[j*3+2]
  }
  out.x*=sign
  return out.multiplyScalar(scale)
}

export class AdaptiveSpring {
  constructor(){
    this.previous=new Vector3()
    this.bias=new Vector3()
    this.delta=new Vector3()
    this.reset()
  }
  reset(){
    this.delta.setScalar(0)
    this.ticks=this.envelope=this.gain=0
  }
  // Supply raw neural and reference offsets each time, never the last blend.
  apply(out, reference, {dt=1/60, turn=0, run=false, floor=false, support=0,
      compression=0, amplitude=1, naturalness=1, bypass=false}={}){
    if(bypass || !Number.isFinite(dt) || dt<0 || dt>.25){
      this.reset()
      return out
    }
    if(dt===0)return out.add(this.delta)
    const speed=this.previous.distanceTo(reference)/dt
    this.previous.copy(reference)
    const difference=this.delta.subVectors(reference,out)
    if(++this.ticks===1){
      this.bias.copy(difference)
      this.delta.setScalar(0)
      return out
    }
    // Suppress the reference's DC bias. Attack is faster than release.
    this.bias.lerp(difference,-Math.expm1(-dt/.30))
    const impulse=Math.max(smooth(speed,.02,.26),smooth(turn,.45,2.8))
    const decay=impulse>this.envelope ? .035 : .14
    this.envelope+=(impulse-this.envelope)*-Math.expm1(-dt/decay)
    const ceiling=floor ? .045 : run ? .16 : .20
    this.gain=(.025+(ceiling-.025)*this.envelope)*(1-.7*compression)*
      (1-.18*support)*smooth(this.ticks,2,12)
    const limit=Math.max(out.length(),reference.length())
    const cap=Math.max(0,Math.min(.002,.004*amplitude*naturalness))
    this.delta.sub(this.bias).multiplyScalar(this.gain).clampLength(0,cap)
    this.previous.copy(out)
    out.add(this.delta).clampLength(0,limit)
    this.delta.subVectors(out,this.previous)
    this.previous.copy(reference)
    return out
  }
}

// Each edge carries its posed baseline vector and a pair of signed
// translation derivatives. A slack edge must not pull the rig back to bind.
export function projectPair(left,right,{edges=[], normal, pairs=[], slack=[1,1],
    band=0, bandSlack=0, liftSlack=0, clearance=0}={}){
  const [a,b]=slack, v=new Vector3()
  if(!(a>0&&b>0)||!normal||Math.abs(normal.lengthSq()-1)>1e-5)throw Error('Bad constraint frame')
  let corrected=0
  for(let pass=0;pass<4;pass++){
    for(const edge of edges){
      const {rest,l,r,max}=edge
      v.copy(rest).addScaledVector(left,l).addScaledVector(right,r)
      const length=v.length()
      if(length<=max)continue
      const k=.66*(length-max)/(length*(a*l*l+b*r*r+.013))
      left.addScaledVector(v,-a*l*k)
      right.addScaledVector(v,-b*r*k)
    }
    if(band>0){
      const spread=v.subVectors(left,right).dot(normal)
      v.addScaledVector(normal,-spread)
      const shear=v.length()
      v.multiplyScalar(Math.max(0,shear-liftSlack)/Math.max(.00001,shear))
        .addScaledVector(normal,Math.max(0,spread-bandSlack))
      const k=Math.min(.96,1.35*band)/(a+b)
      left.addScaledVector(v,-k*a)
      right.addScaledVector(v,k*b)
    }
    if(pass===3)break
    if(clearance>0){
      const gap=left.dot(normal)-right.dot(normal)
      const d=Math.min(4*clearance-corrected,clearance-gap)
      if(d>0){
        left.addScaledVector(normal,d*a/(a+b))
        right.addScaledVector(normal,-d*b/(a+b))
        corrected+=d
      }
    }
    let worst=0, wl=0, wr=0
    // Paired witnesses are supplied by the rig's broad phase, in metres.
    for(const {rest,l,r} of pairs){
      if(l<.035||r<.035)continue
      v.copy(rest).addScaledVector(left,l).addScaledVector(right,-r)
      const gap=v.dot(normal), t2=Math.max(0,v.lengthSq()-gap*gap)
      if(t2>.016**2)continue
      const depth=Math.min(.00155,rest.dot(normal))-gap-t2/.15
      if(depth>worst){worst=depth;wl=l;wr=r}
    }
    if(worst>0){
      const force=Math.min(Math.max(0,.08-corrected)/(wl*a+wr*b),.98*worst/(wl*wl*a+wr*wr*b+.0005))
      left.addScaledVector(normal,force*wl*a)
      right.addScaledVector(normal,-force*wr*b)
      corrected+=force*(wl*a+wr*b)
    }
  }
  return corrected
}

// Small reference driver for the public dress form. The full studio obtains
// these offsets from its animated skeleton, pose classifier and garment rig.
export class FormBlend {
  constructor(){
    this.sides=[-1,1].map(sign=>({sign,blend:new AdaptiveSpring(),ref:new Vector3(),
      velocity:new Vector3(),raw:new Vector3(),out:new Vector3(),acc:new Vector3()}))
    this.normal=new Vector3(1,0,0)
    this.pairs=[{rest:new Vector3(.012,0,0),l:1,r:1}]
    this.edges=this.sides.map(({sign})=>({rest:new Vector3(0,-.09,.02),max:.12,
      l:sign===1?1:0,r:sign===-1?1:0}))
  }
  reset(){
    for(const s of this.sides){
      s.blend.reset()
      s.ref.setScalar(0)
      s.velocity.setScalar(0)
    }
  }
  step(fields,inputs,run){
    const bypass=inputs.some(f=>f[22]>0||f[23]>0||f[3]||f[4]||f[5])
    if(bypass){this.reset();return}
    for(const [i,s] of this.sides.entries()){
      const f=inputs[i], softness=f[8], support=f[9], omega=13.4-2.2*softness
      const damping=.46+.40*support-(run ? .065 : 0)
      const q=s.ref, v=s.velocity
      s.acc.set(s.sign*(f[0]+.59*f[1]-.36*f[2]),f[1],f[2]).clampLength(0,18)
      for(let n=0;n<3;n++){
        const stiff=1+6*Math.max(0,q.length()/.037-.52)**2
        for(const axis of ['x','y','z']){
          const w=omega*(axis==='y'?(run ? 1.22 : .95):axis==='z'?1.16:1)
          v[axis]+=(s.acc[axis]-stiff*w*w*q[axis]-2*damping*w*v[axis])/180
        }
        q.addScaledVector(v,1/180)
        if(q.lengthSq()>.037**2){
          q.setLength(.037)
          v.addScaledVector(q,-Math.max(0,q.dot(v)/q.lengthSq()))
        }
      }
      pool(fields[i],s.sign,s.raw)
      s.blend.apply(s.out.copy(s.raw),q,{support,compression:f[20],run})
      this.edges[i].max=.125-.023*support
    }
    const [right,left]=this.sides
    projectPair(left.out,right.out,{normal:this.normal,pairs:this.pairs,edges:this.edges,
      band:.45,bandSlack:.028,liftSlack:.026})
    // Keep spatial detail from the network and only add the translation
    // correction. The renderer tapers the field to zero around the seam.
    for(const [i,s] of this.sides.entries()){
      const d=s.out.sub(s.raw).multiplyScalar(1000),f=fields[i]
      for(let k=0;k<f.length;k+=3){f[k]+=d.x*s.sign;f[k+1]+=d.y;f[k+2]+=d.z}
    }
  }
}

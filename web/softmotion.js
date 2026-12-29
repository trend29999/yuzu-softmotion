// Yuzu SoftMotion streaming inference. ES module, no dependencies.
// A stream owns its history. Coefficients can be shared by many streams.
const taps = [1, 2, 4, 8, 16, 32, 4, 2, 1]
export const HZ = 60
export const HISTORY = 141
export const OUTPUTS = 243
export const REST = Object.freeze([0,0,0, 0,0,0, 0,0, .50,.40, 0,0,0,0,0,0, 0,0,0, 0,0,0])
export const STUDIO_REST = Object.freeze([...REST,0,0])
const clamp = (x,lo,hi) => Math.max(lo,Math.min(hi,x))

function decode(buffer,domain){
  if(!(buffer instanceof ArrayBuffer) || buffer.byteLength < 16 || buffer.byteLength > 4e6)
    throw TypeError('Expected a SoftMotion safetensors ArrayBuffer')
  const length = Number(new DataView(buffer).getBigUint64(0,true))
  if(length < 2 || length > 65536 || length + 8 > buffer.byteLength || length%8)
    throw Error('Invalid safetensors header')
  const h=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,8,length)))
  const id=h.__metadata__?.architecture
  const studio=domain!==undefined
  if(studio){
    if(id!=='Yuzu-SoftMotion-Studio-2.1'||h.__metadata__.fps!=='60')throw Error('Unexpected studio model')
    const trained=JSON.parse(h.__metadata__.domain)
    for(const key of ['revision','low','high','channels']){
      if(JSON.stringify(trained[key])!==JSON.stringify(domain[key]))throw Error('Studio profile mismatch: '+key)
    }
  }else if(id!=='Yuzu-SoftMotion-1'&&id!=='Yuzu-SoftMotion-2') throw Error('Unexpected model family')
  const v2=studio||id==='Yuzu-SoftMotion-2'
  function read(name,...shape){
    const t=h[name]
    if(t?.dtype!=='F32' || JSON.stringify(t.shape)!==JSON.stringify(shape))
      throw Error('Unexpected tensor '+name)
    const count=shape.reduce((a,b)=>a*b,1), [start,end]=t.data_offsets
    if(!Number.isSafeInteger(start)||start<0||end!==start+4*count||end>buffer.byteLength-length-8)
      throw Error('Invalid offset '+name)
    const data=new Float32Array(buffer,length+8+start,count)
    if(!data.every(Number.isFinite))throw Error('Invalid weight '+name)
    return data
  }
  const width=h['input.weight']?.shape[0], modes=h['basis']?.shape[0]
  const controls=h['blocks.0.gate.weight']?.shape[1]
  if(studio?(width!==64||modes!==64||controls!==34||!h['blocks.8.fir.weight']):
    ![32,48,64,80,96].includes(width)||![24,32,48,64,96].includes(modes)||!(v2?[32]:[3,19]).includes(controls))
    throw Error('Unsupported network dimensions')
  const first=read('input.weight',width,v2?60:54,1)
  const last=read('output.weight',modes,width,1)
  const basis=read('basis',modes,OUTPUTS)
  const decoder=new Float32Array(OUTPUTS*modes)
  for(let i=0;i<OUTPUTS;i++)
    for(let j=0;j<modes;j++)decoder[i*modes+j]=55*basis[j*OUTPUTS+i]
  const blocks=taps.slice(0,h['blocks.8.fir.weight']?9:6).map((d,i)=>{
    const p='blocks.'+i+'.',w=read(p+'fir.weight',width,width,3)
    const fir=new Float32Array(w.length)
    for(let j=0;j<width;j++)for(let t=0;t<3;t++)for(let k=0;k<width;k++)
      fir[(3*j+t)*width+k]=w[(j*width+k)*3+t]
    return {fir,gate:read(p+'gate.weight',width,controls,1),bias:read(p+'gate.bias',width),
      mix:read(p+'mix.weight',width,width,1)}
  })
  return {width,modes,controls,first,last,decoder,blocks,v2,domain}
}

function multiply(w,x,y){
  const n=x.length, stop=n-(n%4)
  let j=0
  for(let r=0;r<y.length;r++){
    let s=0,k=0
    for(;k<stop;k+=4,j+=4)
      s+=w[j]*x[k]+w[j+1]*x[k+1]+w[j+2]*x[k+2]+w[j+3]*x[k+3]
    for(;k<n;k++,j++)s+=w[j]*x[k]
    y[r]=s
  }
}

export class SoftMotion {
  constructor(buffer,domain){this.weights=decode(buffer,domain)}
  static async load(url,domain){
    const response=await fetch(url)
    if(!response.ok)throw Error('Weights unavailable (HTTP '+response.status+')')
    return new SoftMotion(await response.arrayBuffer(),domain)
  }
  stream(){return new Stream(this.weights)}
}

class Stream {
  constructor(weights){
    this.w=weights
    const {width:n,modes,controls}=weights
    this.drive=new Float32Array(weights.v2?60:54)
    this.control=new Float32Array(controls)
    this.h=new Float32Array(n)
    this.g=new Float32Array(n)
    this.z=new Float32Array(n)
    this.stack=new Float32Array(3*n)
    this.code=new Float32Array(modes)
    this.output=new Float32Array(OUTPUTS)
    this.cache=taps.map(d=>Array.from({length:2*d},()=>new Float32Array(n)))
    this.reset()
  }
  reset(){
    for(const block of this.cache)for(const item of block)item.fill(0)
    this.code.fill(0)
    this.output.fill(0)
    this.time=0
  }
  // Advance exactly 1/60 s. The returned Float32Array is reused on the next call.
  // 0..9: inertial acceleration, contact in mm, contact UV, softness and support.
  // 10..15: projection, width, height, drop, fullness, spacing.
  // 16..21: change of gravity in g, reach, squeeze and signed twist.
  // The 2.1 studio checkpoint requires immersion and bearing at 22..23.
  // Ten-value frames imply neutral shape and zero extra pose loads.
  // A constant pose has identical values at all taps in a block. Evaluate
  // its equilibrium in one pass. Never advance the clock for a reference.
  equilibrium(input,prime=false){
    if(!this.w.domain)throw Error('Equilibrium requires the studio model')
    return this.step(input,prime?2:1)
  }
  step(input,steady=0){
    const domain=this.w.domain
    if(domain?input.length!==24:input.length!==10&&input.length!==22)throw TypeError('Invalid input length')
    for(let i=0;i<input.length;i++)if(!Number.isFinite(input[i]))throw TypeError('Nonfinite input')
    const {drive,control,w,h,g,z,stack,code,output}=this
    const n=w.width
    const extended=input.length>=22,water=domain?clamp(input[22],0,1):0
    for(let i=0;i<3;i++){
      const dg=extended?clamp(input[i+16],i===1?0:-1,i===1?2:1):0
      const a=(steady?0:clamp(input[i],-18,18)*(1-.30*water))+9.81*dg*(1-.78*water)
      drive[i]=(w.v2?a:clamp(a,-18,18))/10
      drive[i+3]=clamp(input[i+3],-48,48)/32
    }
    const cx=clamp(input[6],-.68,.68), cy=clamp(input[7],-.68,.68)
    control[0]=clamp(input[8],0,1)*2-1
    control[1]=clamp(input[9],0,1)*2-1
    control[2]=Math.min(1,Math.hypot(drive[3],drive[4],drive[5])*32/12)
    for(let j=0;j<16;j++){
      const x=(j%4)*.4-.6-cx, y=Math.floor(j/4)*.4-.6-cy
      const mask=Math.exp(-(x*x+y*y)/(.295*.295*2))
      for(let c=0;c<3;c++)drive[6+j*3+c]=drive[3+c]*mask
      if(w.controls>=19)control[3+j]=control[2]*mask
    }
    if(w.v2){
      for(let i=0;i<12;i++){
        const lo=(i===7||i===9||i===10)?0:-1
        let value=extended?clamp(input[i+10],lo,i===7?2:1):0
        if(domain){
          if(i<6)value=clamp(input[i+10],domain.low[i],domain.high[i])
          else value*=1-water*(i<9?.78:i===9?.45:i===10?.20:.50)
        }
        control[19+i]=value
        if(i>=6)drive[48+i]=value
      }
      const mass=1+.23*control[19]+.095*control[22]+.045*control[21]+.03*control[20]
      const k=(1.38-.84*clamp(input[8],0,1))*(1+.36*clamp(input[9],0,1))*(1+.15*control[28]+.18*control[29])
      control[31]=Math.sqrt(k/(mass*Math.pow(1+.32*control[19],1.35)))-1
      if(domain){control[32]=water;control[33]=clamp(input[23],0,1)}
    }
    multiply(w.first,drive,h)
    for(let b=0;b<w.blocks.length;b++){
      const block=w.blocks[b], cache=this.cache[b], slot=this.time%cache.length
      stack.set(steady?h:cache[slot])
      stack.set(steady?h:cache[(slot+taps[b])%cache.length],n)
      stack.set(h,2*n)
      if(!steady)cache[slot].set(h)
      else if(steady===2)for(const v of cache)v.set(h)
      multiply(block.fir,stack,z)
      multiply(block.gate,control,g)
      for(let j=0;j<n;j++)z[j]=Math.tanh(z[j]*(1+block.bias[j]+g[j]))
      multiply(block.mix,z,g)
      for(let j=0;j<n;j++)h[j]+=g[j]
    }
    multiply(w.last,h,code)
    multiply(w.decoder,code,output)
    if(!steady)++this.time
    return output
  }
}

// Bilinear sampling with a pinned ring at x or y = ±1. Output units: mm.
export function sample(field,u,v,out=new Float32Array(3)){
  if(!Number.isFinite(u)||!Number.isFinite(v))throw TypeError('Nonfinite coordinate')
  const x=5*clamp(u,-1,1)+5,y=5*clamp(v,-1,1)+5
  const i=Math.floor(x),j=Math.floor(y)
  out[0]=out[1]=out[2]=0
  for(let b=j;b<=j+1;b++)for(let a=i;a<=i+1;a++){
    if(a<1||a>9||b<1||b>9)continue
    const k=3*((b-1)*9+a-1),w=(1-Math.abs(a-x))*(1-Math.abs(b-y))
    for(let c=0;c<3;c++)out[c]+=field[k+c]*w
  }
  return out
}

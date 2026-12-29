// CPU copy of the garment deformation for picking against the moving
// surface. It runs on pointer down only. All arrays are local to one form.
import {ramp} from './form.js'

function spline(t,w){
  const t2=t*t,t3=t*t2
  w[0]=.5*(-t+2*t2-t3)
  w[1]=.5*(2-5*t2+3*t3)
  w[2]=.5*(t+4*t2-3*t3)
  w[3]=.5*(-t2+t3)
}

export function surface(base,fitted,fields,out){
  out.set(fitted)
  const wx=new Float64Array(4),wy=new Float64Array(4)
  for(let j=0;j<base.length;j+=3){
    const x=base[j],a=Math.abs(x),y=base[j+1]+.005,z=base[j+2]
    if(a>=.178||Math.abs(y)>=.116||z<=.010)continue
    const cover=ramp(0,.055,a)*ramp(.010,.119,z)*ramp(.178,.10,a)*ramp(.116,.041,Math.abs(y))
    const u=5+5*(a-.086)/.095,v=5+5*y/.117
    if(u<=0||u>=10||v<=0||v>=10)continue
    const col=Math.floor(u),row=Math.floor(v),d=fields[x>0?1:0]
    spline(u-col,wx);spline(v-row,wy)
    let dx=0,dy=0,dz=0
    for(let r=0;r<4;r++){
      const iy=row-2+r
      if(iy<0||iy>8)continue
      for(let c=0;c<4;c++){
        const ix=col-2+c
        if(ix<0||ix>8)continue
        const k=3*(iy*9+ix),w=wx[c]*wy[r]*.001
        dx+=w*d[k];dy+=w*d[k+1];dz+=w*d[k+2]
      }
    }
    const scale=cover*.87/Math.sqrt(1+(dx*dx+dy*dy+dz*dz)/.0028)
    out[j]+=dx*scale*Math.sign(x)
    out[j+1]+=dy*scale
    out[j+2]+=dz*scale
  }
  return out
}

// Morph the existing closed mesh. The original coordinates stay attached to
// each vertex for field lookup, seam layout and pointer picking.
import profiles from '../profiles.json' with {type:'json'}
export const PROFILES=Object.freeze(profiles)
export const DIMS=['projection','width','height','drop','fullness','spacing']
// Pitch and roll in degrees, twist in degrees, subject's left and right
// shoulder elevation, and the common pressure from drawing both arms in.
export const POSES={
  upright:[0,0,0,0,0,0],
  fold:[68,0,0,.2,.2,0],
  supine:[-90,0,0,.12,.12,0],
  side:[0,-90,0,.43,.04,.16],
  reach:[-8,12,-14,1,.05,0],
  compress:[9,0,0,.12,.12,.94],
  twist:[12,-12,47,.18,.42,0],
  overhead:[-15,0,0,1,1,0]
}
export const POSE_KEYS=['pitch','roll','yaw','leftArm','rightArm','pressure']
export const ASYMMETRIC=[[.51,.34,.21,.36,-.36,.35],[-.16,-.22,-.08,-.08,.16,.07]]
export function ramp(lo,hi,x){
  const t=(x-lo)/(hi-lo)
  return t<=0?0:t>=1?1:t*t*(3-2*t)
}
const mix=(a,b,k)=>a+(b-a)*k
const sat=x=>x/Math.sqrt(1+x*x)

// side 1 is the subject's left (+X) and side 0 the right. The profile is
// independent of the learned secondary motion that the vertex shader adds.
export function fitForm(base,dest,forms,stance,support=.38){
  const [right,left]=forms
  const sr=support[0]??support,sl=support[1]??support
  for(let j=0;j<base.length;j+=3){
    let x=base[j],y=base[j+1],z=base[j+2]
    let a=Math.abs(x)
    const s=x>0?1:-1
    let blend=ramp(-.055,.055,x)
    if(z>.017&&a<.232&&y>-.217&&y<.193){
      const radial=s>0?left:right
      const side=ramp(0,.078,a)
      const belt=ramp(-.214,-.075,y)*ramp(.190,.045,y)
      const surface=ramp(.018,.159,z)
      x+=s*side*ramp(.228,.122,a)*belt*surface*(.014*radial[5]+.018*radial[1]*sat((a-.076)/.044)+.006*radial[0])
      a=Math.abs(x)
      blend=ramp(-.065,.065,x)
      const depth=mix(right[0],left[0],blend)
      const height=mix(right[2],left[2],blend)
      const drop=mix(right[3],left[3],blend)
      const full=mix(right[4],left[4],blend)
      const weight=ramp(.225,.124,a)*belt*surface
      // Apply lateral, vertical and anterior maps in sequence.
      const hold=mix(sr,sl,blend)-.38
      y+=weight*(.023*height*sat((y+.005)/.065)-.039*drop*surface+.006*full+.014*hold)
      const lobe=sat((y+.007+.027*drop)/.057)
      const cover=ramp(.21,.127,Math.abs(x))*ramp(-.210,-.101,y)*ramp(.180,.058,y)
      z+=ramp(.018,.185,z)*cover*(.056*depth+.022*full*lobe-.010*drop*lobe-.020*hold)
    }
    // Move the capped sleeve with the shoulder. Arm loads also enter the
    // learned dynamics. The lower torso counter-rotates with axial twist.
    if(y>-.06&&a>.06){
      const reach=mix(stance[4],stance[3],blend)
      const zone=ramp(.060,.192,a)*ramp(-.060,.105,y)*ramp(.155,.034,z)
      x+=s*zone*(.014*reach-.018*stance[5])
      y+=zone*(.048*reach-.003*stance[5])
      z+=zone*(.018*reach+.052*stance[5])
    }
    if(stance[2]&&y<-.047){
      const twist=-stance[2]*Math.PI/180*ramp(-.047,-.316,y)
      const c=Math.cos(twist),b=Math.sin(twist),tmp=x
      x=x*c+z*b
      z=z*c-tmp*b
    }
    dest[j]=x;dest[j+1]=y;dest[j+2]=z
  }
  return dest
}

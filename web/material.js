import {DataTexture,FloatType,RGBAFormat,ShaderMaterial,Vector2,Vector3,Vector4} from 'three'

// The displacement texture contains two 11x11 fields including the fixed rim.
// Evaluate cubic basis derivatives alongside the sample to update the normals.
const vertexShader=`
uniform vec3 rightSize,leftSize,rightProfile,leftProfile;
uniform vec4 torso;
uniform vec2 support;
uniform int mode;
float ramp(float lo,float hi,float v){
  float t=clamp((v-lo)/(hi-lo),0.,1.);
  return t*t*(3.-2.*t);
}
float sat(float v){return v*inversesqrt(1.+v*v);}
vec3 fitPoint(vec3 p){
  float x=p.x,y=p.y,z=p.z,s=x>0.?1.:-1.,a=abs(x);
  float blend=ramp(-.055,.055,x);
  if(z>.017&&a<.232&&y>-.217&&y<.193){
    vec3 radial=x>0.?leftSize:rightSize;
    float spacing=x>0.?leftProfile.z:rightProfile.z;
    float belt=ramp(-.214,-.075,y)*ramp(.190,.045,y);
    float cover=ramp(.018,.159,z);
    x+=s*ramp(0.,.078,a)*ramp(.228,.122,a)*belt*cover*
       (.014*spacing+.018*radial.y*sat((a-.076)/.044)+.006*radial.x);
    a=abs(x);
    blend=ramp(-.065,.065,x);
    vec3 size=mix(rightSize,leftSize,blend),details=mix(rightProfile,leftProfile,blend);
    float weight=ramp(.225,.124,a)*belt*cover;
    float hold=mix(support.x,support.y,blend)-.38;
    y+=weight*(.023*size.z*sat((y+.005)/.065)-.039*details.x*cover+.006*details.y+.014*hold);
    float lobe=sat((y+.007+.027*details.x)/.057);
    float f=ramp(.21,.127,a)*ramp(-.210,-.101,y)*ramp(.180,.058,y);
    z+=ramp(.018,.185,z)*f*(.056*size.x+.022*details.y*lobe-.010*details.x*lobe-.020*hold);
  }
  if(y>-.060&&a>.06){
    float reach=mix(torso.y,torso.z,blend);
    float zone=ramp(.060,.192,a)*ramp(-.060,.105,y)*ramp(.155,.034,z);
    x+=s*zone*(.014*reach-.018*torso.w);
    y+=zone*(.048*reach-.003*torso.w);
    z+=zone*(.018*reach+.052*torso.w);
  }
  if(y<-.047){
    float angle=-torso.x*ramp(-.047,-.316,y);
    vec2 q=mat2(cos(angle),-sin(angle),sin(angle),cos(angle))*vec2(x,z);
    x=q.x;z=q.y;
  }
  return vec3(x,y,z);
}
uniform sampler2D displacements;
uniform float amount;
varying vec3 rest,normalV,viewV;
varying float distanceMm;
vec4 basis(float a){
  return .5*vec4(-a+2.*a*a-a*a*a,2.-5.*a*a+3.*a*a*a,
      a+4.*a*a-3.*a*a*a,-a*a+a*a*a);
}
vec4 deriv(float a){
  return .5*vec4(-1.+4.*a-3.*a*a,-10.*a+9.*a*a,
      1.+8.*a-9.*a*a,-2.*a+3.*a*a);
}
vec2 fade(float x,float l,float r){
  float u=clamp((x-l)/(r-l),0.,1.);
  return vec2(u*u*(3.-2.*u),6.*u*(1.-u)/(r-l));
}
void main(){
  vec3 p=position, n=normal;
  rest=position;
  float s=sign(p.x);
  vec2 uv=vec2((abs(p.x)-.086)/.095,(p.y+.005)/.117);
  distanceMm=0.;
  if(max(abs(uv.x),abs(uv.y))<1. && p.z>.010 && amount>0.){
    vec2 ip=5.+5.*uv;
    ivec2 start=ivec2(floor(ip))-1;
    vec2 t=fract(ip);
    vec4 ax=basis(t.x),ay=basis(t.y),bx=deriv(t.x),by=deriv(t.y);
    vec3 d=vec3(0.),dx=d,dy=d;
    for(int j=0;j<4;j++) for(int i=0;i<4;i++){
      ivec2 q=clamp(start+ivec2(i,j),ivec2(0),ivec2(10));
      if(s>0.)q.y+=11;
      vec3 v=texelFetch(displacements,q,0).xyz*.001*vec3(s,1.,1.);
      d+=ax[i]*ay[j]*v;
      dx+=bx[i]*ay[j]*v;
      dy+=ax[i]*by[j]*v;
    }
    distanceMm=length(d)*1000.;
    dx*=5.*s/.095;
    dy*=5./.117;
    // Soften at the seams, neckline and back of the sleeve. The knitted
    // surface deliberately moves less than the free field at extreme loads.
    vec2 bridge=fade(abs(p.x),0.,.055),front=fade(p.z,.010,.119);
    vec2 side=fade(abs(p.x),.10,.178),edge=fade(abs(p.y+.005),.041,.116);
    float gain=amount*.87*inversesqrt(1.+dot(d,d)/.0028);
    float sx=bridge.x*(1.-side.x);
    float cover=sx*front.x*(1.-edge.x)*gain;
    vec3 gradient=gain*vec3(
       s*(bridge.y*(1.-side.x)-bridge.x*side.y)*front.x*(1.-edge.x),
       -sign(p.y+.005)*sx*front.x*edge.y,
       sx*front.y*(1.-edge.x));
    vec3 du=vec3(1.,0.,0.)+gradient.x*d+cover*(dx-d*dot(d,dx)/(.0028+dot(d,d)));
    vec3 dv=vec3(0.,1.,0.)+gradient.y*d+cover*(dy-d*dot(d,dy)/(.0028+dot(d,d)));
    vec3 dw=vec3(0.,0.,1.)+gradient.z*d;
    n=normalize(n.x*cross(dv,dw)+n.y*cross(dw,du)+n.z*cross(du,dv));
    p+=d*cover;
    distanceMm*=cover;
  }
  // Transport the field first and fit the entire deformed patch to the
  // new profile. Tangents follow the same non-linear map as the vertices.
  vec3 tangent=normalize(cross(n,abs(n.y)>.87?vec3(1.,0.,0.):vec3(0.,1.,0.)));
  vec3 bitangent=cross(n,tangent);
  vec3 finalPoint=fitPoint(p);
  vec3 tx=fitPoint(p+.00032*tangent)-finalPoint;
  vec3 ty=fitPoint(p+.00032*bitangent)-finalPoint;
  n=normalize(cross(tx,ty));
  if(mode==2)distanceMm=length(finalPoint-fitPoint(rest))*1000.;
  vec4 view=modelViewMatrix*vec4(finalPoint,1.);
  normalV=normalize(normalMatrix*n);
  viewV=-view.xyz;
  gl_Position=projectionMatrix*view;
}`

const fragmentShader=`
varying vec3 rest,normalV,viewV;
varying float distanceMm;
uniform int mode;
uniform vec3 spot;
uniform float highlight;
float line(float x,float width){
  float px=max(.00012,fwidth(x)*.7);
  return 1.-smoothstep(width-px,width+px,abs(x));
}
float grid(vec2 p){
  vec2 d=abs(fract(p-.5)-.5)/max(fwidth(p),vec2(.001));
  return 1.-smoothstep(.16,.99,min(d.x,d.y));
}
float band(float x,float l,float r){
  return smoothstep(l-.0008,l+.0008,x)*(1.-smoothstep(r-.0008,r+.0008,x));
}
float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
float segment(vec2 p,vec2 a,vec2 b){
  vec2 v=b-a;
  return length(p-a-v*clamp(dot(p-a,v)/dot(v,v),0.,1.));
}
void main(){
  vec3 p=rest;
  float x=abs(p.x),y=p.y,z=p.z;
  vec3 n=normalize(normalV),v=normalize(viewV);
  float front=smoothstep(.022,.08,z);
  float collarFront=smoothstep(-.055,.055,z);
  float neck=y-.18+.045*collarFront*exp(-pow(x/.087,2.))-.052*smoothstep(.055,.132,x);
  float hem=y+.189-.012*smoothstep(.035,.14,x);
  float sleeve=-(x-.164)*.28+(y-.112)*.96+.114;
  float arm=smoothstep(.142,.164,x);
  float cloth=(1.-smoothstep(-.0008,.0008,neck))*smoothstep(-.0008,.0008,hem);
  float ring=arm*(1.-smoothstep(.006,.009,sleeve));
  float caps=max(max(smoothstep(.238,.24,y),1.-smoothstep(-.333,-.330,y)),ring);
  vec3 ceramic=vec3(.86,.882,.933);
  vec3 fabric=vec3(.165,.282,.79);
  float side=x-.119-.38*(y+.13)*(y+.13)+.013*cos(18.*y)+.35*(.10-z);
  float shoulder=x-.122+.39*(y-.112)-.40*(z-.054);
  float join=shoulder+.022*sin(12.*(y+.03));
  float zone=smoothstep(-.065,.056,y);
  float joinLine=mix(side,join,zone);
  float mesh=smoothstep(-.002,.002,joinLine);
  fabric=mix(fabric,vec3(.105,.165,.462),mesh*.88);
  float bright=line(joinLine,.0013);
  float stitch=line(joinLine-.0045,.0005);
  fabric=mix(fabric,vec3(.36,.72,.995),bright*.93+stitch*.38);
  float collar=band(neck,-.013,0.);
  float waist=band(hem,0.,.027);
  float cuff=band(sleeve,.007,.025)*arm;
  float trim=max(collar,max(waist,cuff));
  fabric=mix(fabric,vec3(.085,.140,.380),trim*.9);
  fabric+=vec3(.14,.20,.32)*(line(neck+.013,.0009)+line(hem-.027,.0008)+arm*line(sleeve-.025,.001));
  fabric+=vec3(.37,.55,.65)*(line(hem-.006,.00068)+line(neck+.003,.0006));
  float angle=atan(p.x,p.z+.013);
  // Rib-knit bands, ventilated side panels and a small printed wave mark.
  vec2 st=vec2(.127*angle,y);
  float stripe=sin(st.x*2250.);
  fabric+=.019*trim*stripe*(1.-smoothstep(.001,.003,fwidth(st.x)));
  vec2 hole=fract(st*205.)-.5;
  fabric*=1.-.17*(1.-smoothstep(.10,.34,length(hole)))*mesh;
  vec2 q=vec2(p.x-.067,p.y-.090);
  float logo=0.;
  for(int i=0;i<3;i++){
    vec2 k=q-vec2(float(i-1)*.006,0.);
    logo+=line(segment(k,vec2(-.003,-.005),vec2(.003,.005)),.00127);
  }
  fabric=mix(fabric,vec3(.89,.99,1.),min(1.,logo)*front);
  vec3 albedo=mix(ceramic,fabric,cloth);
  albedo=mix(albedo,vec3(.133,.173,.267),caps);
  float key=max(0.,dot(normalize(vec3(-.48,.76,.66)),n));
  float top=max(0.,dot(normalize(vec3(.15,.84,-.42)),n));
  float fill=max(0.,dot(normalize(vec3(.97,.18,.27)),n));
  float wrap=pow(1.-clamp(dot(n,v),0.,1.),3.);
  float silk=pow(max(dot(n,normalize(v+normalize(vec3(-.48,.76,.66)))),0.),25.);
  float ao=1.-.17*front*exp(-pow(abs(y+.080)/.027,2.))*(1.-smoothstep(.085,.15,x));
  ao*=1.-.12*front*exp(-pow(x/.033,2.)-pow(abs(y+.008)/.065,2.));
  float light=.57+.49*key+.16*fill+.18*top+.04*n.y;
  vec3 color=albedo*light*ao;
  color+=silk*mix(.08,.145,cloth)*vec3(.78,.85,1.);
  color+=vec3(.31,.51,.73)*pow(fill,6.)*.35;
  color+=vec3(.45,.62,.90)*wrap*mix(.24,.51,cloth);
  color+=vec3(.18,.22,.26)*pow(top,4.);
  float noise=hash(gl_FragCoord.xy)-.5;
  color+=noise*mix(.009,.033,cloth);
  if(mode==1){
    vec3 panelInk=mix(vec3(.088,.162,.31),vec3(.20,.4,.57),light-.6);
    float g=grid(st/.012);
    color=mix(panelInk,vec3(.55,.83,1.),g*.76)+.23*wrap;
    color+=.36*grid(st/.060)*vec3(.72,.9,1.);
  }
  if(mode==2){
    float f=smoothstep(0.,27.,distanceMm);
    vec3 map=mix(vec3(.12,.19,.37),vec3(.064,.72,.78),smoothstep(0.,.55,f));
    map=mix(map,vec3(1.,.87,.41),smoothstep(.42,.90,f));
    map=mix(map,vec3(1.,.41,.18),smoothstep(.85,1.,f));
    color=map*light+.13*wrap+.10*grid(st/.016);
  }
  float r=length(p-spot);
  float indicator=.74*line(r-.029,.0011)+.13*(1.-smoothstep(.018,.029,r));
  color=mix(color,vec3(.98,1.,1.),indicator*highlight);
  gl_FragColor=vec4(color,1.);
}`

export function makeFabric(){
  const data=new Float32Array(11*22*4)
  const field=new DataTexture(data,11,22,RGBAFormat,FloatType)
  field.needsUpdate=true
  const uniforms={displacements:{value:field},amount:{value:1},mode:{value:0},
    torso:{value:new Vector4()},support:{value:new Vector2(.38,.38)},
    leftSize:{value:new Vector3()},rightSize:{value:new Vector3()},
    leftProfile:{value:new Vector3()},rightProfile:{value:new Vector3()},
    spot:{value:new Vector3()},highlight:{value:0}}
  const material=new ShaderMaterial({uniforms,vertexShader,fragmentShader})
  function update(motion,mode,enabled,spot){
    const {fields,forms,stance}=motion
    uniforms.leftSize.value.fromArray(forms[1])
    uniforms.rightSize.value.fromArray(forms[0])
    uniforms.leftProfile.value.fromArray(forms[1],3)
    uniforms.rightProfile.value.fromArray(forms[0],3)
    uniforms.torso.value.set(stance[2]*Math.PI/180,stance[4],stance[3],stance[5])
    uniforms.support.value.fromArray(motion.supportSide)
    for(let side=0;side<2;side++){
      const f=fields[side]
      for(let j=0;j<81;j++){
        const a=3*j,b=4*((1+Math.floor(j/9)+11*side)*11+1+j%9)
        data[b]=f[a]; data[b+1]=f[a+1]; data[b+2]=f[a+2]
      }
    }
    field.needsUpdate=true
    uniforms.mode.value=mode
    uniforms.amount.value=enabled?1:0
    if(spot)uniforms.spot.value.copy(spot)
    uniforms.highlight.value=spot?1:0
  }
  return {material,update}
}

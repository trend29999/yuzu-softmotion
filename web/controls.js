import {PROFILES,DIMS,POSES,POSE_KEYS,ASYMMETRIC} from './form.js'

const get=id=>document.getElementById(id)
const group=s=>[...document.querySelectorAll(s)]
const active=(el,b)=>el.setAttribute('aria-pressed',String(b))
const copies=a=>a.map(f=>f.slice())

// Only public, named examples are addressable. Uploaded JSON stays local.
export function scenePreset(search){
  const params=new URLSearchParams(search)
  const pick=(key,valid,fallback)=>valid.includes(params.get(key))?params.get(key):fallback
  const shape=pick('shape',[...Object.keys(PROFILES),'uneven'],'neutral')
  const pose=pick('pose',Object.keys(POSES),'upright')
  const action=pick('motion',['run','jump','turn','rest'],pose==='upright'?'run':'rest')
  const panel=pick('panel',['movement','shaping','posing'],pose==='upright'?'movement':'posing')
  const views=['fabric','grid','map']
  const mode=views.indexOf(pick('view',views,'fabric'))
  const axes=['x','y','z']
  const best=pose==='side'?'x':pose==='supine'||pose==='fold'?'z':'y'
  const axis=axes.indexOf(pick('axis',axes,best))
  return {shape,pose,action,panel,mode,axis}
}

export function parseProfile(data){
  const valid=a=>Array.isArray(a)&&a.length===6&&a.every(v=>Number.isFinite(v)&&Math.abs(v)<=1)
  if(data?.format!=='Yuzu-SoftMotion-2'||!valid(data.right)||!valid(data.left))throw Error('Invalid shape profile')
  return copies([data.right,data.left])
}

export function options(el,keys,t){
  const prev=el.value
  el.replaceChildren(...keys.map(k=>new Option(t(k),k)))
  if(keys.includes(prev))el.value=prev
  for(const o of el.options)if(o.value==='custom')o.disabled=true
}

export function panel(t,onForm,onPose,onGraph){
  const shape=get('profile'),pose=get('stance')
  let sides='both',forms=copies([PROFILES.neutral,PROFILES.neutral]),stance=POSES.upright.slice()
  const ids=['movement','shaping','posing']
  for(const b of group('[data-tab]'))b.onclick=()=>{
    for(const id of ids)get(id).hidden=b.dataset.tab!==id
    for(const el of group('[data-tab]'))active(el,b===el)
    document.querySelector('.controls').dataset.active=b.dataset.tab
    window.dispatchEvent(new Event('resize'))
  }

  function dial(name,lo,hi,unit,change){
    const label=document.createElement('label')
    label.innerHTML='<span data-t="'+name+'"></span><output for="'+name+'"></output><input id="'+name+'" type="range">'
    const input=label.querySelector('input'),out=label.querySelector('output')
    input.min=lo;input.max=hi;input.step=1
    function sync(v,mixed=false){
      input.value=Math.round(v)
      input.style.setProperty('--pct',100*(input.value-lo)/(hi-lo)+'%')
      out.value=mixed?'–':input.value+unit
      input.setAttribute('aria-valuetext',mixed?t('varies'):out.value)
    }
    input.oninput=()=>{sync(+input.value);change(+input.value,false)}
    input.onchange=()=>change(+input.value,true)
    return {label,sync}
  }
  const dials=DIMS.map((k,i)=>{
    const ui=dial(k,-100,100,'',(x,end)=>{
      for(let n=0;n<2;n++)if(sides==='both'||+sides===n)forms[n][i]=x/100
      shape.value='custom'
      onForm(forms,end)
    })
    get('shapeDials').append(ui.label)
    return ui
  })
  function syncShape(){
    for(let i=0;i<6;i++){
      const mix=sides==='both'&&forms[0][i]!==forms[1][i]
      const x=sides==='both'?(forms[0][i]+forms[1][i])/2:forms[+sides][i]
      dials[i].sync(100*x,mix)
    }
    for(const b of group('[data-side]'))active(b,sides===b.dataset.side)
  }
  for(const b of group('[data-side]'))b.onclick=()=>{
    sides=b.dataset.side
    syncShape()
    if(sides!=='both')onGraph('bilateral')
  }
  function chooseProfile(key){
    if(key==='custom')return
    // A preset is a whole form. Side selection only scopes the six dials.
    forms=copies(key==='uneven'?ASYMMETRIC:[PROFILES[key],PROFILES[key]])
    sides='both'
    shape.value=key
    syncShape()
    onForm(forms,true)
    if(key==='uneven')onGraph('bilateral')
  }
  shape.onchange=()=>chooseProfile(shape.value)
  get('resetProfile').onclick=()=>chooseProfile('neutral')
  get('saveProfile').onclick=()=>{
    const payload={format:'Yuzu-SoftMotion-2',left:forms[1],right:forms[0]}
    const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}))
    const link=document.createElement('a')
    link.href=url;link.download='yuzu-profile.json'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(url),1500)
  }
  const local=get('profileFile'),message=get('profileStatus')
  get('loadProfile').onclick=()=>local.click()
  local.onchange=async()=>{
    const file=local.files[0]
    if(!file)return
    local.value=''
    try{
      if(file.size>8192)throw Error('Profile is too large')
      forms=parseProfile(JSON.parse(await file.text()))
      sides='both'
      shape.value='custom'
      syncShape()
      onForm(forms,true)
      onGraph('bilateral')
      message.textContent=t('loaded')
    }catch{message.textContent=t('wrongProfile')}
    setTimeout(()=>{message.textContent=''},4000)
  }

  const poseDials=POSE_KEYS.map((key,i)=>{
    const hi=[90,100,55,100,100,100][i]
    const ui=dial(key,i<3?-hi:0,hi,i<3?'°':'%',(v,end)=>{
      stance[i]=i<3?v:v/100
      pose.value='custom'
      onPose(stance,end)
    })
    get('poseDials').append(ui.label)
    return ui
  })
  function syncPose(){
    poseDials.forEach((ui,i)=>ui.sync(stance[i]*(i<3?1:100)))
  }
  function choosePose(key){
    if(key==='custom')return
    pose.value=key
    stance=POSES[key].slice()
    syncPose()
    onPose(stance,true)
    if(key==='side'||key==='reach'||key==='twist')onGraph('bilateral')
  }
  pose.onchange=()=>choosePose(pose.value)
  get('resetStance').onclick=()=>choosePose('upright')
  get('flip').onclick=()=>{
    const [a,b,c,d,e,f]=stance
    stance=[a,-b,-c,e,d,f]
    pose.value='custom'
    syncPose()
    onPose(stance,true)
  }
  function translate(){
    options(shape,[...Object.keys(PROFILES),'uneven','custom'],t)
    options(pose,[...Object.keys(POSES),'custom'],t)
    options(get('pair'),['regions','bilateral'],t)
    options(get('caseShape'),Object.keys(PROFILES).slice(1),t)
    get('pair').setAttribute('aria-label',t('trace'))
    for(const el of group('[data-axis]'))el.title=t('axis'+el.dataset.axis)
    get('sides').title=t('subject')
    syncShape();syncPose()
  }
  return {translate,chooseProfile,choosePose}
}

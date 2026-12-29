import {SoftMotion,HZ} from './softmotion.js'
import {panel,options,scenePreset} from './controls.js'
import {Motion,PLOT_FRAMES} from './motion.js'
import {createView} from './view.js'
import {text,languages,icon} from './words.js'

const get=id=>document.getElementById(id)
const rows=selector=>[...document.querySelectorAll(selector)]
const canvas=get('scene'),state=get('network'),press=get('press'),curve=get('curve')
const reduced=window.matchMedia('(prefers-reduced-motion: reduce)')
const testing=get('details'),select=get('case')
let lang=new URLSearchParams(location.search).get('lang')||document.documentElement.lang
if(!languages.includes(lang))lang='en'
const t=k=>text(k,lang)
let enabled=true,mode=0,playing=!reduced.matches,view,motion
let tracking=null,spot=null,side=1,active=false,metrics,traces,weightSize
const high=new Float32Array(PLOT_FRAMES),low=new Float32Array(PLOT_FRAMES)
// Retain all axes and both sides so switching a trace while paused still works.
const readings=new Float32Array(PLOT_FRAMES*18)
let cursor=0
function recordSide(s,age,f){
  let out=((cursor+PLOT_FRAMES-age)%PLOT_FRAMES)*18+9*s
  for(const k of [174,66,120]){
    for(let a=0;a<3;a++)readings[out++]=f[k+a]
  }
}
function recordFields(){
  for(let s=0;s<2;s++)recordSide(s,0,motion.fields[s])
  cursor=(cursor+1)%PLOT_FRAMES
}
function displayValue(el,v){
  const str=(Math.abs(v)<.05?0:v).toFixed(1).replace('-','−')
  if(el.textContent!==str)el.textContent=str
}
function readGraph(){
  const a=(bilateral?15:9*side)+axis,b=(bilateral?6:9*side+3)+axis
  for(let i=0;i<PLOT_FRAMES;i++){
    const j=18*((cursor+i)%PLOT_FRAMES)
    high[i]=enabled?readings[j+a]:0
    low[i]=enabled?readings[j+b]:0
  }
  displayValue(get('valueA'),high.at(-1))
  displayValue(get('valueB'),low.at(-1))
}
const palette=['#244fdd','#00827d','#aa6020']
let nextRefresh=true,axis=1,bilateral=false
const pair=get('pair')
const panels=panel(t,
  (forms,commit)=>{
    if(!motion)return
    motion.setForms(forms,commit,recordSide)
    nextRefresh=true
  },
  (stance,commit)=>{
    if(!motion)return
    if(motion.action!=='rest')choose('rest')
    motion.setStance(stance)
    if(!commit)motion.poseBlend=.55
    setPlaying(true)
  },
  kind=>changeGraph(kind,axis)
)
function graphLabels(){
  const a=t(bilateral?'left':'upper'),b=t(bilateral?'right':'lower')
  get('seriesA').textContent=a
  get('seriesB').textContent=b
  curve.setAttribute('aria-label',t('axis'+axis)+' · '+a+', '+b)
}
function changeGraph(key,component){
  axis=component
  bilateral=key==='bilateral'
  pair.value=key
  rows('[data-axis]').forEach(el=>el.setAttribute('aria-pressed',String(+el.dataset.axis===axis)))
  graphLabels()
  nextRefresh=true
}
pair.onchange=()=>changeGraph(pair.value,axis)
for(const b of rows('[data-axis]'))b.onclick=()=>changeGraph(pair.value,+b.dataset.axis)

function labels(){
  const playingKey=playing?'pause':'play'
  const btn=get('play')
  btn.title=t(playingKey)
  btn.setAttribute('aria-label',t(playingKey))
  btn.querySelector('i').innerHTML=icon(playingKey)
  btn.querySelector('span').textContent=t(playingKey)
  get('state').textContent=t(enabled?'networkOn':'networkOff')
  state.setAttribute('aria-pressed',String(enabled))
  press.toggleAttribute('data-active',active)
  press.querySelector('span').textContent=t(active?'holding':'press')
  get('more').querySelector('span').textContent=t(testing.hidden?'inspect':'hide')
}
function link(){
  get('studio').querySelector('span').textContent=t(innerWidth<551?'shortStudio':'studio')
  get('studio').setAttribute('aria-label',t('studio'))
  const url=new URL(get('studio').href)
  url.searchParams.set('lang',lang)
  get('studio').href=url.href
  get('shootRun').href=url.href
  const gallery=new URL(get('gallery').href)
  gallery.pathname=(lang==='en'?'':'/'+lang)+'/goddess-collection/'
  get('gallery').href=gallery.href
}
function translate(){
  document.documentElement.lang=lang
  get('lang').value=lang
  rows('[data-t]').forEach(el=>{el.textContent=t(el.dataset.t)})
  rows('[data-label]').forEach(el=>{
    el.setAttribute('aria-label',t(el.dataset.label))
    el.title=t(el.dataset.label)
  })
  link()
  labels()
  canvas.setAttribute('aria-label',t('hint')+'. '+t('keyboard'))
  get('model').setAttribute('aria-label',t('model'))
  panels.translate()
  graphLabels()
  if(view?.map)get('hint').querySelector('span').textContent=t('maps')
  options(select,['fold','supine','side','reach','compress','twist','landing','release'],t)
  benchmark()
}
for(const el of rows('[data-icon]'))el.innerHTML=icon(el.dataset.icon)
get('lang').addEventListener('change',e=>{
  lang=e.target.value
  translate()
  const url=new URL(location.href)
  url.searchParams.set('lang',lang)
  history.replaceState(null,'',url)
})
translate()

function chart(c,series,large=false){
  const w=c.clientWidth,h=c.clientHeight
  if(!w||!h)return
  const ratio=Math.min(2,window.devicePixelRatio||1)
  if(c.width!==Math.round(w*ratio)||c.height!==Math.round(h*ratio)){
    c.width=Math.round(w*ratio);c.height=Math.round(h*ratio)
  }
  const ctx=c.getContext('2d')
  ctx.setTransform(ratio,0,0,ratio,0,0)
  ctx.clearRect(0,0,w,h)
  const left=30,top=9,end=w-5,base=h-(large?22:9),mid=(base+top)*.5
  let peak=0
  for(const values of series)for(const v of values)peak=Math.max(peak,Math.abs(v))
  const span=large?Math.max(5,Math.ceil(peak/5)*5):peak>60?Math.ceil(peak/30)*30:peak>40?60:peak>20?40:20
  const scale=(base-top)*.5/span
  ctx.font='11px Manrope, sans-serif'
  ctx.fillStyle='#53647b'
  ctx.lineWidth=1
  ctx.textAlign='right'
  for(const y of [span,0,-span]){
    const pos=mid-y*scale
    ctx.strokeStyle=y===0?'#bdc9dc':'#e6eaf1'
    ctx.beginPath();ctx.moveTo(left,pos);ctx.lineTo(end,pos);ctx.stroke()
    ctx.fillText(String(y),left-8,pos+4)
  }
  if(large){
    for(let j=0;j<=4;j++){
      ctx.textAlign=j===4?'right':j===0?'left':'center'
      ctx.fillText(j+' s',left+(end-left)*j/4,h-2)
    }
  }
  for(const i of (large?[2,0,1]:[0,1])){
    const list=series[i]
    ctx.strokeStyle=palette[i]
    ctx.lineWidth=i===0?2.2:1.9
    ctx.lineJoin='round'
    ctx.setLineDash(i===0?[]:i===1?[5,3]:[2,3])
    ctx.beginPath()
    for(let j=0;j<list.length;j++)ctx.lineTo(left+(end-left)*j/(list.length-1),mid-list[j]*scale)
    ctx.stroke()
    if(!large){
      ctx.fillStyle=palette[i]
      ctx.beginPath()
      ctx.arc(end,mid-list.at(-1)*scale,2.7,0,2*Math.PI)
      ctx.fill()
    }
  }
  ctx.setLineDash([])
}
let gridLang
function scoreGrid(){
  const table=get('scores'),shape=get('caseShape').value,action=select.value
  if(!metrics.pairs)return
  if(gridLang!==lang){
    gridLang=lang
    table.replaceChildren()
    const insert=(row,title,scope)=>{
      const th=document.createElement('th')
      th.scope=scope;th.textContent=title;row.append(th)
    }
    const head=table.createTHead().insertRow()
    insert(head,t('shape'),'col')
    const actions=[...select.options].map(o=>o.value)
    for(const k of actions)insert(head,t(k),'col')
    const body=table.createTBody()
    for(const option of get('caseShape').options){
      const key=option.value,row=body.insertRow()
      insert(row,t(key),'row')
      for(const k of actions){
        const cell=row.insertCell(),btn=document.createElement('button')
        const result=metrics.pairs[key+'/'+k]
        btn.textContent=result['v2.1'].toFixed(3)
        btn.title=t(key)+' · '+t(k)+' · '+btn.textContent+' mm'
        btn.setAttribute('aria-label',btn.title)
        btn.dataset.code=key+'/'+k
        const amount=Math.min(1,result['v2.1']/.8)
        btn.style.background='hsl(223, 83%, '+(98-44*amount)+'%)'
        btn.style.color=amount>.69?'#fff':'#102345'
        btn.onclick=()=>{
          select.value=k;get('caseShape').value=key
          benchmark()
          if(innerWidth<761)get('comparison').scrollIntoView({block:'center',behavior:reduced.matches?'instant':'smooth'})
        }
        cell.append(btn)
      }
    }
  }
  const code=shape+'/'+action
  for(const b of table.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.code===code))
  const result=metrics.pairs[code]
  get('focusScore').textContent=[t(shape),t(action),'v2.1 '+result['v2.1'].toFixed(3)+' mm',
    'v2.0 '+result.v2.toFixed(3)+' mm'].join('  ·  ')
}
function benchmark(){
  if(testing.hidden||!metrics||!traces)return
  const clip=traces[get('caseShape').value]?.[select.value]
  if(!clip)return
  scoreGrid()
  get('axname').textContent=clip.axis+' · mm'
  get('comparison').setAttribute('aria-label',t('response')+' · '+t(select.value))
  chart(get('comparison'),[clip['v2.1'],clip.teacher,clip.v2],true)
  const result=metrics.challenge
  get('metric').textContent=t('metric')+' · v2 '+result['v2.1'].toFixed(3)+' mm · v2.0 '+result.v2.toFixed(3)+' mm'
}
get('more').onclick=()=>{
  testing.hidden=!testing.hidden
  get('more').setAttribute('aria-expanded',String(!testing.hidden))
  labels()
  benchmark()
  if(!testing.hidden)testing.scrollIntoView({block:'nearest',behavior:reduced.matches?'instant':'smooth'})
}
select.onchange=benchmark
get('caseShape').onchange=benchmark

function setEnabled(on){
  enabled=on
  nextRefresh=true
  labels()
}
function setPlaying(v){playing=v;labels()}
state.onclick=()=>setEnabled(!enabled)
get('play').onclick=()=>setPlaying(!playing)
function choose(action){
  if(!motion)return
  motion.choose(action)
  setPlaying(true)
  rows('[data-action]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.action===action)))
}
for(const el of rows('[data-action]'))el.onclick=()=>choose(el.dataset.action)
for(const el of rows('[data-mode]'))el.onclick=()=>{
  mode=Number(el.dataset.mode)
  nextRefresh=true
  get('scale').hidden=mode!==2
  rows('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b===el)))
}
get('reset').onclick=()=>{view?.reset();nextRefresh=true}
get('in').onclick=()=>{view?.zoom(1.12);nextRefresh=true}
get('out').onclick=()=>{view?.zoom(1/1.12);nextRefresh=true}
press.onclick=()=>{
  if(!motion)return
  motion.impulse=55
  setEnabled(true)
  setPlaying(true)
}
const material={softness:[.54,.54],support:[.38,.38]}
let materialSide='both'
function syncMaterial(){
  for(const [key,val] of [['softness','sval'],['support','pval']]){
    const slider=get(key),pair=material[key],both=materialSide==='both'
    const current=both?(pair[0]+pair[1])*.5:pair[+materialSide]
    slider.value=Math.round(current*100)
    slider.style.setProperty('--pct',slider.value+'%')
    const mixed=both&&pair[0]!==pair[1]
    get(val).value=mixed?'–':slider.value+'%'
    slider.setAttribute('aria-valuetext',mixed?t('varies'):get(val).value)
  }
}
for(const el of rows('[data-material]'))el.onclick=()=>{
  materialSide=el.dataset.material
  rows('[data-material]').forEach(b=>b.setAttribute('aria-pressed',String(el===b)))
  if(materialSide!=='both')changeGraph('bilateral',axis)
  syncMaterial()
}
for(const key of ['softness','support']){
  const slider=get(key)
  slider.oninput=()=>{
    for(let i=0;i<2;i++)if(materialSide==='both'||+materialSide===i)material[key][i]=+slider.value/100
    syncMaterial()
    if(!playing)setPlaying(true)
    nextRefresh=true
  }
}
syncMaterial()
canvas.addEventListener('pointerdown',e=>{
  if(!motion||tracking||!e.isPrimary||e.button!==0)return
  const hit=view.hit(e.offsetX,e.offsetY)
  canvas.setPointerCapture(e.pointerId)
  tracking={id:e.pointerId,x:e.clientX,y:e.clientY,hit}
  if(hit){
    setEnabled(true);setPlaying(true)
    side=hit.side
    spot=hit.point
    motion.impulse=0
    motion.contact={...hit,x:0,y:0,z:-28}
  }
})
canvas.addEventListener('pointermove',e=>{
  if(tracking?.id!==e.pointerId)return
  const dx=e.clientX-tracking.x,dy=e.clientY-tracking.y
  if(tracking.hit){
    const k=640/canvas.clientHeight
    const ratio=Math.min(1,39/Math.max(.01,Math.hypot(dx,dy)*k))
    const {right,up}=tracking.hit
    const dxLocal=right?dx*right.x-dy*up.x:dx
    const dyLocal=up?dx*right.y-dy*up.y:-dy
    Object.assign(motion.contact,{x:k*dxLocal*ratio,y:k*dyLocal*ratio,z:-22-10*e.pressure})
  }else{
    view.rotate(dx*.009,dy*.007)
    tracking.x=e.clientX;tracking.y=e.clientY
  }
  nextRefresh=true
})
function release(e){
  if(tracking?.id!==e.pointerId)return
  tracking=spot=motion.contact=null
  nextRefresh=true
}
for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,release)
canvas.addEventListener('keydown',e=>{
  if(!motion)return
  const move={ArrowLeft:[.12,0],ArrowRight:[-.12,0],ArrowUp:[0,.1],ArrowDown:[0,-.1]}
  if(move[e.key])view.rotate(...move[e.key])
  else if(e.key===' ')get('play').click()
  else if(e.key==='Enter')press.click()
  else return
  e.preventDefault()
  nextRefresh=true
})

let previous=0,lag=0,frames=0,period=0,plotTime=0
function advance(){
  motion.advance(material.softness,material.support)
  recordFields()
  const held=motion.impulse>0
  if(held!==active){active=held;labels()}
}
function draw(now){
  const dt=previous?Math.min(.1,(now-previous)*.001):0
  previous=now
  let changed=nextRefresh
  if(playing){
    lag+=dt
    while(lag>=1/HZ){
      advance()
      lag-=1/HZ
      changed=true
    }
  }
  if(changed){
    if(!view.map)document.querySelector('.floor').style.opacity=String(Math.max(0,1-(Math.abs(motion.stance[0])+Math.abs(motion.stance[1]))/60))
    view.draw(motion,mode,enabled,spot)
    frames++
    if(now-plotTime>=32||nextRefresh){
      readGraph()
      chart(curve,[high,low])
      plotTime=now
    }
    nextRefresh=false
  }
  if(now-period>950){
    get('fps').textContent=playing?Math.round(1000*frames/(now-period))+' fps':''
    period=now;frames=0
  }
  requestAnimationFrame(draw)
}

async function read(url,format){
  const response=await fetch(url)
  if(!response.ok)throw Error('HTTP '+response.status+' '+url)
  return response[format]()
}
async function main(){
  const [bytes,geo,stats,lines,domain]=await Promise.all([
    read('./model.safetensors','arrayBuffer'),read('./form.glb','arrayBuffer'),
    read('./evaluation.json','json'),read('./traces.json','json'),read('./studio-domain.json','json')
  ])
  metrics=stats
  traces=lines
  weightSize=bytes.byteLength
  get('weight').textContent=' · '+(weightSize/1000).toFixed(1)+' kB'
  const net=new SoftMotion(bytes,domain)
  const preset=scenePreset(location.search)
  motion=new Motion(net,preset.action)
  const load=get('load'),requested=new URLSearchParams(location.search).get('load')
  if([...load.options].some(o=>o.value===requested))load.value=requested
  function changeLoad(){
    motion.setLoad(load.value,recordSide)
    get('loadTip').dataset.t=load.value+'Tip'
    get('loadTip').textContent=t(load.value+'Tip')
    nextRefresh=true
  }
  changeLoad()
  load.onchange=()=>{
    changeLoad()
    const url=new URL(location.href)
    url.searchParams.set('load',load.value)
    history.replaceState(null,'',url)
  }
  view=createView(canvas,geo)
  if(view.map){
    document.querySelector('.modes').hidden=true
    document.querySelector('.viewbtns').hidden=true
    get('hint').querySelector('span').textContent=t('maps')
  }
  // Replay a named starting example before drawing, including on reduced motion.
  panels.chooseProfile(preset.shape)
  if(preset.pose!=='upright')panels.choosePose(preset.pose)
  choose(preset.action)
  setPlaying(!reduced.matches)
  document.querySelector('[data-tab="'+preset.panel+'"]').click()
  if(!view.map)document.querySelector('[data-mode="'+preset.mode+'"]').click()
  changeGraph(bilateral?'bilateral':'regions',preset.axis)
  for(let i=0;i<198;i++)advance()
  new ResizeObserver(()=>{
    view.resize();link();benchmark();nextRefresh=true
  }).observe(get('viewer'))
  window.addEventListener('resize',()=>{link();benchmark();nextRefresh=true})
  get('loading').hidden=true
  document.querySelector('.controls').inert=false
  document.addEventListener('visibilitychange',()=>{previous=period=frames=lag=0})
  benchmark()
  period=performance.now()
  requestAnimationFrame(draw)
}
document.querySelector('.controls').inert=true
main().catch(e=>{
  console.error(e)
  get('loading').textContent=t('error')
})

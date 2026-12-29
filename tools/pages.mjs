import {readFile, writeFile, mkdir} from 'node:fs/promises'
import {SoftMotion, STUDIO_REST} from '../web/softmotion.js'
import {pool} from '../web/hybrid.js'
import {text,languages} from '../web/words.js'

const base='https://trend29999.github.io/yuzu-softmotion/'
const source='https://github.com/trend29999/yuzu-softmotion'
const page=language=>base+(language==='en'?'':language+'/')
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const title={
  en:'Yuzu SoftMotion 2.1 | Interactive 3D motion lab for Goddess Collection',
  zh:'Yuzu SoftMotion 2.1 软组织动画演示 | 女神系列 · 水星柚 3D 工作室',
  ja:'Yuzu SoftMotion 2.1 軟部組織アニメーション | 女神コレクション・水星のゆず'
}
const summary={
  en:'Compare land, immersion, forearm support and adaptive springs on a 3D dress form. Test a 60 Hz neural model from the Mercury Yuzu studio in Goddess Collection.',
  zh:'暂停动作，比较陆地、浸水、前臂承重和自适应弹簧混合的效果。用三维人台体验来自 Goddess Collection 水星柚工作室的 60 Hz 神经网络。',
  ja:'3D トルソーで陸上、水中、前腕支持、適応ブレンドを比較。Goddess Collection の水星のゆずに使われる 60 Hz モデルをブラウザで試せます。'
}
async function trace(out){
  const bytes=await readFile(out+'/model.safetensors')
  const net=new SoftMotion(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),
    JSON.parse(await readFile(out+'/studio-domain.json')))
  const paths=['#254dd7','#00847f','#ad5a14'].map((color,k)=>{
    const s=net.stream(),x=Float32Array.from(STUDIO_REST)
    x[22]=+(k===1)
    x[23]=+(k===2)
    s.equilibrium(x,true)
    const points=[]
    for(let i=0;i<=96;i++){
      x[1]=-14*Math.exp(-(((i-60)/4)**2))
      const value=pool(s.step(x),1).length()*1000
      if(i>=36)points.push((35+(i-36)*7.5)+','+(159-3.6*value).toFixed(3))
    }
    return '<polyline stroke="'+color+'" points="'+points.join(' ')+'"/>'
  })
  return '<svg viewBox="0 0 500 177" aria-hidden="true">'+
    [0,10,20,30,40].map(n=>'<path d="M35 '+(159-n*3.6)+'h450"/><text x="5" y="'+(164-n*3.6)+'">'+n+'</text>').join('')+
    '<text x="35" y="176">0 s</text><text x="462" y="176">1 s</text>'+paths.join('')+'</svg>'
}

export async function pages(out){
  const template=await readFile('web/index.html','utf8')
  const chart=await trace(out)
  const links=languages.map(l=>'<link rel="alternate" hreflang="'+l+'" href="'+page(l)+'">').join('\n')
  const map=[]
  for(const lang of languages){
    const url=page(lang)
    const markup={
      '@context':'https://schema.org','@type':'SoftwareSourceCode',name:'Yuzu SoftMotion',
      version:'2.1.0',description:summary[lang],url,codeRepository:source,
      programmingLanguage:['JavaScript','Python'],inLanguage:lang,
      author:{'@type':'Organization',name:'uncensorcloud',url:'https://uncensorcloud.com/'},
      isPartOf:{'@type':'CreativeWork',name:'Goddess Collection',url:'https://uncensorcloud.com/goddess-collection/'}
    }
    const meta='<title>'+esc(title[lang])+'</title>\n'+
      '<meta name="description" content="'+esc(summary[lang])+'">\n'+
      '<link rel="canonical" href="'+url+'">\n'+links+'\n'+
      '<link rel="alternate" hreflang="x-default" href="'+base+'">\n'+
      '<meta property="og:title" content="'+esc(title[lang])+'">\n'+
      '<meta property="og:description" content="'+esc(summary[lang])+'">\n'+
      '<meta property="og:url" content="'+url+'">\n'+
      '<meta property="og:image" content="'+base+'preview.png">\n'+
      '<meta name="twitter:card" content="summary_large_image">\n'+
      '<script type="application/ld+json">'+JSON.stringify(markup)+'</script>'
    let html=template.replace('<html lang="en">','<html lang="'+lang+'">')
      .replace(/<meta name="description"[^\n]+\n<title>.*?<\/title>/,meta)
      .replace(/(data-t="([^"]+)">)[^<]*/g,(_,prefix,key)=>prefix+esc(text(key,lang)))
      .replace('<!-- computed trace -->',chart)
      .replaceAll('lang=en&amp;','lang='+lang+'&amp;')
    if(lang!=='en'){
      html=html.replace('<head>','<head>\n<base href="../">')
        .replace('https://uncensorcloud.com/goddess-collection/','https://uncensorcloud.com/'+lang+'/goddess-collection/')
        .replace('href="https://uncensorcloud.com/goddess-collection/','href="https://uncensorcloud.com/'+lang+'/goddess-collection/')
    }
    const path=out+(lang==='en'?'':'/'+lang)
    await mkdir(path,{recursive:true})
    await writeFile(path+'/index.html',html)
    map.push('<url><loc>'+url+'</loc></url>')
  }
  await writeFile(out+'/sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+map.join('\n')+'\n</urlset>\n')
}

// Bundle the static demo with no third-party network requests.
import {build} from 'esbuild'
import {mkdir,copyFile,readFile,writeFile} from 'node:fs/promises'
import {pages} from './pages.mjs'
const out='work/site'
await mkdir(out,{recursive:true})
await build({entryPoints:['web/demo.js'],bundle:true,format:'esm',target:'es2022',minify:true,
  legalComments:'inline',outfile:out+'/demo.js'})
for(const [source,target] of [
  ['web/index.html','index.html'],['web/icon.svg','icon.svg'],['web/style.css','style.css'],
  ['assets/form.glb','form.glb'],['studio/yuzu-softmotion-studio.safetensors','model.safetensors'],
  ['studio/studio-domain.json','studio-domain.json'],
  ['reports/studio-benchmark.json','evaluation.json'],['reports/studio-traces.json','traces.json'],
  ['node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2','manrope.woff2']
])await copyFile(source,out+'/'+target)
const notice=await Promise.all(['three','@fontsource-variable/manrope'].map(async id=>
  id+'\n\n'+(await readFile('node_modules/'+id+'/LICENSE','utf8'))))
await writeFile(out+'/THIRD_PARTY.txt',notice.join('\n\n'))
await writeFile(out+'/.nojekyll','')
await copyFile('assets/preview.png',out+'/preview.png')
await copyFile('web/studio.css',out+'/studio.css')
await pages(out)
console.log('Built '+out)

const {buildSync}=require('esbuild'),fs=require('fs');
const js=buildSync({entryPoints:['gallery.js'],bundle:true,minify:true,write:false,legalComments:'none',target:'es2020'}).outputFiles[0].text
const license=fs.readFileSync(require.resolve('three').replace('build/three.cjs','LICENSE'),'utf8')
fs.writeFileSync('index.html',fs.readFileSync('shell.html','utf8').replace('/* bundle */',()=> '/* '+license+' */\n'+js.replaceAll('</script','<\\/script')))

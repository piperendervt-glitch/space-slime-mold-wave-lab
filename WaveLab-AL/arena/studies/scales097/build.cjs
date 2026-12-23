// No external dependencies; run with node build.cjs.
const fs = require('node:fs'),path=require('node:path');
const read = name=>fs.readFileSync(path.join(__dirname,name),'utf8');
let html=read('index.in');
for (const [tag,filename] of Object.entries({STYLE:'style.css',ORBIT:'orbit.js',MODEL:'model.js',BODY:'bodyview.js',SECTION:'section.js',MOON:'moonview.js',APP:'app.js'})) {
  const value=read(filename);
  if(filename.endsWith('.js'))new Function(value);
  if (value.toLowerCase().includes('</script')) throw new Error(filename);
  const marker='/*'+tag+'*/';
  if(!html.includes(marker))throw new Error(marker);
  html=html.replace(marker,()=>value);
}
if(html.includes('\uFFFD'))throw new Error('encoding');
const dest=path.join(__dirname,'LUNA60-Scales097.html');
fs.writeFileSync(dest,html,'utf8');
console.log(dest,Buffer.byteLength(html));

'use strict';
const fs=require('node:fs'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
function browser(file,namespace,sub=''){
 const src=read(file).replace("const N=require('./network.cjs'),","const N=Network,").replace('module.exports=','return ');
 return 'const '+namespace+'=(()=>{\n'+src+'\n})();\n';
}
const fit=require('./fit-result.json');
const result={variants:fit.variants};
for(const [key,suffix,name] of [['B','','local'],['C','-C','qualified']]){
 const {groups,selected}=JSON.parse(read('report'+suffix+'.json'));
 const rows=JSON.parse(read(name+'.json'));
 result[key]={groups,selected,profile:JSON.parse(read('profile'+suffix+'.json')),long:rows.find(x=>x.name==='spin160'),fixed:rows.find(x=>x.name==='blocked')};
}
const src=[browser('network.cjs','Network'),browser('bench.cjs','Bench'),read('microview.js'),read('webview.js'),
 'const Data='+JSON.stringify(result)+';',read('interface.js')].join('\n');
const page=read('index.in.html').replace('/*ENGINE*/',()=>src);
fs.writeFileSync(path.join(__dirname,'LUNA60-Mesh107.html'),page);

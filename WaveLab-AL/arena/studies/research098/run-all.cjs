'use strict';
// Rebuild the study in order. Only the products of this directory are replaced.
const {spawnSync}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path');
const tasks=['study.cjs','clock099.cjs','physical100.cjs','rigid101/study.cjs','rigid101/closed.cjs',
 'rigid101/balance.cjs','rigid101/trim.cjs','rigid101/holdout.cjs','rigid101/timing.cjs','groups102/run.cjs',
 'body103/run.cjs','body103/wave40.cjs','extensions.cjs','build.cjs'];
const tests=['core.test.cjs','rigid101/rigid.test.cjs','rigid101/closed.test.cjs',
 'rigid101/balance.test.cjs','groups102/run.test.cjs','body103/body.test.cjs'];
function exec(args){
 const result=spawnSync(process.execPath,args,{stdio:'inherit',cwd:__dirname});
 if(result.error)throw result.error;
 if(result.status!==0)throw Error('stage failed '+args.join(' '));
}
if(process.argv.includes('--tests'))exec(['--test','--test-concurrency=2',...tests]);
else if(process.argv.length===2){
 for(const file of tasks){console.log('\n'+file);exec([file])}
 exec(['--test','--test-concurrency=2',...tests]);
}else throw Error('Use node run-all.cjs or node run-all.cjs --tests');

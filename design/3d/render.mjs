import p from 'puppeteer-core';import fs from 'fs';import {pathToFileURL} from 'url';
const jobs=JSON.parse(fs.readFileSync(process.argv[2]));
const b=await p.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--allow-file-access-from-files','--use-angle=metal','--ignore-gpu-blocklist'],userDataDir:process.cwd()+'/prof'});
const g=await b.newPage();g.on('console',m=>console.log(m.text()));g.on('pageerror',e=>console.log('ERR',e.message));await g.goto(pathToFileURL('page.html').href);await g.waitForFunction('window.ready',{timeout:30000});
for(const [out,name,o] of jobs){const u=await g.evaluate((n,o)=>window.render(n,o),name,o);fs.writeFileSync(out,Buffer.from(u.split(',')[1],'base64'))}
await b.close();

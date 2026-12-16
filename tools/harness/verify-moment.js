const puppeteer=require('puppeteer-core');
const BASE=process.argv[2], ID=process.argv[3], T=parseFloat(process.argv[4]), OUT=process.argv[5];
(async()=>{
  const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required']});
  const p=await b.newPage(); await p.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
  await p.goto(BASE+'index.html?x='+Date.now(),{waitUntil:'domcontentloaded',timeout:45000});
  await new Promise(r=>setTimeout(r,6500));
  const data=await p.evaluate(()=>fetch('data.json?v='+Date.now(),{cache:'no-store'}).then(r=>r.json()));
  const it=data.issues.find(i=>i.id===ID);
  await p.evaluate(o=>window.MinaSync.open(o), Object.assign({},it,{preferSync:true,t:0,page:0}));
  await new Promise(r=>setTimeout(r,11000));
  await p.evaluate(x=>{const a=window.MinaSync.getAudio(); a.muted=true; a.play().catch(()=>{}); a.currentTime=x;}, T);
  await new Promise(r=>setTimeout(r,4500));
  const st=await p.evaluate(()=>({pg:(document.getElementById('rPageNo')||{}).textContent, txt:((document.getElementById('rPage')||{}).innerText||'').slice(0,400)}));
  console.log(ID,'|',st.pg,'|',st.txt.replace(/\n/g,' ').slice(0,160));
  await p.screenshot({path:OUT});
  await b.close();
})();

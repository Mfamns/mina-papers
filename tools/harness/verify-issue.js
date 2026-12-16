const puppeteer=require('puppeteer-core');
const BASE='https://mfamns.github.io/mina-papers/';
(async()=>{
  const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required']});
  const p=await b.newPage(); await p.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
  await p.goto(BASE+'index.html?x='+Date.now(),{waitUntil:'domcontentloaded',timeout:45000});
  await new Promise(r=>setTimeout(r,6500));
  const data=await p.evaluate(()=>fetch('data.json?v='+Date.now(),{cache:'no-store'}).then(r=>r.json()));
  const it=data.issues.find(i=>i.id==='church-2026-12-16');
  console.log('data.json ->',it.pdf,it.audio,it.video);
  await p.evaluate(o=>window.MinaSync.open(o), Object.assign({},it,{preferSync:true,t:0,page:0}));
  await new Promise(r=>setTimeout(r,11000));
  for (const t of [76.5, 114.5]) {
    await p.evaluate(x=>{const a=window.MinaSync.getAudio(); a.muted=true; a.play().catch(()=>{}); a.currentTime=x;}, t);
    await new Promise(r=>setTimeout(r,4500));
    const st=await p.evaluate(()=>({pg:(document.getElementById('rPageNo')||{}).textContent, tm:(document.getElementById('rTime')||{}).textContent, dur:window.MinaSync.getAudio().duration, txt:((document.getElementById('rPage')||{}).innerText||'').replace(/\n/g,' ').slice(0,70)}));
    console.log(t,'->',st.pg,'|',st.tm,'| dur',st.dur.toFixed(2),'|',st.txt);
    await p.screenshot({path:'/downloads/audit/ch16v2-'+Math.round(t)+'.png'});
  }
  await b.close();
})();

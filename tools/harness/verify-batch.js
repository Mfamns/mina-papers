const puppeteer=require('puppeteer-core');
const BASE=process.argv[2]||'http://127.0.0.1:8099/';
const IDS=[['daily-2026-12-16','daily'],['science-2026-12-15','science'],['economy-2026-12-16','eco']];
(async()=>{
  const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required']});
  const p=await b.newPage(); await p.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
  await p.goto(BASE+'index.html?x='+Date.now(),{waitUntil:'domcontentloaded',timeout:40000});
  await new Promise(r=>setTimeout(r,6000));
  const data=await p.evaluate(()=>fetch('data.json?v='+Date.now(),{cache:'no-store'}).then(r=>r.json()));
  for(const [id,tag] of IDS){
    const it=data.issues.find(i=>i.id===id); if(!it){console.log(tag,'missing');continue;}
    await p.evaluate(o=>window.MinaSync.open(o), Object.assign({},it,{preferSync:true,t:0,page:0}));
    await new Promise(r=>setTimeout(r,11000));
    await p.evaluate(()=>{const a=window.MinaSync.getAudio(); a.muted=true; a.play().catch(()=>{}); a.currentTime=Math.floor(a.duration*0.45)||30;});
    await new Promise(r=>setTimeout(r,4000));
    const st=await p.evaluate(()=>({pg:(document.getElementById('rPageNo')||{}).textContent, txt:((document.getElementById('rPage')||{}).innerText||'').slice(0,300)}));
    console.log(tag,'|',st.pg,'|',st.txt.replace(/\n/g,' ').slice(0,90));
    await p.screenshot({path:'/downloads/audit/v340-'+tag+'.png'});
    await p.evaluate(()=>{const x=document.querySelector('.rclose,.reader .close,#rClose'); if(x) x.click();});
    await new Promise(r=>setTimeout(r,1500));
  }
  await b.close();
})();

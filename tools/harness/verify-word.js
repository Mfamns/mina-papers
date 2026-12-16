const puppeteer=require('puppeteer-core');
const BASE=process.argv[2]||'http://127.0.0.1:8099/';
(async()=>{
  const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required']});
  const p=await b.newPage(); await p.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
  await p.goto(BASE+'index.html?x='+Date.now(),{waitUntil:'domcontentloaded',timeout:40000});
  await new Promise(r=>setTimeout(r,6000));
  const data=await p.evaluate(()=>fetch('data.json?v='+Date.now(),{cache:'no-store'}).then(r=>r.json()));
  const it=data.issues.find(i=>i.id==='hymn-2026-12-17');
  await p.evaluate(o=>window.MinaSync.open(o), Object.assign({},it,{sectionName:'نشرة لحن اليوم',preferSync:true,t:0,page:0}));
  await new Promise(r=>setTimeout(r,12000));
  await p.evaluate(()=>{const a=window.MinaSync.getAudio(); a.muted=true; a.play().catch(()=>{}); a.currentTime=2382;});
  await new Promise(r=>setTimeout(r,4500));
  const st=await p.evaluate(()=>({pg:(document.getElementById('rPageNo')||{}).textContent, time:(document.getElementById('rTime')||{}).textContent,
    txt:((document.getElementById('rPage')||{}).innerText||'')}));
  console.log('page:', st.pg, '| time:', st.time);
  const hasLa = /حتى لا تنفصل/.test(st.txt), hasMadkhal = /مدخلًا مستقلًا/.test(st.txt);
  console.log('has "حتى لا تنفصل":', hasLa, '| has "مدخلًا مستقلًا":', hasMadkhal);
  await p.screenshot({path:'/downloads/audit/hymn-fix-'+(BASE.includes('github')?'live':'local')+'.png'});
  await b.close();
})();

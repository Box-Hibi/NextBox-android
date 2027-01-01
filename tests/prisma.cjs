// Run with Node 20+ and Playwright installed. No external network is used.
const { chromium } = require('playwright');
const path = require('node:path');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || undefined,
    args: process.env.NYX_LOW_MEMORY ? ['--disable-gpu','--in-process-gpu','--single-process','--no-proxy-server'] : []
  });
  try {
    const page = await browser.newPage({viewport:{width:400,height:840},hasTouch:true,isMobile:true});
    const errors = [];
    page.on('pageerror', e => {console.log('JSERR',e.stack);errors.push(e.message)});
    page.on('console',e=>{if(e.type()==='error')console.log('ERR',e.text().slice(0,170))});
    page.on('response',r=>{if(r.url().includes('catalog.json'))console.log('CATALOG',r.status())});
    page.setDefaultTimeout(5000);
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      // Local dimension-only fixtures exercise real image decoding. Never access the network.
      if (url.pathname.startsWith('/app-icon/')||url.pathname.startsWith('/card/')||url.pathname.startsWith('/art/')||url.pathname.startsWith('/pic/')||url.hostname === 'lh3.googleusercontent.com') {
        const size=url.pathname.startsWith('/art/')||url.pathname.includes('1200')?1200:96;
        if(size===1200&&url.pathname.startsWith('/fallback'))return route.abort();
        return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="'+size+'" height="'+size+'" viewBox="0 0 100 100"><rect width="100" height="100" fill="#3b2251"/><circle cx="55" cy="41" r="35" fill="#ff855e"/><path d="M0 42 L50 71 L100 22 V100 H0Z" fill="#a4496a"/></svg>'});
      }
      if (url.hostname !== 'nyxbox.invalid') return route.abort();
      if (url.pathname==='/world.html')return route.fulfill({path:path.resolve(__dirname,'../Nextbox-Radio.html')});
      if (url.pathname==='/catalog.json')return route.fulfill({path:path.resolve(__dirname,'../radio/catalog.json')});
      return route.fulfill({ path:path.resolve(__dirname,'../app/src/main/assets',path.basename(url.pathname)) });
    });
    await page.addInitScript(() => {
      window.commandsSent=[];
      window.Nyx={send:(cmd,payload)=>commandsSent.push([cmd,JSON.parse(payload)])};
    });
    await page.goto('https://nyxbox.invalid/index.html');
    const click = async (cmd,arg,scope='') => page.locator(scope+' [data-do="'+cmd+'"]'+(arg==null?'':'[data-a="'+arg+'"]')).first().click();
    const call = (name,arg) => page.evaluate(([n,v])=>receive(n,v),[name,arg]);
    const last = () => page.evaluate(()=>commandsSent.filter(([key])=>!['texture','surface'].includes(key)).at(-1));
    const value = f => page.evaluate(f);
    const sample=['Cielo','Lluvia','Luz'].map((title,i)=>({title,artist:'Prueba',duration:40,id:'https://www.youtube.com/watch?v=NyxTest000'+i,source:'YouTube',kind:'song',clip:i===2}));
    sample[0].cover='https://lh3.googleusercontent.com/art=w96-h96';
    await value(()=>{db.started=true;db.motion=false;draw(true)});
    const pack=require('../store/prisma-glass.json');
    // Catalog entries carry metadata only. The store downloads the layout separately.
    const {id,name,version,description,accent,minCode}=pack;
    const listing={id,name,version,description,accent,minCode};
    await call('store',{linked:true,username:'Test',items:[listing]});
    await value(()=>commands.storeOpen());
    await call('store',{linked:true,username:'Test',items:[listing]});
    await click('storeDetail',pack.id);
    await click('storeInstall',pack.id);
    assert.deepEqual(await last(),['store',{op:'install',id}]);
    await call('store',{type:'pack',id:pack.id,pack});
    await click('applyPack',pack.id);
    await page.evaluate(items=>{
      close();db.history=items;queue=items;state={...state,idx:0,dur:40000,ms:12000,play:true,playing:true};
      feed.home=[{title:'Radio',items}];draw(true)
    },sample);
    assert.ok(await value(()=>prismaOn()&&!!document.querySelector('.prismTile')));
    await value(()=>{
      const preference=db.liquidMax;
      if(!glassMax.enabled())throw Error('Prisma no activó el cristal');
      glassMax.toggle();
      if(glassMax.enabled()||db.liquidMax!==preference)throw Error('Ajuste de cristal compartido');
      glassMax.toggle();
      full()
    });
    for(const [width,height] of [[400,840],[320,610],[412,915],[800,400]]){
     await page.setViewportSize({width,height});
     await page.locator('.prismDial').waitFor();
     assert.ok(await value(()=>{
       const dial=document.querySelector('.prismDial'),dock=document.querySelector('.dock');
       if(dial.getBoundingClientRect().bottom>dock.getBoundingClientRect().top+1)return false;
       return [...dial.querySelectorAll('button.icon')].every(el=>{
         const r=el.getBoundingClientRect();
         return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
       })
     }),'Controles accesibles en '+width+'x'+height);
     console.log(width,await value(()=>[...document.querySelectorAll('.prismDial button.icon,#cover,.prismDial,.dock')].map(b=>{let {x,y,width,height}=b.getBoundingClientRect();return [b.dataset.do||b.className,...[x,y,width,height].map(Math.round)]})));
    }
    await page.setViewportSize({width:400,height:840});
    let b=await page.locator('.prismDial').boundingBox();
    await page.mouse.move(b.x+b.width*.5,b.y+b.height*.34);
    await page.mouse.down();
    await page.mouse.move(b.x+b.width*.765,b.y+b.height*.494,{steps:4});
    await page.mouse.up();
    console.log(await last()); assert.equal((await last())[0],'seek');
    assert.ok(Math.abs((await last())[1].ms-30000)<300);
    await click('next',null,'.prismDial');assert.equal((await last())[0],'next');
    await value(()=>{state.idx=1;state.ms=22000;full(true);progress()});
    assert.ok(await value(()=>document.querySelector('.trackTitle').textContent==='Lluvia'));
    await value(()=>{state.video=true;full(true)});
    assert.ok(await value(()=>!document.querySelector('.prismDial')&&!!document.querySelector('#cover.video')));
    await value(()=>{state.video=false;full(true)});
    await click('lyrics',null,'.prismDial');
    assert.equal(await value(()=>dialog),'lyrics');
    await value(()=>{close();hidePlayer(true);commands.removePack('prisma-glass');receive('store',{linked:false})});
    assert.ok(await value(()=>!activePack()&&!document.body.classList.contains('prisma')));
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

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

    const v1={...require('../store/litoral.json'),id:'test-sin-codigo',name:'Costa'};
    const v2={...v1,version:2,engine:{...v1.engine,material:'glass',cover:'dial',home:[
      {type:'text',title:'<em>Texto sin HTML</em>',size:'display'},
      {type:'collection',source:'recent',view:'glass',limit:3,title:'Recientes'}]}};
    const install=async pack=>{
      const {id,name,version,accent}=pack;
      const catalog={linked:true,username:'Test',items:[{id,name,version,accent}]};
      await call('store',catalog);
      await value(()=>commands.storeOpen());
      await call('store',catalog);
      await click('storeDetail',id);
      await click('storeInstall',id);
      assert.deepEqual(await last(),['store',{op:'install',id}]);
      await call('store',{type:'pack',id,pack})
    };
    await install(v1);
    await click('applyPack',v1.id);
    await page.evaluate(items=>{
      close();db.history=items;queue=items;state={...state,idx:0,dur:40000,ms:12000,play:true,playing:true};
      feed.home=[{title:'Radio',items}];draw(true)
    },sample);
    assert.ok(await value(()=>!!document.querySelector('.nx-hero .nxCard')&&activePack().version===1));
    assert.equal(await value(()=>document.querySelectorAll('nav .navitem')[1].dataset.a),'library');
    await page.setViewportSize({width:960,height:600});
    await page.locator('.nx-grid .nx-panel').waitFor();
    await page.setViewportSize({width:400,height:840});
    await page.locator('.nx-grid .nx-panel').waitFor({state:'detached'});
    await value(()=>navigate('library'));
    assert.ok(await value(()=>document.querySelector('.libQuick')&&document.body.dataset.nxLibrary==='list'));
    await value(()=>{navigate('home');full()});
    assert.equal(await value(()=>player.dataset.style),'turntable');
    assert.equal(await value(()=>document.querySelector('.transport [data-do=repeat]').style.order),'0');
    await value(()=>hidePlayer(true));
    await install(v2);
    await value(()=>close());
    assert.ok(await value(()=>activePack().version===2&&!!document.querySelector('.prismTile')));
    assert.equal(await page.locator('.nxText').innerText(),'<em>Texto sin HTML</em>');
    await value(()=>full());
    assert.equal(await page.locator('.prismDial').count(),1);
    await value(()=>hidePlayer(true));
    await install({...v2,version:3,engine:{...v2.engine,script:'unexpected'}});
    assert.equal(await value(()=>activePack().version),2);
    await page.reload();
    assert.ok(await value(()=>installedUI.some(p=>p.id==='test-sin-codigo'&&p.previous?.version===1)));
    await value(()=>{db.started=true;commands.applyPack('test-sin-codigo');close();commands.undoPack('test-sin-codigo');close()});
    assert.equal(await value(()=>activePack().version),1);
    await value(()=>{commands.removePack('test-sin-codigo');close()});
    assert.ok(await value(()=>!activePack()&&!document.body.classList.contains('nx')));
    console.log('OK NextUI install, responsive layouts, player, update, offline restore and rollback');
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

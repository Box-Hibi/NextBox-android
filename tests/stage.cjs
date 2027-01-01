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
    sample[1].cover='https://lh3.googleusercontent.com/fallback=w96-h96';

    await call('ready',true);
    await value(()=>{db.started=true;db.motion=false;close();draw();});
    const base={format:'OPUS',idx:0,dur:40000,ms:10000,play:true,playing:true,speed:1,repeat:0,queue:sample};
    await call('state',base);
    await value(()=>{close();full()});
    await click('videoOnly',null,'#player');
    assert.ok(await value(()=>commandsSent.some(([t,a])=>t==='video'&&a.loop)));
    await value(()=>db.lyrics[current().id]='[00:01]Prueba de sincronización\n[00:20]Segunda línea');
    await call('state',{...base,video:true,loopClip:true,videoReady:true});
    for(const [width,height] of [[390,850],[320,640],[740,320],[412,915]]){
      await page.setViewportSize({width,height});
      await page.waitForTimeout(250);
      const details=await value(()=>{
        const r=k=>{let el=$(k);let {x,y,width,height}=el.getBoundingClientRect();return [x,y,width,height].map(Math.round)};
        return {cover:r('#cover'),verse:r('#verse'),thumb:r('.stageThumb'),top:r('.top'),controls:r('.transport'),dock:r('#player .dock'),behind:commandsSent.filter(([c])=>c==='texture').at(-1)[1].behind};
      });
      console.log(width,height,details);
      assert.deepEqual(details.cover,[0,0,width,height]);
      assert.ok(details.behind&&details.dock[1]+details.dock[3]<=height+1);
      assert.ok(details.controls[1]>details.top[1]+details.top[3]);
      if(width<height)assert.ok(details.verse[1]<details.thumb[1]);
      assert.match(await page.locator('#verse').innerText(),/sincronización/);
      assert.equal(await value(()=>getComputedStyle($('#player')).backgroundColor),'rgba(0, 0, 0, 0)');
      assert.ok(await value(()=>['#player .transport [data-do=toggle]','#player .top [data-do=audioOnly]'].every(k=>{
        const b=$(k),r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      })));
    }
    await click('screenOptions',null,'#player');await click('clipMode','full');
    assert.ok(await value(()=>commandsSent.some(([t,a])=>t==='loopClip'&&!a.enabled)));
    await call('state',{...base,video:false});
    await call('videoMiss',{track:sample[0].id,url:sample[0].id});
    const searches=await value(()=>commandsSent.filter(([k,v])=>k==='search'&&v.token< -400000).map(([,v])=>v.token));
    assert.equal(searches.length,2);
    await call('search',{token:searches[0],data:[{...sample[1],title:'Cielo (Video oficial)'},{...sample[2],title:'Cielo reacción'}]});
    await call('search',{token:searches[1],data:[sample[2]]});
    assert.equal(await value(()=>commandsSent.filter(([k])=>k==='clip').length),1);
    assert.deepEqual(await value(()=>commandsSent.find(([k])=>k==='clip')[1]),{track:sample[0].id,url:sample[1].id,loop:false});
    await click('pcOpen',null,'#player');
    await click('pcScan');assert.ok(await value(()=>commandsSent.some(([cmd,a])=>cmd==='pc'&&a.action==='scan')));
    await call('pc',{type:'connection',status:'online',name:'Escritorio',selected:true,paired:true});
    await call('state',{...base,idx:1,remote:true,device:'Escritorio',mix:{level:40}});
    assert.equal(await value(()=>dialog),'');
    assert.equal(await page.locator('.trackTitle').innerText(),'Lluvia');
    await click('toggle',null,'#player .transport');
    assert.ok(await value(()=>commandsSent.some(([cmd])=>cmd==='toggle')));
    await click('pcOpen',null,'#player');
    assert.equal(await page.locator('.outputList .selected .outputMeter').count(),1);
    await call('pc',{type:'state',title:'Lluvia',index:0,trackId:'NyxTest0001',cover:sample[0].cover,queue:[sample[1],{title:'Sol',trackId:'NyxTest0002',cover:sample[0].cover}]});
    await click('pcQueue');
    assert.equal(await page.locator('#pcRows img').count(),2);
    assert.equal(await page.locator('#pcRows .pcRow:not(.current) img').getAttribute('src'),sample[0].cover);
    assert.equal(await value(()=>pcAlbum({cover:'https://lh3.googleusercontent.com.fake.invalid/a'})),'');
    await value(()=>pcPanel());
    await click('pcOutput','phone');
    assert.ok(await value(()=>commandsSent.some(([c,a])=>c==='pc'&&a.action==='output'&&!a.pc)));
    await call('state',base);await value(()=>{hidePlayer(true);looks('app')});
    assert.equal(await page.locator('.surfaceRow').count(),1);
    await click('surfaceOpen','floating');assert.equal(await page.locator('.orbDemo i').count(),5);
    await value(()=>{close();db.followed=[];chooseArtists()});
    for(const [width,height] of [[390,850],[320,640],[740,320],[412,915]]){
      await page.setViewportSize({width,height});
      await page.waitForTimeout(140);
      const metrics=await value(()=>{
        const list=$('#artistList'),btn=$('[data-do=finishTaste]');
        list.scrollTop=99999;
        return [list.getBoundingClientRect().bottom,btn.getBoundingClientRect().top,btn.getBoundingClientRect().bottom,innerHeight,list.scrollTop,list.clientHeight]
      });
      console.log('Artists',width,metrics);
      assert.ok(metrics[0]<=metrics[1]+1&&metrics[2]<=metrics[3]+1&&metrics[4]>0&&metrics[5]>0);
    }
    assert.ok(await page.isDisabled('[data-do=finishTaste]'));
    for(const name of ['Bad Bunny','Feid','Shakira'])await click('pickArtist',name);
    assert.ok(await page.isEnabled('[data-do=finishTaste]'));
    await page.fill('#artistQuery','Ejemplo');
    await page.waitForFunction(()=>artistTicket>0);
    const ticket=await value(()=>artistTicket);
    await call('search',{token:ticket,data:[{title:'Ejemplo',cover:sample[0].cover,kind:'artist'}]});
    await page.waitForFunction(()=>$('#artistList img')?.naturalWidth>0);
    assert.equal(await page.locator('.artistTile strong').first().innerText(),'Ejemplo');
    await click('pickArtist','Ejemplo');await click('finishTaste');
    assert.deepEqual(await value(()=>db.followed),['Bad Bunny','Feid','Shakira','Ejemplo']);
    const year=String(new Date().getFullYear());
    await call('stats',{[year+'-01']:{a:{...sample[1],seconds:70},b:{...sample[0],seconds:400}}});
    await value(()=>{replay();commands.listenReplay()});
    assert.deepEqual(await value(()=>commandsSent.filter(([k])=>k==='start').at(-1)[1].queue.map(t=>t.title)),['Cielo','Lluvia']);
    assert.deepEqual(errors,[]);
    console.log('OK');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});

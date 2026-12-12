// Synthetic satellite/radar views. No real observations or extra physics steps.
const CycloneSatellite = (()=>{
    const {clamp,smooth,hash}=CycloneStructure;
    const modes=['Off','Visible','Infrared','Radar','Microwave'];
    const legends=['','Synthetic visible · cloud brightness','Synthetic IR · estimated cloud-top temperature',
        'Synthetic radar · estimated reflectivity','Synthetic microwave · precipitation structure'];
    const N=176, tau=Math.PI*2;
    let cache=new Map(),lastBasin,legendMode=0;
    const mix=(a,b,t)=>a+(b-a)*t;
    const ring=(r,c,w)=>Math.exp(-Math.pow((r-c)/w,2));
    function lattice(i,j,seed){let h=(Math.imul(i,374761393)+Math.imul(j,668265263)+seed)|0;
        h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;}
    function noise(x,y,seed){
        const i=Math.floor(x),j=Math.floor(y),u=smooth(x-i),v=smooth(y-j);
        return mix(mix(lattice(i,j,seed),lattice(i+1,j,seed),u),
            mix(lattice(i,j+1,seed),lattice(i+1,j+1,seed),u),v);
    }
    function sample(p,x,y,tick){
        const d=p.data, r=Math.hypot(x,y),theta=Math.atan2(y,x);
        const org=Number.isFinite(d.organization)?clamp(d.organization):
            Number.isFinite(d.satOrganization)?clamp(d.satOrganization):clamp(p.maximum/120,0.25,1);
        const seed=String(p.storm&&p.storm.id)+':'+String(p.storm&&p.storm.birthTime)+':'+p.basin.seed;
        const seedNumber=hash(seed)*4294967296;
        const phase=-tick*0.055+seedNumber/4294967296*tau;
        const sx=Number(d.satShearX)||0,sy=Number(d.satShearY)||0,shear=Math.min(1,Math.hypot(sx,sy)/8);
        const asym=1-0.65*shear*(1-Math.cos(theta-Math.atan2(sy,sx)))/2;
        const n=noise(x/24,y/24,seedNumber)*0.65+noise(x/8,y/8,seedNumber)*0.35;
        const radius=Math.min(p.outer*0.58,850);
        const spiral=0.5+0.5*Math.cos(3*(theta*p.spin-Math.log(1+r/Math.max(12,p.rmw))*1.65-phase)+2.5*n);
        const envelope=Math.exp(-Math.pow(r/(radius*0.67),1.6));
        let bands=Math.pow(spiral,2.1)*envelope*(0.6+0.7*n);
        const eye=p.maximum>=64&&org>=0.65&&(d.type===TROP||d.type===SUBTROP);
        const g=p.erc||CycloneStructure.geometry(d);
        let core=eye?ring(r,p.rmw,Math.max(9,p.rmw*0.4))*g.inner:
            Math.exp(-Math.pow(r/Math.max(70,p.rmw*2),2))*(0.65+0.35*n);
        if(eye&&g.outer)core=Math.max(core,g.outer*ring(r,p.rmw*g.ratio,Math.max(11,p.rmw*0.48)));
        const eyeRadius=p.rmw*(g.outer?mix(0.57,g.ratio*0.57,smooth((CycloneStructure.age(d)-22)/22)):0.57);
        const eyeMask=eye?smooth(r/Math.max(1,eyeRadius)):1;
        const fade=1-smooth((r/radius-0.72)/0.28);
        const strength=clamp((p.maximum+10)/100,0.18,1);
        const cloud=clamp((0.42*envelope+0.56*bands+0.85*core)*asym*eyeMask*fade*strength*(0.55+0.45*org));
        const rain=clamp((0.8*bands+core)*eyeMask*asym*fade*strength);
        return {cloud,rain,ice:clamp(rain*(0.5+0.5*org)),noise:n};
    }
    const ramp=(v,stops)=>{
        v=clamp(v);const q=v*(stops.length-1),i=Math.min(stops.length-2,Math.floor(q));
        return stops[i].map((c,k)=>Math.round(mix(c,stops[i+1][k],q-i)));
    };
    function pixel(s,mode){
        if(mode===1){const v=Math.round(115+140*s.cloud);return [v,v,Math.min(255,v+5),Math.round(250*Math.pow(s.cloud,0.8))];}
        if(mode===2)return [...ramp(s.cloud,[[75,85,105],[175,180,185],[245,245,245],[246,182,32],[215,40,45],[117,35,142],[20,10,40]]),Math.round(255*Math.pow(s.cloud,0.75))];
        if(mode===3)return [...ramp(s.rain,[[35,100,170],[30,190,105],[242,222,40],[245,110,30],[220,30,50],[190,70,230]]),Math.round(255*smooth((s.rain-0.08)/0.22))];
        return [...ramp(s.ice,[[24,60,106],[40,140,175],[60,210,150],[250,218,58],[240,95,34],[230,50,150]]),Math.round(255*smooth((s.ice-0.06)/0.25))];
    }
    function texture(p,tick,mode){
        const radius=Math.min(p.outer*0.58,850);
        const key=[tick,mode,p.storm&&p.storm.id,p.storm&&p.storm.birthTime,p.maximum,p.rmw,p.outer,p.data.type,p.data.ercAge,
            p.data.satOrganization,p.data.organization,p.data.satShearX,p.data.satShearY].join('|');
        if(cache.has(key))return cache.get(key);
        const canvas=document.createElement('canvas');canvas.width=canvas.height=N;
        const ctx=canvas.getContext('2d'),img=ctx.createImageData(N,N);
        for(let y=0;y<N;y++)for(let x=0;x<N;x++){
            const px=(x+0.5-N/2)*2*radius/N,py=(y+0.5-N/2)*2*radius/N;
            if(Math.hypot(px,py)>=radius)continue;
            img.data.set(pixel(sample(p,px,py,tick),mode),(y*N+x)*4);
        }
        ctx.putImageData(img,0,0);
        const entry={canvas,radius};cache.set(key,entry);if(cache.size>40)cache.delete(cache.keys().next().value);
        return entry;
    }
    function mode(){return clamp(Math.floor(Number(simSettings.satelliteMode)||0),0,4);}
    function draw(basin,tick){
        legendMode=mode();if(!legendMode)return;
        if(lastBasin!==basin){cache.clear();lastBasin=basin;}
        const bounds=MAP_TYPES[basin.mapType].form==='earth'?MAP_TYPES[basin.mapType]:MAP_TYPES[6];
        const span=(bounds.east<bounds.west?bounds.east+360:bounds.east)-bounds.west;
        const ctx=drawingContext;ctx.save();ctx.beginPath();ctx.rect(0,0,WIDTH,HEIGHT);ctx.clip();
        // Darken the basemap for satellite contrast, keeping coastline context.
        ctx.fillStyle='rgba(8,15,27,0.52)';ctx.fillRect(0,0,WIDTH,HEIGHT);
        for(const p of WindField.profiles(basin,tick)){
            if(p.maximum<15)continue;
            const {canvas,radius}=texture(p,tick,legendMode);
            const x=p.data.pos.x,y=p.data.pos.y;
            const rx=radius*WIDTH/(span*111.195*Math.max(0.15,Math.cos(p.coord.latitude*Math.PI/180)));
            const ry=radius*HEIGHT/(Math.abs(bounds.north-bounds.south)*111.195);
            ctx.drawImage(canvas,x-rx,y-ry,rx*2,ry*2);
        }
        ctx.restore();
    }
    function legend(){
        if(!legendMode)return;
        push();noStroke();fill(12,20,33,235);rect(WIDTH-335,76,330,37,3);
        fill(235);textAlign(LEFT,CENTER);textSize(10);textStyle(NORMAL);
        text(legends[legendMode],WIDTH-328,86);
        const labels=legendMode===2?['warm','cold','coldest']:legendMode===1?['thin','thick','bright']:['weak','moderate','strong'];
        for(let i=0;i<3;i++){const c=pixel({cloud:(i+1)/3,rain:(i+1)/3,ice:(i+1)/3},legendMode);fill(c[0],c[1],c[2]);rect(WIDTH-328+i*105,96,12,10);fill(235);text(labels[i],WIDTH-312+i*105,101);}
        pop();
    }
    const baseOrder=Settings.order,baseDefaults=Settings.defaults;
    Settings.order=function(){return ['satelliteMode',...baseOrder.call(Settings)];};
    Settings.defaults=function(){return [0,...baseDefaults.call(Settings)];};
    const prev=UI.init;
    UI.init=function(){
        prev.call(UI);
        sideMenu.append(false,5,420,sideMenu.width-10,25,function(s){s.button('Satellite: '+modes[mode()],false,15);},
            function(){simSettings.setSatelliteMode((mode()+1)%modes.length);});
    };
    return {sample,pixel,draw,legend,mode,modes};
})();

// Raptor Mod 0.25.0: hourly eyewall replacement and shared cloud geometry.
// A stylized game model, not an operational intensity or satellite product.
const CycloneStructure = (()=>{
    const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
    const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
    const hash=s=>{let h=2166136261;for(const c of String(s))h=Math.imul(h^c.charCodeAt(0),16777619)>>>0;return h/4294967296;};
    const age=d=>clamp(Number(d.ercAge)||0,0,48);
    function geometry(d){
        const a=age(d);
        if(!a)return {inner:1,outer:0,ratio:1.55,stage:'Single eyewall'};
        return {inner:1-0.60*smooth((a-12)/23),outer:0.35+0.65*smooth(a/23),
            ratio:1.55+0.25*(1-smooth(a/48)),
            stage:a<=12?'Secondary eyewall forming':a<=35?'Eyewall replacement':'Outer eyewall consolidating'};
    }
    function radial(p,d){
        const basic=r=>r<=1?p.eye+(1-p.eye)*Math.pow(Math.max(0,r),0.75):Math.pow(r,-p.exponent);
        const g=p.erc;
        if(!g||!g.outer)return basic(d/p.rmw);
        const r=d/p.rmw, outer=g.ratio;
        // Interpolate through inner maximum, moat, outer maximum and normal decay.
        const norm=Math.max(g.inner,g.outer), inner=g.inner/norm, second=g.outer/norm;
        const moat=Math.min(inner,second)*0.63;
        const mid=(1+outer)/2;
        // Blend in/out so cycle initiation and completion do not jump.
        const mix=(x,y,t)=>x+(y-x)*smooth(t);
        const double=r<=1?mix(p.eye,inner,r):r<=mid?mix(inner,moat,(r-1)/(mid-1)):
            r<=outer?mix(moat,second,(r-mid)/(outer-mid)):second*Math.pow(outer/r,p.exponent);
        return mix(basic(r),double,clamp(g.outer/0.55));
    }
    function advance(sys,u,beforeWind,beforePressure){
        if(sys.kill)return;
        const shear=u.f('shear');
        sys.satShearX=shear && Number.isFinite(shear.x)?shear.x:0;
        sys.satShearY=shear && Number.isFinite(shear.y)?shear.y:0;
        sys.satOrganization=clamp(Number(sys.organization)||0);
        const a=age(sys), cd=Math.max(0,Number(sys.ercCooldown)||0);
        sys.ercCooldown=Math.max(0,cd-1);
        const warm=sys.type===TROP && sys.lowerWarmCore>=0.65 && sys.upperWarmCore>=0.60;
        const ocean=LandInteraction.read(sys).oceanSupport;
        if(a){
            if(!warm||ocean<0.45||sys.windSpeed<55){
                sys.ercAge=0;sys.ercEligible=0;sys.ercCooldown=72;return;
            }
            const n=a+1;
            if(n<=34){
                // During competition, cap strengthening and impose gentle temporary
                // weakening; already-weaker baseline physics is never reversed.
                const loss=0.25+0.65*Math.sin(Math.PI*clamp((n-1)/34));
                sys.windSpeed=Math.min(sys.windSpeed,Math.max(0,beforeWind-loss));
                sys.pressure=Math.max(sys.pressure,beforePressure+0.45*loss);
            }
            if(n>=48){
                sys.windSize=clamp(WindField.ensure(sys)*1.55,0.5,2);
                sys.ercAge=0;sys.ercCooldown=96;sys.ercEligible=0;
            }else sys.ercAge=n;
            return;
        }
        const favorable=warm&&ocean>=0.85&&sys.windSpeed>=100&&sys.organization>=0.80&&
            u.f('SST')>=26&&Math.hypot(sys.satShearX,sys.satShearY)<5;
        sys.ercEligible=favorable?Math.min(120,(Number(sys.ercEligible)||0)+1):0;
        if(cd||sys.ercEligible<12)return;
        const storm=sys.fetchStorm();
        const chance=clamp(0.018+(sys.windSpeed-100)*0.0007,0.018,0.065);
        if(hash([sys.basin.seed,storm.id,storm.birthTime,sys.basin.tick,'erc'].join(':'))<chance)sys.ercAge=1;
    }
    function copyAdvisory(sys,adv){
        adv.ercAge=age(sys);adv.satOrganization=clamp(Number(sys.organization)||0);
        adv.satShearX=Number(sys.satShearX)||0;adv.satShearY=Number(sys.satShearY)||0;
    }
    for(const mode in ACTIVE_ATTRIBS)for(const key of ['ercAge','ercCooldown','ercEligible','satOrganization','satShearX','satShearY'])
        if(!ACTIVE_ATTRIBS[mode].includes(key))ACTIVE_ATTRIBS[mode].push(key);
    return {age,geometry,radial,advance,copyAdvisory,hash,smooth,clamp};
})();

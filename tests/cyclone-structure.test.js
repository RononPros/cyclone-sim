const test=require('node:test');
const assert=require('node:assert/strict');
const {loadSimulation}=require('./helpers/simulation');
test('ERC radial profile has two maxima and bounded winds',()=>{
    const {evaluate}=loadSimulation();
    const result=evaluate(`(()=>{const g=CycloneStructure.geometry({ercAge:23});
        const p={eye:0.08,rmw:40,exponent:0.5,erc:g};
        const f=r=>CycloneStructure.radial(p,r);
        return [f(40),f(40*(1+g.ratio)/2),f(40*g.ratio),f(0),f(300)]})()`);
    assert.ok(result[0]>result[1]&&result[2]>result[1]);
    assert.ok(result.every(v=>v>=0&&v<=1));
});
test('ERC completes with larger circulation and cooldown',()=>{
    const {api,evaluate}=loadSimulation();
    const b=api.makeBasin(),s=api.makeSystem(b,-50,20,{windSpeed:115,ercAge:47,windSize:1});
    const u=api.fixedEnvironment(s);
    const structure=evaluate('CycloneStructure');
    structure.advance(s,u,115,950);
    assert.equal(s.ercAge,0);assert.equal(s.ercCooldown,96);assert.equal(s.windSize,1.55);
});
test('synthetic imagery is deterministic, bounded and exposes an eye',()=>{
    const {api,evaluate}=loadSimulation();
    const b=api.makeBasin(),s=api.makeSystem(b,-50,20,{windSpeed:125,windSize:1,satOrganization:1});
    const p=api.WindField.profile(s,s.fetchStorm()),sat=evaluate('CycloneSatellite');
    const a=sat.sample(p,p.rmw,0,12),z=sat.sample(p,0,0,12);
    assert.deepEqual(a,sat.sample(p,p.rmw,0,12));
    assert.ok(a.cloud>z.cloud&&a.rain>z.rain);
    for(let i=1;i<=4;i++)assert.ok(sat.pixel(a,i).every(v=>Number.isFinite(v)&&v>=0&&v<=255));
});

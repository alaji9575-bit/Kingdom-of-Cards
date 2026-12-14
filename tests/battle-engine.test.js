const assert = require("node:assert/strict");
global.window = global;
require("../game/engine.js");
const E = global.KingdomBattleEngine;
const card = (id, power=30, hp=100) => ({id,name:id,power,hp});
const round = (s,p1=[],p2=[]) => E.resolveRound(s,{p1,p2});

{
 let s=E.createMatch([card("a",40,40)],[card("b",40,40)]);
 s=round(s,[{cardId:"a",command:"attack",targetId:"b"}],[{cardId:"b",command:"attack",targetId:"a"}]);
 assert.equal(s.status,"draw");
}
{
 let s=E.createMatch([card("guard"),card("ally")],[card("foe",50)]);
 s=round(s,[{cardId:"guard",command:"ability",allyTargetId:"ally",effect:{type:"damageReduction",value:30,target:"ally"}}],[{cardId:"foe",command:"attack",targetId:"ally"}]);
 assert.equal(s.players.p1.units[1].hp,65);
}
{
 let s=E.createMatch([card("medic"),card("ally")],[card("foe",20)]);
 s=round(s,[],[{cardId:"foe",command:"attack",targetId:"ally"}]);
 s=round(s,[{cardId:"medic",command:"ability",allyTargetId:"ally",effect:{type:"heal",value:50,target:"ally"}}],[]);
 assert.equal(s.players.p1.units[1].hp,100);
}
{
 let s=E.createMatch([card("buff")],[card("foe")]);
 const effect={type:"powerBonus",value:10,target:"self",cooldown:2};
 s=round(s,[{cardId:"buff",command:"ability",effect}],[]);
 assert.throws(()=>round(s,[{cardId:"buff",command:"ability",effect}],[]),/فترة الانتظار/);
 s=round(s,[],[]);
 s=round(s,[{cardId:"buff",command:"ability",effect}],[]);
 assert.equal(s.players.p1.units[0].bonus,20);
}
{
 let s=E.createMatch([card("freezer")],[card("frozen",50)]);
 s=round(s,[{cardId:"freezer",command:"ability",targetId:"frozen",effect:{type:"freeze",target:"enemy"}}],[]);
 const hp=s.players.p1.units[0].hp;
 s=round(s,[],[{cardId:"frozen",command:"attack",targetId:"freezer"}]);
 assert.equal(s.players.p1.units[0].hp,hp);
}
{
 let s=E.createMatch([card("guard"),card("ally")],[card("x",20),card("y",20),card("z",20)]);
 s=round(s,[{cardId:"guard",command:"ability",effect:{type:"damageReduction",value:50,target:"self",timing:"nextRound",charges:2}}],[]);
 s=round(s,[],[{cardId:"x",command:"attack",targetId:"guard"},{cardId:"y",command:"attack",targetId:"guard"},{cardId:"z",command:"attack",targetId:"guard"}]);
 assert.equal(s.players.p1.units[0].hp,60);
}
{
 let s=E.createMatch([card("sumo",40)],[card("target",1,100)]);
 s=round(s,[{cardId:"sumo",command:"attack",targetId:"target",extraAttackPower:20,extraAttackCooldown:3}],[]);
 assert.equal(s.players.p2.units[0].hp,40);
}
{
 let s=E.createMatch([card("nicole"),card("ally")],[card("foe",20)]);
 s=round(s,[{cardId:"nicole",command:"ability",effect:{type:"powerBonus",value:10,target:"self",trigger:"allyAttacked",cooldown:1}}],[{cardId:"foe",command:"attack",targetId:"ally"}]);
 assert.equal(s.players.p1.units[0].bonus,10);
}
{
 let s=E.createMatch([card("debuffer")],[card("foe",50)]);
 s=round(s,[{cardId:"debuffer",command:"ability",targetId:"foe",effect:{type:"powerReduction",value:15,target:"enemy",timing:"nextRound"}}],[]);
 s=round(s,[],[]);
 s=round(s,[],[{cardId:"foe",command:"attack",targetId:"debuffer"}]);
 assert.equal(s.players.p1.units[0].hp,65);
}
{
 const hero={...card("hero",30,100),abilityEffect:{type:"powerBonus",value:10,target:"self",once:true,trigger:"lowHp",automatic:true}};
 let s=E.createMatch([hero],[card("enemy",70)]);
 s=round(s,[],[{cardId:"enemy",command:"attack",targetId:"hero"}]);
 s=round(s,[{cardId:"hero",command:"attack",targetId:"enemy"}],[]);
 assert.equal(s.players.p2.units[0].hp,60);
}
{
 const snail={...card("snail",15,35),abilityEffect:{type:"evade",target:"self",once:true,chance:50,automaticOnHit:true}};
 const oldRandom=Math.random;Math.random=()=>0.1;
 try {
  let s=E.createMatch([snail],[card("foe",20)]);
  s=round(s,[],[{cardId:"foe",command:"attack",targetId:"snail"}]);
  assert.equal(s.players.p1.units[0].hp,35);
 } finally {Math.random=oldRandom}
}
{
 const deadpool={...card("deadpool",45,75),abilityEffect:{type:"heal",value:10,target:"self",cooldown:2,automaticAfterHit:true}};
 let s=E.createMatch([deadpool],[card("foe",20)]);
 s=round(s,[],[{cardId:"foe",command:"attack",targetId:"deadpool"}]);
 assert.equal(s.players.p1.units[0].hp,65);
}
{
 const truck={...card("truck"),choices:{power:{effects:[{type:"powerBonus",value:25,target:"self"}]},heal:{effects:[{type:"heal",value:20,target:"ally"}]}},random:true};
 let s=E.createMatch([truck,card("ally")],[card("foe",20)]);
 s.players.p1.units[1].hp=50;
 s=round(s,[{cardId:"truck",command:"ability",allyTargetId:"ally",abilityMode:"heal",effect:truck}],[]);
 assert.equal(s.players.p1.units[1].hp,70);
}
{
 const camden={...card("camden",25,75),abilityEffect:{type:"powerBonus",value:10,target:"self",chance:30,trigger:"willBeAttacked",cooldown:2,automaticOnHit:true}};
 const oldRandom=Math.random;Math.random=()=>0.1;
 try {
  let s=E.createMatch([camden],[card("foe",10)]);
  s=round(s,[{cardId:"camden",command:"hold"}],[{cardId:"foe",command:"attack",targetId:"camden"}]);
  s=round(s,[{cardId:"camden",command:"attack",targetId:"foe"}],[]);
  assert.equal(s.players.p2.units[0].hp,65);
 } finally {Math.random=oldRandom}
}
{
 const pearl={...card("pearl",25,70),abilityEffect:{type:"powerBonus",value:15,target:"self",trigger:"damagedLastRound",cooldown:2,automatic:true}};
 let s=E.createMatch([pearl],[card("foe",10)]);
 s=round(s,[],[{cardId:"foe",command:"attack",targetId:"pearl"}]);
 s=round(s,[{cardId:"pearl",command:"attack",targetId:"foe"}],[]);
 assert.equal(s.players.p2.units[0].hp,60);
}
{
 const krabs={...card("krabs",30,70),postMatch:{type:"bonusCoinsOnHit",value:15,once:true}};
 let s=E.createMatch([krabs],[card("target",10,20)]);
 s=round(s,[{cardId:"krabs",command:"attack",targetId:"target"}],[]);
 assert.equal(s.status,"p1-won");
 assert.equal(s.rewards.p1.coins,15);
}
{
 const krabs={...card("krabs",30,70),postMatch:{type:"bonusCoinsOnHit",value:15,once:true}};
 let s=E.createMatch([krabs],[card("enemy",100,100)]);
 s=round(s,[{cardId:"krabs",command:"hold"}],[{cardId:"enemy",command:"attack",targetId:"krabs"}]);
 assert.equal(s.rewards.p1.coins,0);
}
assert.doesNotThrow(()=>E.createMatch([card("same")],[card("same")]));
console.log("Battle engine tests passed (17 cases).");

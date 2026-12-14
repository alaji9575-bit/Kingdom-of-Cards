const assert = require("node:assert/strict");
global.window = global;
require("../game/engine.js");
const Engine = global.KingdomBattleEngine;
const card = (id, power=30, hp=100) => ({id,name:id,power,hp});
const empty = {p1:[],p2:[]};

function round(state,p1=[],p2=[]){return Engine.resolveRound(state,{p1,p2})}

// Simultaneous knockout: both final attacks resolve before either unit is removed.
{
 let s=Engine.createMatch([card("a",40,40)],[card("b",40,40)]);
 s=round(s,[{cardId:"a",command:"attack",targetId:"b"}],[{cardId:"b",command:"attack",targetId:"a"}]);
 assert.equal(s.status,"draw");
}

// Ally protection applies to the selected teammate, not the ability user.
{
 let s=Engine.createMatch([card("guard"),card("ally")],[card("foe",50)]);
 s=round(s,[{cardId:"guard",command:"ability",allyTargetId:"ally",effect:{type:"damageReduction",value:30,target:"ally"}}],
   [{cardId:"foe",command:"attack",targetId:"ally"}]);
 assert.equal(s.players.p1.units[1].hp,65);
}

// Healing is capped at maximum HP.
{
 let s=Engine.createMatch([card("medic"),card("ally")],[card("foe",20)]);
 s=round(s,[],[{cardId:"foe",command:"attack",targetId:"ally"}]);
 s=round(s,[{cardId:"medic",command:"ability",allyTargetId:"ally",effect:{type:"heal",value:50,target:"ally"}}],[]);
 assert.equal(s.players.p1.units[1].hp,100);
}

// Cooldown 2 permits use in round 1 and round 3, not round 2.
{
 let s=Engine.createMatch([card("buff")],[card("foe")]);
 const effect={type:"powerBonus",value:10,target:"self",cooldown:2};
 s=round(s,[{cardId:"buff",command:"ability",effect}],[]);
 assert.throws(()=>round(s,[{cardId:"buff",command:"ability",effect}],[]),/فترة الانتظار/);
 s=round(s,[],[]);
 s=round(s,[{cardId:"buff",command:"ability",effect}],[]);
 assert.equal(s.players.p1.units[0].bonus,10);
}

// A freeze affects attacks in the following round, not defensive/ability orders.
{
 let s=Engine.createMatch([card("freezer")],[card("frozen",50)]);
 s=round(s,[{cardId:"freezer",command:"ability",targetId:"frozen",effect:{type:"freeze",target:"enemy"}}],[]);
 const hp=s.players.p1.units[0].hp;
 s=round(s,[],[{cardId:"frozen",command:"attack",targetId:"freezer"}]);
 assert.equal(s.players.p1.units[0].hp,hp);
}

// Two-charge guard protects only the next two incoming hits.
{
 let s=Engine.createMatch([card("guard"),card("ally")],[card("x",20),card("y",20),card("z",20)]);
 s=round(s,[{cardId:"guard",command:"ability",effect:{type:"damageReduction",value:50,target:"self",timing:"nextRound",charges:2}}],[]);
 s=round(s,[],[
  {cardId:"x",command:"attack",targetId:"guard"},
  {cardId:"y",command:"attack",targetId:"guard"},
  {cardId:"z",command:"attack",targetId:"guard"}
 ]);
 assert.equal(s.players.p1.units[0].hp,60);
}

// Sumo's follow-up strike adds 20 damage after a successful normal attack.
{
 let s=Engine.createMatch([card("sumo",40)],[card("target",1,100)]);
 s=round(s,[{cardId:"sumo",command:"attack",targetId:"target",extraAttackPower:20,extraAttackCooldown:3}],[]);
 assert.equal(s.players.p2.units[0].hp,40);
}

console.log("Battle engine tests passed.");

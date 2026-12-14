/* Kingdom of Cards — deterministic simultaneous-round engine.
   Ability effects are explicit action payloads; card descriptions are not parsed as code. */
(function(root){
  "use strict";
  const COMMANDS=new Set(["attack","defend","ability","hold"]);
  const clone=v=>JSON.parse(JSON.stringify(v));
  function unitFromCard(card){
    if(!card||!card.id)throw new Error("بطاقة غير صالحة");
    return {id:String(card.id),name:String(card.name||card.id),power:Number(card.power),maxHp:Number(card.hp),hp:Number(card.hp),alive:true,guard:0,bonus:0,disabled:false};
  }
  function createMatch(playerOne,playerTwo){
    if(!Array.isArray(playerOne)||!Array.isArray(playerTwo)||!playerOne.length||!playerTwo.length)throw new Error("يجب توفير بطاقات لكلا اللاعبين");
    return {round:1,status:"active",players:{p1:{units:playerOne.map(unitFromCard)},p2:{units:playerTwo.map(unitFromCard)}},log:[]};
  }
  function getUnit(match,player,id){return match.players[player]?.units.find(u=>u.id===id)||null}
  function resolveRound(previous,orders){
    if(!previous||previous.status!=="active")throw new Error("المباراة ليست نشطة");
    const state=clone(previous),players=["p1","p2"];
    for(const p of players){if(!Array.isArray(orders[p]))throw new Error("قرارات اللاعبين غير مكتملة")}
    const normalized=[];
    for(const p of players){
      const enemy=p==="p1"?"p2":"p1",seen=new Set();
      for(const order of orders[p]){
        if(!COMMANDS.has(order.command))throw new Error("أمر غير معروف");
        const actor=getUnit(state,p,order.cardId);
        if(!actor||!actor.alive)throw new Error("لا يمكن استخدام بطاقة خرجت من المعركة");
        if(seen.has(actor.id))throw new Error("لا يمكن اختيار البطاقة مرتين في الجولة");
        seen.add(actor.id);
        if(order.command==="attack"){
          const target=getUnit(state,enemy,order.targetId);
          if(!target||!target.alive)throw new Error("هدف الهجوم غير صالح");
        }
        normalized.push({player:p,enemy,actor,order});
      }
    }
    const effects=[],attacks=[];
    /* Resolve defensive and ability effects first, then calculate every attack. */
    for(const item of normalized){
      const {player,enemy,actor,order}=item;
      if(order.command==="defend")actor.guard=Math.max(actor.guard,Math.max(0,Number(order.damageReduction)||0));
    }
    /* Disable effects are applied before other abilities, so simultaneous cancellation is order-independent. */
    for(const item of normalized){
      const {enemy,actor,order}=item;
      if(order.command==="ability"&&!actor.disabled&&order.disableTargetAbility){
        const target=getUnit(state,enemy,order.targetId);
        if(target)target.disabled=true;
      }
    }
    for(const item of normalized){
      const {player,enemy,actor,order}=item;
      if(order.command!=="ability"||actor.disabled)continue;
      const target=order.targetId?getUnit(state,enemy,order.targetId):actor;
      if(order.heal&&target&&target.alive)target.hp=Math.min(target.maxHp,target.hp+Math.max(0,Math.round(order.heal)));
      if(order.guard&&target&&target.alive)target.guard=Math.max(target.guard,Math.max(0,Number(order.guard)||0));
      if(order.powerBonus)actor.bonus+=Math.round(Number(order.powerBonus)||0);
      effects.push({type:"ability",player,card:actor.name,target:target?.name||null});
    }
    for(const item of normalized){
      const {player,enemy,actor,order}=item;
      if(order.command!=="attack")continue;
      const target=getUnit(state,enemy,order.targetId);
      const reduction=Math.max(target.guard,Math.max(0,Number(order.damageReduction)||0));
      const bonus=actor.bonus+Math.round(Number(order.powerBonus)||0);
      const damage=Math.max(0,Math.round((actor.power+bonus)*(1-Math.min(100,reduction)/100)));
      attacks.push({attacker:actor,target,player,damage});
    }
    /* All attacks are calculated before any HP is changed: mutual knockouts resolve together. */
    for(const hit of attacks){hit.target.hp-=hit.damage;effects.push({type:"attack",player:hit.player,attacker:hit.attacker.name,target:hit.target.name,damage:hit.damage})}
    for(const p of players)for(const unit of state.players[p].units){unit.hp=Math.max(0,unit.hp);if(unit.hp===0)unit.alive=false;unit.guard=0;unit.bonus=0;unit.disabled=false}
    const alive1=state.players.p1.units.some(u=>u.alive),alive2=state.players.p2.units.some(u=>u.alive);
    state.status=alive1&&alive2?"active":alive1?"p1-won":alive2?"p2-won":"draw";
    state.log.push({round:state.round,effects});
    state.round+=1;
    return state;
  }
  root.KingdomBattleEngine={createMatch,resolveRound};
})(typeof window!=="undefined"?window:globalThis);

/* Kingdom of Cards — simultaneous battle engine with explicit, structured abilities. */
(function(root){
 "use strict";
 const COMMANDS=new Set(["attack","defend","ability","hold"]);
 const clone=v=>JSON.parse(JSON.stringify(v));
 function unitFromCard(card){
  if(!card||!card.id||!Number.isFinite(Number(card.power))||!Number.isFinite(Number(card.hp)))throw new Error("بطاقة غير صالحة");
  return {id:String(card.id),name:String(card.name||card.id),power:Number(card.power),maxHp:Number(card.hp),hp:Number(card.hp),alive:true,guard:0,guardCharges:null,guardNextRound:0,guardChargesNextRound:null,bonus:0,powerPenalty:0,powerPenaltyNextRound:0,outgoingReduction:0,damagedLastRound:false,wasHitThisRound:false,evade:false,disabled:false,disabledNextRound:false,frozen:false,frozenNextRound:false,abilityReadyRound:1,abilityUsed:false,ability:card.abilityEffect||null,postMatch:card.postMatch||null,hasSuccessfulHit:false,postMatchRewardClaimed:false};
 }
 function createMatch(playerOne,playerTwo){
  if(!Array.isArray(playerOne)||!Array.isArray(playerTwo)||!playerOne.length||!playerTwo.length)throw new Error("يجب توفير بطاقات لكلا اللاعبين");
  for(const team of [playerOne,playerTwo]){
   const ids=new Set();
   for(const c of team){if(!c||!c.id||ids.has(String(c.id)))throw new Error("لا يمكن تكرار البطاقة نفسها داخل تشكيلة اللاعب");ids.add(String(c.id))}
  }
  return {round:1,status:"active",players:{p1:{units:playerOne.map(unitFromCard)},p2:{units:playerTwo.map(unitFromCard)}},rewards:{p1:{coins:0,events:[]},p2:{coins:0,events:[]}},log:[]};
 }
 function getUnit(match,player,id){return match.players[player]?.units.find(u=>u.id===id)||null}
 function normalizeEffects(effect){
  if(Array.isArray(effect.effects))return effect.effects;
  return [{...effect}];
 }
 function resolveRound(previous,orders){
  if(!previous||previous.status!=="active")throw new Error("المباراة ليست نشطة");
  const state=clone(previous),players=["p1","p2"];
  for(const p of players)for(const unit of state.players[p].units){
   unit.disabled=!!unit.disabledNextRound;unit.disabledNextRound=false;
   unit.frozen=!!unit.frozenNextRound;unit.frozenNextRound=false;
   unit.powerPenalty=Math.max(unit.powerPenalty,unit.powerPenaltyNextRound||0);unit.powerPenaltyNextRound=0;
   if(unit.guardNextRound>0){unit.guard=unit.guardNextRound;unit.guardCharges=unit.guardChargesNextRound;unit.guardNextRound=0;unit.guardChargesNextRound=null}
  }
  for(const p of players)if(!Array.isArray(orders[p]))throw new Error("قرارات اللاعبين غير مكتملة");
  const normalized=[];
  for(const p of players){
   const enemy=p==="p1"?"p2":"p1",seen=new Set();
   for(const order of orders[p]){
    if(!order||!COMMANDS.has(order.command))throw new Error("أمر غير معروف");
    const actor=getUnit(state,p,order.cardId);
    if(!actor||!actor.alive)throw new Error("لا يمكن استخدام بطاقة خرجت من المعركة");
    if(seen.has(actor.id))throw new Error("لا يمكن اختيار البطاقة مرتين في الجولة");
    seen.add(actor.id);
    if(order.command==="attack"){const target=getUnit(state,enemy,order.targetId);if(!target||!target.alive)throw new Error("هدف الهجوم غير صالح")}
    normalized.push({player:p,enemy,actor,order});
   }
  }
  const effects=[],attacks=[];
  /* Automatic passives belong to the units, not only to units selected for an order. */
  for(const player of players){
   const enemy=player==="p1"?"p2":"p1";
   const alliesAttacked=orders[enemy].some(o=>o.command==="attack"&&state.players[player].units.some(u=>u.id===o.targetId));
   for(const actor of state.players[player].units){
    const spec=actor.ability;
    if(!actor.alive||!spec||!spec.automatic||actor.disabled||(spec.once&&actor.abilityUsed)||state.round<actor.abilityReadyRound)continue;
    const trigger=spec.trigger;
    const ready=trigger==="always"||(trigger==="lowHp"&&actor.hp<=30)||(trigger==="hp50"&&actor.hp<=50)||(trigger==="damagedLastRound"&&actor.damagedLastRound)||(trigger==="notDamagedLastRound"&&!actor.damagedLastRound)||(trigger==="allyAttacked"&&alliesAttacked)||(trigger==="willBeAttacked"&&orders[enemy].some(o=>o.command==="attack"&&o.targetId===actor.id));
    if(!ready)continue;
    const chance=Number(spec.chance)||100,success=Math.random()*100<chance;
    if(success&&spec.type==="powerBonus")actor.bonus+=Math.max(0,Math.round(Number(spec.value)||0));
    if(spec.once)actor.abilityUsed=true;
    actor.abilityReadyRound=state.round+Math.max(0,Number(spec.cooldown)||0);
    effects.push({type:"passive",card:actor.name,trigger,success});
   }
  }
  for(const item of normalized)if(item.order.command==="defend")item.actor.guard=Math.max(item.actor.guard,Math.max(0,Number(item.order.damageReduction)||0));
  /* Validate and stage all ability actions before resolving any of them. */
  for(const item of normalized){
   const {enemy,actor,order}=item;
   if(order.command!=="ability"||actor.disabled)continue;
   let spec=order.effect;
   if(spec&&spec.choices){const choiceKey=spec.random&&!order.abilityMode?Object.keys(spec.choices)[Math.floor(Math.random()*Object.keys(spec.choices).length)]:order.abilityMode;const choice=spec.choices[choiceKey];spec={...spec,...(choice||{})};item.abilityOutcome=choiceKey;if(!spec.effects)throw new Error("اختر نمط القدرة أولاً.");}
   if(!spec)throw new Error("هذه البطاقة لا تملك قدرة مفعّلة في نسخة التدريب بعد.");
   if(spec.automatic||spec.automaticOnHit||spec.automaticAfterHit)throw new Error("قدرة هذه البطاقة تلقائية؛ لا تحتاج إلى اختيار أمر القدرة.");
   if(actor.abilityUsed&&spec.once)throw new Error("هذه القدرة استُخدمت بالفعل في المباراة.");
   if(state.round<actor.abilityReadyRound)throw new Error("القدرة ما زالت في فترة الانتظار.");
   if(spec.trigger==="lowHp"&&actor.hp>30)throw new Error("تُفعّل هذه القدرة عندما يصبح التحمل ٣٠ أو أقل.");
   if(spec.trigger==="hp50"&&actor.hp>50)throw new Error("تُفعّل هذه القدرة عندما يصبح التحمل ٥٠ أو أقل.");
   if(spec.trigger==="damagedLastRound"&&!actor.damagedLastRound)throw new Error("تحتاج هذه القدرة إلى أن تكون البطاقة قد تعرضت لهجوم في الجولة السابقة.");
   if(spec.trigger==="notDamagedLastRound"&&actor.damagedLastRound)throw new Error("لا يمكن تفعيل هذه القدرة بعد تعرض البطاقة لهجوم في الجولة السابقة.");
   if(spec.trigger==="allyAttacked"&&!orders[enemy].some(o=>o.command==="attack"&&state.players[item.player].units.some(u=>u.id===o.targetId)))throw new Error("لم يتعرض أي حليف لهجوم في هذه الجولة.");
   if(spec.trigger==="willBeAttacked"&&!orders[enemy].some(o=>o.command==="attack"&&o.targetId===actor.id))throw new Error("هذه القدرة لا تتفعل إلا إذا اختارك الخصم هدفاً للهجوم.");
   item.abilitySpec=spec;
   if(Number(spec.chance)>0&&Math.random()*100>=Number(spec.chance)){item.failedChance=true;item.abilityEffects=[];continue}
   item.abilityEffects=normalizeEffects(spec).map(part=>{
    const side=part.target||spec.target||"self";
    let targets=[];
    if(side==="self")targets=[actor];
    else if(side==="ally"){const t=getUnit(state,item.player,order.allyTargetId);if(!t||!t.alive)throw new Error("اختر حليفاً حياً لتطبيق القدرة عليه");targets=[t]}
    else if(side==="enemy"){const t=getUnit(state,enemy,order.targetId);if(!t||!t.alive)throw new Error("اختر خصماً حياً لتطبيق القدرة عليه");targets=[t]}
    else if(side==="allEnemies")targets=state.players[enemy].units.filter(u=>u.alive);
    else throw new Error("جهة استهداف القدرة غير مدعومة");
    return {part,targets};
   });
  }
  /* Disable abilities before other effects; simultaneous cancellation remains symmetric. */
  for(const item of normalized)for(const {part,targets} of item.abilityEffects||[])if(part.type==="disableAbility")for(const t of targets){if(part.timing==="nextRound")t.disabledNextRound=true;else t.disabled=true}
  /* Automatic defensive reactions activate when a card is selected as an attack target. */
  for(const item of normalized){
   if(item.order.command!=="attack")continue;
   const target=getUnit(state,item.enemy,item.order.targetId),spec=target.ability;
   if(!spec||!spec.automaticOnHit||target.disabled||target.abilityUsed||state.round<target.abilityReadyRound)continue;
   const chance=Number(spec.chance)||100,success=Math.random()*100<chance;
   if(success&&spec.type==="damageReduction")target.guard=Math.max(target.guard,Math.max(0,Number(spec.value)||0));
   if(success&&spec.type==="powerBonus")target.bonus+=Math.max(0,Math.round(Number(spec.value)||0));
   if(success&&spec.type==="evade")target.evade=true;
   if(spec.once)target.abilityUsed=true;
   target.abilityReadyRound=state.round+Math.max(0,Number(spec.cooldown)||0);
   effects.push({type:"passive",card:target.name,trigger:"automaticOnHit",success});
  }
  for(const item of normalized){
   const {player,actor,order,abilitySpec}=item;
   if(order.command!=="ability"||actor.disabled||!item.abilityEffects)continue;
   for(const {part,targets} of item.abilityEffects){
    const value=Math.max(0,Math.round(Number(part.value)||0));
    for(const target of targets){
     if(part.type==="powerBonus")target.bonus+=value;
     else if(part.type==="damageReduction"){if(part.timing==="nextRound"){target.guardNextRound=Math.max(target.guardNextRound,value);target.guardChargesNextRound=part.charges||null}else{target.guard=Math.max(target.guard,value);if(part.charges)target.guardCharges=part.charges}}
     else if(part.type==="outgoingReduction")target.outgoingReduction=Math.max(target.outgoingReduction||0,value);
     else if(part.type==="stripBonus")target.bonus=0;
     else if(part.type==="heal"&&target.alive)target.hp=Math.min(target.maxHp,target.hp+value);
     else if(part.type==="disableAbility"){if(part.timing==="nextRound")target.disabledNextRound=true;else target.disabled=true}
     else if(part.type==="evade")target.evade=true;
     else if(part.type==="powerReduction"){if(part.timing==="nextRound")target.powerPenaltyNextRound=Math.max(target.powerPenaltyNextRound,value);else target.powerPenalty=Math.max(target.powerPenalty,value)}
     else if(part.type==="freeze")target.frozenNextRound=true;
     else throw new Error("نوع قدرة غير مدعوم: "+part.type);
     effects.push({type:"ability",player,card:actor.name,target:target.name,effect:part.type});
    }
   }
   if(abilitySpec.once)actor.abilityUsed=true;
   actor.abilityReadyRound=state.round+Math.max(0,Number(abilitySpec.cooldown)||0);
  }
  const evadedThisRound=new Set();
  for(const item of normalized){
   const {player,enemy,actor,order}=item;
   if(order.command!=="attack"||actor.frozen)continue;
   const target=getUnit(state,enemy,order.targetId);
   const evaded=target.evade&&!evadedThisRound.has(target);
   if(evaded)evadedThisRound.add(target);
   const activeGuard=target.guardCharges===null||target.guardCharges>0?target.guard:0;
   const reduction=Math.max(activeGuard,Math.max(0,Number(order.damageReduction)||0));
   const bonus=actor.bonus+Math.round(Number(order.powerBonus)||0);
   const outgoing=Math.min(100,Math.max(0,actor.outgoingReduction||0));
   const damage=evaded?0:Math.max(0,Math.round((actor.power+bonus-Math.max(0,actor.powerPenalty))*(1-Math.min(100,reduction)/100)*(1-outgoing/100)));
   actor.bonus=0;actor.powerPenalty=0;if(actor.outgoingReduction)actor.outgoingReduction=0;
   if(target.guardCharges!==null&&target.guardCharges>0)target.guardCharges-=1;
   attacks.push({attacker:actor,target,player,damage,evaded});
   if(damage>0&&order.extraAttackPower>0&&!actor.disabled&&state.round>=actor.abilityReadyRound){
    const extraGuard=target.guardCharges===null||target.guardCharges>0?target.guard:0;
    const extraReduction=Math.max(extraGuard,Math.max(0,Number(order.damageReduction)||0));
    const extraDamage=Math.max(0,Math.round(Number(order.extraAttackPower)*(1-Math.min(100,extraReduction)/100)));
    if(target.guardCharges!==null&&target.guardCharges>0)target.guardCharges-=1;
    attacks.push({attacker:actor,target,player,damage:extraDamage,evaded:false,extra:true});
    actor.abilityReadyRound=state.round+Math.max(1,Number(order.extraAttackCooldown)||3);
   }
  }
  /* Every hit is calculated before HP changes, so simultaneous knockouts are preserved. */
  for(const hit of attacks){hit.target.hp-=hit.damage;if(hit.damage>0){hit.target.wasHitThisRound=true;hit.attacker.hasSuccessfulHit=true}if(hit.evaded)hit.target.evade=false;effects.push({type:"attack",player:hit.player,attacker:hit.attacker.name,target:hit.target.name,damage:hit.damage,evaded:hit.evaded})}
  /* Post-hit healing only applies if the defender remains alive. */
  for(const p of players)for(const unit of state.players[p].units){
   const spec=unit.ability;
   if(unit.hp>0&&unit.wasHitThisRound&&spec?.automaticAfterHit&&state.round>=unit.abilityReadyRound){
    const amount=Math.max(0,Math.round(Number(spec.value)||0));
    unit.hp=Math.min(unit.maxHp,unit.hp+amount);
    unit.abilityReadyRound=state.round+Math.max(0,Number(spec.cooldown)||0);
    effects.push({type:"passive",card:unit.name,trigger:"automaticAfterHit",healed:amount});
   }
  }
  for(const p of players)for(const unit of state.players[p].units){
   unit.hp=Math.max(0,unit.hp);if(unit.hp===0)unit.alive=false;
   unit.damagedLastRound=unit.wasHitThisRound;unit.wasHitThisRound=false;
   if(unit.guardCharges===null||unit.guardCharges<=0){unit.guard=0;unit.guardCharges=null}unit.evade=false;unit.disabled=false;unit.frozen=false;
  }
  const alive1=state.players.p1.units.some(u=>u.alive),alive2=state.players.p2.units.some(u=>u.alive);
  state.status=alive1&&alive2?"active":alive1?"p1-won":alive2?"p2-won":"draw";
  if(state.status!=="active")for(const p of players)for(const unit of state.players[p].units){
   const reward=unit.postMatch;
   if(reward?.type==="bonusCoinsOnHit"&&unit.hasSuccessfulHit&&!unit.postMatchRewardClaimed){
    const amount=Math.max(0,Math.round(Number(reward.value)||0));
    state.rewards[p].coins+=amount;
    state.rewards[p].events.push({card:unit.name,type:reward.type,coins:amount});
    unit.postMatchRewardClaimed=true;
   }
  }
  state.log.push({round:state.round,effects});state.round+=1;return state;
 }
 root.KingdomBattleEngine={createMatch,resolveRound};
})(typeof window!=="undefined"?window:globalThis);

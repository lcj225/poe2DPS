-- Load the intact PoB2 build, including its active spec, item set, granted
-- skills and configuration. Overrides apply only to this worker process.
local request = ...
local json = require("dkjson")
loadBuildFromXML(request.original, "Local")
-- PoB2 0.26 stores the persistent type counter on the summoner, but
-- At your Command reads it from the minion. Repair only this missing
-- actor on the existing modifier in this single-build worker.
local commandNode=build.spec.allocNodes[35560]
local commandFix=false
if commandNode then
    for _,mod in ipairs(commandNode.modList or {}) do
        if mod.name=="MinionModifier" and mod.value.mod.name=="Damage" then
            for _,tag in ipairs(mod.value.mod) do
                if tag.type=="Multiplier" and tag.var=="PersistentMinionTypes" and not tag.actor then
                    tag.actor="parent"
                    commandFix=true
                end
            end
        end
    end
end
local conditions=request.enemyStates or {}
for _,state in ipairs(conditions) do build.configTab.input["conditionEnemy"..state]=true end
if request.spiritQuests then
    for _,q in ipairs(data.questRewards) do
        if q.useConfig and q.Stat and q.Stat:match("^%+%d+ to Spirit$") then
            build.configTab.input["quest"..q.Description..q.Area..q.Info]=true
        end
    end
end
if request.spiritQuests or #conditions>0 then
    build.configTab:BuildModList()
    build.configTab:UpdateControls()
end
-- This optional enemy scenario may already be covered by Frost Bomb.
-- An explicit enemy scenario adds one source; PoB selects the strongest.
if isValueInArray(conditions,"FireExposure") then
    build.configTab.enemyModList:NewMod("FireExposure","BASE",30,"Assumed exposure")
end
local function refresh()
    build.buildFlag=true
    runCallback("OnFrame")
    assert(not __mainObject__.promptMsg)
    return build.calcsTab.mainOutput
end
refresh()
local env=build.calcsTab.mainEnv
local weapon=env.weaponSet or 1
local result={className=build.spec.curClassName,ascendancy=build.spec.curAscendClassName or "None",
    level=build.characterLevel,weaponSet=weapon,ascendancyNodes={},groups={},stats={},warnings={},totalDps=json.null}
local warned={}
local function warn(code)
    if not warned[code] then table.insert(result.warnings,code);warned[code]=true end
end
for id,n in pairs(build.spec.allocNodes) do
    if n.ascendancyName and n.type~="AscendClassStart" then table.insert(result.ascendancyNodes,id) end
end
table.sort(result.ascendancyNodes)
local active={}
for _,a in ipairs(env.player.activeSkillList) do
    if a.minion and a.socketGroup then active[a.socketGroup]=true end
end
local byGroup,byIndex={},{}
local choices=request.spectres or {}
local costs=request.baseCosts or {}
local appliedCosts={}
result.spectres={}
result.spiritQuests=request.spiritQuests or false
for i,g in ipairs(build.skillsTab.socketGroupList) do
    g.includeInFullDPS=false
    local gem=g.gemList[1]
    if gem and g["set"..weapon]~=false and (active[g] or gem.skillMinion or gem.gemId=="Metadata/Items/Gems/SkillGemSummonSpectre") then
        local original=g.enabled and gem.enabled~=false and (gem.count or 1) or 0
        local count=request.counts[tostring(i)] or original
        local row={index=i,name=gem.nameSpec or gem.skillMinion,count=count,originalCount=original,extra=0,unresolved=false}
        if gem.gemId=="Metadata/Items/Gems/SkillGemSummonSpectre" then
            row.spectre=true
            if #result.spectres==0 then
                for id,m in pairs(data.spectres) do
                    if m.spectreReservation and m.spectreReservation>0 then
                        table.insert(result.spectres,{id=id,name=m.name,cost=m.spectreReservation})
                    end
                end
                table.sort(result.spectres,function(a,b) return a.name<b.name or (a.name==b.name and a.id<b.id) end)
            end
            local selected=choices[tostring(i)]
            if selected then
                assert(data.spectres[selected] and data.spectres[selected].spectreReservation,"Unknown spectre")
                if not isValueInArray(build.spectreList,selected) then table.insert(build.spectreList,selected) end
                gem.skillMinion=selected
                gem.skillMinionCalcs=selected
                gem.skillMinionSkill=1
                gem.skillMinionSkillCalcs=1
                row.override=selected
            end
            row.selected=gem.skillMinion
            row.baseCost=costs[tostring(i)]
            if row.baseCost then
                local m=assert(data.spectres[row.selected],"Select a spectre first")
                assert(not appliedCosts[row.selected] or appliedCosts[row.selected]==row.baseCost,"Conflicting base costs")
                appliedCosts[row.selected]=row.baseCost
                -- This Lua process serves one request. PoB2 applies efficiency and rounds per minion.
                m.spectreReservation=row.baseCost
            end
        end
        table.insert(result.groups,row)
        byGroup[g]=row
        byIndex[tostring(i)]=row
        if (gem.gemId or ""):find("SkillGemSkeletal") then
            gem.skillMinionSkill=1
            gem.skillMinionSkillCalcs=1
        end
        gem.count=math.max(1,count)
        g.enabled=count>0
        if g.enabled then gem.enabled=true end
        g.includeInFullDPS=g.enabled
    end
end
for id in pairs(request.counts) do assert(byIndex[id],"Invalid minion index") end
for id in pairs(costs) do assert(byIndex[id] and byIndex[id].spectre,"Invalid cost group") end
for _,row in ipairs(result.groups) do
    if row.selected and appliedCosts[row.selected] then row.baseCost=appliedCosts[row.selected] end
end
for id in pairs(choices) do assert(byIndex[id] and byIndex[id].spectre,"Invalid spectre group") end
local o=refresh()
-- A persistent buff can summon temporary, non-reviving undead. The
-- Raging Spirits buff remains persistent for At your Command.
local temporary=false
for _,a in ipairs(build.calcsTab.mainEnv.player.activeSkillList) do
    local id=a.activeEffect.grantedEffect.id
    if id=="RagingSpiritsPlayer" and a.skillTypes[SkillType.CreatesUndeadMinion] then
        temporary=true
        local row=byGroup[a.socketGroup]
        if row then
            row.limit=a.skillModList:Sum("BASE",a.skillCfg,"ActiveRagingSpiritLimit")
            if row.count>row.limit then warn("SPIRIT_LIMIT") end
        end
    elseif id=="DemonMagusPlayer" and a.socketGroup then
        local linked,seen={},{}
        for j,gem in ipairs(a.socketGroup.gemList) do
            local skill=data.skills[gem.skillId]
            if j>1 and gem.enabled~=false and gem.nameSpec and not seen[gem.nameSpec] and skill and skill.skillTypes and skill.skillTypes[SkillType.Spell] then
                seen[gem.nameSpec]=true
                table.insert(linked,gem.nameSpec)
            end
        end
        if #linked>0 then result.magusSpells=linked end
    end
end
if temporary then
    build.configTab.modList:NewMod("Multiplier:PersistentUndeadMinionTypes","BASE",-1,"Temporary spirits")
    o=refresh()
end
local types=build.calcsTab.mainEnv.modDB.multipliers
result.persistentTypes=types.PersistentMinionTypes
result.undeadTypes=build.calcsTab.mainEnv.modDB:GetMultiplier("PersistentUndeadMinionTypes")
result.commandFix=commandFix
-- Report raw source strength separately from resistance after mitigation.
local exposure=0
for _,v in ipairs(build.calcsTab.mainEnv.enemyDB:Tabulate("BASE",nil,"FireExposure")) do
    exposure=math.max(exposure,v.value)
end
result.fireExposureBase=exposure
for _,key in ipairs({"Life","Mana","EnergyShield","Spirit","SpiritReserved","SpiritUnreserved","Str","Dex","Int","Armour","Evasion","FireResist","ColdResist","LightningResist","ChaosResist"}) do
    result.stats[key]=o[key]
end
if not o.SpiritUnreserved or o.SpiritUnreserved<0 then warn("SPIRIT") end
local names,identified={},{}
for _,a in ipairs(build.calcsTab.mainEnv.player.activeSkillList) do
    local row=byGroup[a.socketGroup]
    if row and row.count>0 then
        if a.skillData.SpiritReservedBase then row.spirit=a.skillData.SpiritReservedBase end
        if a.minion then
            local name=a.activeEffect.grantedEffect.name
            if names[name] or identified[row] then warn("AMBIGUOUS") end
            names[name]=row
            identified[row]=a.minion.minionData.name
        end
    end
end
for _,row in ipairs(result.groups) do
    if row.count>0 and not identified[row] then row.unresolved=true;warn("UNRESOLVED") end
end
-- SkillDPS is sorted by damage. Never assign a row solely by position.
for _,s in ipairs(o.SkillDPS or {}) do
    local row=names[s.source or s.name]
    if not row or not s.dps or s.dps<=0 then warn("AMBIGUOUS")
    elseif s.source and s.count==1 and s.name:match("^Best .+ DPS$") then
        row.extra=row.extra+s.dps
    elseif not s.source and not row.dps and s.count==row.count and s.skillPart and
        s.skillPart:sub(1,#identified[row]+2)==identified[row]..": " then
        row.dps=s.dps
        row.skill=s.skillPart
    else warn("AMBIGUOUS") end
end
local sum=0
for _,row in ipairs(result.groups) do
    if row.dps then
        row.contribution=row.dps*row.count+row.extra
        sum=sum+row.contribution
    elseif row.extra>0 then warn("AMBIGUOUS") end
end
if not o.FullDPS or o.FullDPS<=0 then warn("EMPTY")
elseif math.abs(o.FullDPS-sum)>o.FullDPS*1e-8 then warn("AMBIGUOUS") end
if #result.warnings==0 then result.totalDps=o.FullDPS end


-- Separate from FullDPS. Measure action durations without PoB's cooldown
-- speed cap, then schedule whole actions with the original cooldowns.
local function measure(group,index,id,part)
    local gem=group.gemList[1]
    gem.skillMinionSkill=index
    gem.skillMinionSkillCalcs=index
    local lookup=gem.skillMinionSkillStatSetIndexLookup
    if part then
        gem.skillMinionSkillStatSetIndexLookup={SummonSkeletalSnipersPlayer={[index]=part}}
    end
    local c=build.calcsTab.calcs
    local e=c.initEnv(build,"MAIN",{})
    local target
    for _,a in ipairs(e.player.activeSkillList) do
        if a.socketGroup==group and a.minion then target=a end
    end
    assert(target)
    e.player.mainSkill=target
    local offence=c.offence
    c.offence=function(ctx,actor,skill)
        if actor==ctx.minion then
            skill.skillModList:NewMod("CooldownDoesNotLimitSkillSpeed","FLAG",true,"Rotation")
        end
        return offence(ctx,actor,skill)
    end
    local ok=pcall(c.perform,e,true)
    c.offence=offence
    gem.skillMinionSkillStatSetIndexLookup=lookup
    assert(ok and target.minion.mainSkill.activeEffect.grantedEffect.id==id)
    local t=target.minion.output
    local effect=target.minion.mainSkill.activeEffect
    if part then
        assert(effect.statSet.index==part)
        local label=effect.grantedEffect.statSets[part].label
        assert(label==({"Impact","Gas Cloud","Explosion"})[part])
        if part==2 then return assert(t.Duration) end
        if part==3 then return assert(t.AverageDamage) end
    end
    assert(t.Time>0 and t.AverageDamage>0 and (index==1 or t.Cooldown>0))
    return {name=target.minion.mainSkill.activeEffect.grantedEffect.name,
        projectiles=t.ProjectileCount,time=t.Time,cooldown=t.Cooldown or 0,damage=t.AverageDamage,uses=0,dps=0},
        effect.grantedEffect.skillTypes[SkillType.Detonator] and t.DetonationTime
end

local function estimate()
    local total,found=0,false
    local clouds,detonations={},{}
    for _,row in ipairs(result.groups) do
        local group=build.skillsTab.socketGroupList[row.index]
        local gem=group.gemList[1]
        local ids
        if gem.gemId=="Metadata/Items/Gems/SkillGemSkeletalSniper" then
            ids={"MinionMeleeBow","GasShotSkeletonSniperMinion"}
        elseif row.selected=="Metadata/Monsters/VaalMonsters/Living/VaalGuardMortarLiving" then
            ids={"MeleeAtAnimationSpeed","MMSVaalGuardGrenade","MMSVaalGuardOilTrap"}
        end
        if ids and row.count>0 then
            found=true
            local actions,ready={},{}
            local old,oldCalcs=gem.skillMinionSkill,gem.skillMinionSkillCalcs
            local sniper=ids[2]=="GasShotSkeletonSniperMinion"
            local delay,duration,damage
            if sniper then
                duration=measure(group,2,ids[2],2)
                damage=measure(group,2,ids[2],3)
                assert(duration>0 and damage>0)
            end
            for i,id in ipairs(ids) do
                local action,fuse=measure(group,i,id,sniper and i==2 and 1 or nil)
                actions[i]=action
                if not sniper and i==2 then delay=assert(fuse) end
                ready[i]=0
            end
            gem.skillMinionSkill,gem.skillMinionSkillCalcs=old,oldCalcs
            local elapsed=0
            for step=1,30000 do
                local pick=1
                for i=2,#actions do
                    if ready[i]<=elapsed+1e-9 then pick=i;break end
                end
                local action=actions[pick]
                ready[pick]=elapsed+action.cooldown
                elapsed=elapsed+action.time
                if elapsed>300+1e-9 then break end
                assert(step<30000)
                action.uses=action.uses+1
                if pick==2 then
                    if sniper then
                        table.insert(clouds,{start=elapsed,expiry=elapsed+duration,count=1,damage=damage})
                    elseif elapsed+delay<=300 then
                        table.insert(detonations,elapsed+delay)
                    end
                end
            end
            row.rotation=actions
            -- One command selects one sniper. Model one command stream;
            -- the other snipers continue firing basic attacks.
            for i,a in ipairs(actions) do
                if sniper then
                    if i==1 then a.uses=a.uses+(row.count-1)*math.floor(300/a.time+1e-9) end
                else
                    a.uses=a.uses*row.count
                end
                local hits=1
                if not sniper and i==2 then
                    hits=math.min(request.grenadeHits or 1,math.floor(a.projectiles or 1))
                    a.hits=hits
                end
                a.dps=a.damage*a.uses*hits/300
                total=total+a.dps
            end
        else
            total=total+(row.dps or 0)*row.count
        end
    end
    if found then result.rotationDps=total end
    -- Guards in one group act together. One blast can reach several
    -- clouds, but each cloud is consumed by the first eligible blast.
    if #clouds>0 and #detonations>0 then
        table.sort(detonations)
        table.sort(clouds,function(a,b) return a.start<b.start end)
        -- 1.0.0: simultaneous overlapping explosions hit one target once.
        local j,hits,created,extra=1,0,0,0
        local last
        for _,cloud in ipairs(clouds) do
            created=created+cloud.count
            while detonations[j] and detonations[j]<cloud.start do j=j+1 end
            if detonations[j] and detonations[j]<cloud.expiry then
                if not last or detonations[j]-last>1e-9 then
                    last=detonations[j]
                    hits=hits+1
                    extra=extra+cloud.damage
                end
            end
        end
        result.gas={created=created,hits=hits,dps=extra/300}
    end
end
if #result.warnings==0 then
    local ok=pcall(estimate)
    if not ok then
        result.rotationFailed=true
        for _,row in ipairs(result.groups) do row.rotation=nil end
    end
end
return result

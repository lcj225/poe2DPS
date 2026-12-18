-- Load the intact PoB2 build, including its active spec, item set, granted
-- skills and configuration. Overrides apply only to this worker process.
local request = ...
local json = require("dkjson")
loadBuildFromXML(request.original, "Local")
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
for i,g in ipairs(build.skillsTab.socketGroupList) do
    g.includeInFullDPS=false
    local gem=g.gemList[1]
    if gem and g["set"..weapon]~=false and (active[g] or gem.skillMinion or gem.gemId=="Metadata/Items/Gems/SkillGemSummonSpectre") then
        local original=g.enabled and gem.enabled~=false and (gem.count or 1) or 0
        local count=request.counts[tostring(i)] or original
        local row={index=i,name=gem.nameSpec or gem.skillMinion,count=count,originalCount=original,extra=0,unresolved=false}
        table.insert(result.groups,row)
        byGroup[g]=row
        byIndex[tostring(i)]=row
        gem.count=math.max(1,count)
        g.enabled=count>0
        if g.enabled then gem.enabled=true end
        g.includeInFullDPS=g.enabled
    end
end
for id in pairs(request.counts) do assert(byIndex[id],"Invalid minion index") end
local o=refresh()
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
return result

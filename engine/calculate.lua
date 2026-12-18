arg = {}
package.path = "./?.lua;../runtime/lua/?.lua;../runtime/lua/?/init.lua"
package.cpath = "../runtime/?.dll"
local json = require("dkjson")
local request = assert(json.decode(io.read("*a")))
print = function() end
dofile("HeadlessWrapper.lua")
if not request.original then newBuild() end
local function send(value)
    io.write(json.encode(value), "\n")
end
if request.original then return send(assert(loadfile("../../original.lua"))(request)) end
if request.api or request.xml then return send(assert(loadfile("../../import.lua"))(request)) end
local function unsupported(reason)
    send({status="unsupported", totalDps=json.null, warnings={reason}})
end
local function kind(g)
    if g.grantedEffect.support then return "support" end
    if g.gemType == "Minion" then return "minion" end
    return "skill"
end
if request.catalog then
    local catalog = {classes={}, gems={}, items={}, nodes={}, tree=build.spec.treeVersion}
    for id, class in pairs(build.spec.tree.classes) do
        table.insert(catalog.classes, {id=id,name=class.name})
    end
    for id,g in pairs(data.gems) do
        if g.grantedEffect and g.name and g.naturalMaxLevel then
            table.insert(catalog.gems,{id=id,name=g.name,kind=kind(g),max=g.naturalMaxLevel})
        end
    end
    for name,base in pairs(data.itemBases) do
        table.insert(catalog.items,{id=name,name=base.name or name,type=base.type or "Other"})
    end
    for id,n in pairs(build.spec.nodes) do catalog.nodes[tostring(id)] = n.name end
    return send(catalog)
end
local c = request.character
if not build.spec.tree.classes[c.classId] then return unsupported("CLASS") end
build.characterLevelAutoMode = false
build.characterLevel = c.level
local ascId=0
if c.ascendancy then
    local asc=build.spec.tree.ascendNameMap[c.ascendancy] or build.spec.tree.internalAscendNameMap[c.ascendancy]
    if not asc or asc.classId~=c.classId then return unsupported("PASSIVE") end
    ascId=asc.ascendClassId
end
build.spec:ImportFromNodeList(nil,c.classId,ascId,0,request.passiveNodeIds,{},{},{})
for _,id in ipairs(request.passiveNodeIds) do
    local node = build.spec.allocNodes[id]
    if not node or (node.ascendancyName and node.ascendancyName~=build.spec.curAscendClassName) then return unsupported("PASSIVE") end
end
for _,equipment in ipairs(request.equipment) do
    build.itemsTab:CreateDisplayItemFromRaw(equipment.itemText)
    local item = build.itemsTab.displayItem
    if not item or not item.base then return unsupported("ITEM") end
    for _,lines in ipairs({item.explicitModLines,item.implicitModLines,item.enchantModLines}) do
        for _,mod in ipairs(lines) do
            if mod.extra then return unsupported("MOD") end
        end
    end
    build.itemsTab:AddDisplayItem()
    local slot = build.itemsTab.slots[equipment.slot]
    if not slot or slot.selItemId ~= item.id then return unsupported("SLOT") end
end
for _,skill in ipairs(request.skillGroups) do
    local group = {enabled=true,includeInFullDPS=true,gemList={}}
    local function add(id, level, quality, count, support)
        local g = data.gems[id]
        if not g or not g.grantedEffect or (kind(g)=="support") ~= support or level > (g.naturalMaxLevel or 0) then return false end
        table.insert(group.gemList,{gemId=id,level=level,quality=quality,enabled=true,count=count,enableGlobal1=true,enableGlobal2=true})
        return true
    end
    if not add(skill.skillId,skill.level,skill.quality or 0,skill.minionCount,false) then return unsupported("GEM") end
    for _,id in ipairs(skill.supports) do
        if not add(id,1,0,1,true) then return unsupported("SUPPORT") end
    end
    table.insert(build.skillsTab.socketGroupList,group)
    build.skillsTab:ProcessSocketGroup(group)
end
build.mainSocketGroup = 1
build.buildFlag = true
runCallback("OnFrame")
for _,group in ipairs(build.skillsTab.socketGroupList) do
    for i,gem in ipairs(group.gemList) do
        if i > 1 then
            local effect = gem.displayEffect or gem
            if effect.superseded or not effect.isSupporting or not next(effect.isSupporting) then return unsupported("SUPPORT") end
        end
    end
end
local o = build.calcsTab.mainOutput
local stats = {}
for _,key in ipairs({"Life","Mana","EnergyShield","Spirit","SpiritReserved","SpiritUnreserved","Str","Dex","Int","Armour","Evasion","FireResist","ColdResist","LightningResist","ChaosResist"}) do
    stats[key]=o[key]
end
local result = {status="unsupported",stats=stats,totalDps=json.null,warnings={},skills={}}
if #request.skillGroups == 0 then return send(result) end
if o.SpiritUnreserved and o.SpiritUnreserved < 0 then return unsupported("SPIRIT") end
-- SkillDPS is ranked by damage, not socket order. Bind the active effect
-- to its original gem before reading the sorted rows.
local function reject(reason)
    result.skills={}
    result.warnings={reason}
    return send(result)
end
local requested, byName = {}, {}
for i,g in ipairs(request.skillGroups) do
    if requested[g.skillId] then return reject("DUPLICATE") end
    if kind(data.gems[g.skillId]) ~= "minion" then return reject("DPS") end
    if #request.skillGroups > 1 and not g.skillId:match("^Metadata/Items/Gems/SkillGemSkeletal%a+$") then
        return reject("COMBINATION")
    end
    requested[g.skillId]=i
end
for _,a in ipairs(build.calcsTab.mainEnv.player.activeSkillList) do
    local src=a.activeEffect.srcInstance
    local i=src and requested[src.gemId]
    if i and a.minion then
        local name=a.activeEffect.grantedEffect.name
        if result.skills[i] or byName[name] then return reject("DPS") end
        if #request.skillGroups > 1 and not a.skillTypes[SkillType.MultipleReservation] then
            return reject("COMBINATION")
        end
        local row={skillId=src.gemId,name=name,minion=a.minion.minionData.name,
            count=request.skillGroups[i].minionCount,contribution=0,components={},
            spirit=a.skillData.SpiritReservedBase}
        result.skills[i]=row
        byName[name]=row
    end
end
local sum=0
for _,s in ipairs(o.SkillDPS or {}) do
    local row=byName[s.source or s.name]
    if not row or not s.dps or s.dps<=0 then return reject("DPS") end
    if s.source then
        -- PoB2 has already chosen the best source for non-stacking ailments.
        if s.count~=1 or not s.name:match("^Best .+ DPS$") then return reject("DPS") end
        table.insert(row.components,{name=s.name,dps=s.dps})
    else
        local prefix=row.minion..": "
        if row.dps or s.count~=row.count or not s.skillPart or s.skillPart:sub(1,#prefix)~=prefix then
            return reject("DPS")
        end
        row.skill=s.skillPart
        row.dps=s.dps
    end
    row.contribution=row.contribution+s.dps*s.count
    sum=sum+s.dps*s.count
end
for i=1,#request.skillGroups do
    if not result.skills[i] or not result.skills[i].dps then return reject("DPS") end
end
if not o.FullDPS or o.FullDPS<=0 or math.abs(sum-o.FullDPS)>o.FullDPS*1e-8 then
    return reject("DPS")
end
result.status="success"
result.totalDps=o.FullDPS
send(result)

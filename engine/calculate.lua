arg = {}
package.path = "./?.lua;../runtime/lua/?.lua;../runtime/lua/?/init.lua"
package.cpath = "../runtime/?.dll"
local json = require("dkjson")
local request = assert(json.decode(io.read("*a")))
print = function() end
dofile("HeadlessWrapper.lua")
newBuild()
local function send(value)
    io.write(json.encode(value), "\n")
end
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
build.spec:ImportFromNodeList(nil,c.classId,0,0,request.passiveNodeIds,{},{},{})
for _,id in ipairs(request.passiveNodeIds) do
    local node = build.spec.allocNodes[id]
    if not node or node.ascendancyName then return unsupported("PASSIVE") end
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
for i,s in ipairs(o.SkillDPS or {}) do
    local g = request.skillGroups[i]
    if not g or kind(data.gems[g.skillId]) ~= "minion" or s.count ~= g.minionCount or not s.dps or s.dps <= 0 then
        return unsupported("DPS")
    end
    table.insert(result.skills,{name=s.name,skill=s.skillPart,dps=s.dps,count=s.count})
end
if #result.skills == 1 and #request.skillGroups == 1 and o.Minion and o.FullDPS and o.FullDPS > 0 then
    result.status="success"
    result.totalDps=o.FullDPS
else
    result.warnings={"DPS"}
    result.skills={}
end
send(result)

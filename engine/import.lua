-- Convert only the editable subset. Never load saved calculations, notes or account settings.
local request = ...
local out = {build={character={},passiveNodeIds={},skillGroups={},equipment={}},warnings={}}
local b=out.build
local seen={}
local function warn(code)
    if not seen[code] then table.insert(out.warnings,code); seen[code]=true end
end
local slots={"Weapon 1","Weapon 2","Helmet","Body Armour","Gloves","Boots","Amulet","Ring 1","Ring 2","Belt"}
local function setClass(id,asc)
    local class=assert(build.spec.tree.classes[id])
    b.character.classId=id
    out.baseClass=class.name
    if asc and asc~="" and asc~="None" then out.ascendancy=asc; b.character.ascendancy=asc end
end
local ids={}
local function passive(id)
    if not id or ids[id] then return end
    ids[id]=true
    local node=build.spec.nodes[id]
    if node and (node.type=="ClassStart" or node.type=="AscendClassStart") then return end
    if not node then warn("NODES") end
    table.insert(b.passiveNodeIds,id)
end
local function skill(gems)
    local first=gems[1]
    if not first then return end
    local g=data.gems[first.gemId]
    if not g or not g.grantedEffect or g.grantedEffect.support or not tonumber(first.level) then return warn("GEMS") end
    local group={skillId=first.gemId,level=tonumber(first.level),quality=tonumber(first.quality) or 0,
        minionCount=tonumber(first.count) or 1,supports={}}
    local used={}
    for i=2,#gems do
        local gem=gems[i]
        local support=data.gems[gem.gemId]
        if support and support.grantedEffect and support.grantedEffect.support and not used[gem.gemId] and #group.supports<5 then
            table.insert(group.supports,gem.gemId)
            used[gem.gemId]=true
            if tonumber(gem.level)~=1 or (tonumber(gem.quality) or 0)~=0 then warn("SUPPORT_LEVEL") end
        else warn("GEMS") end
    end
    if #b.skillGroups>=20 or group.quality>23 or group.level>40 or group.minionCount<1 or group.minionCount>100 then return warn("GEMS") end
    table.insert(b.skillGroups,group)
end
local function equip(slot,text)
    if type(text)~="string" or #text>8192 then return warn("ITEMS") end
    text=text:gsub("Unique ID: [^\n]*\n","")
    table.insert(b.equipment,{slot=slot,itemText=text})
end
if request.api then
    local c=request.api
    local tree=build.spec.tree
    local asc=tree.ascendNameMap[c.class] or tree.internalAscendNameMap[c.class]
    local id=tree.classNameMap[c.class] or (asc and asc.classId)
    setClass(id,asc and c.class)
    b.character.level=c.level
    build.spec:SelectClass(id)
    for _,hash in ipairs(c.passives.hashes) do passive(hash) end
    for _,nodes in pairs(c.passives.specialisations or {}) do
        if #nodes>0 then warn("SETS") end
        for _,hash in ipairs(nodes) do passive(hash) end
    end
    if #(c.jewels or {})>0 then warn("ITEMS") end
    if next(c.passives.skill_overrides or {}) or next(c.passives.quest_stats or {}) then warn("SPECIAL") end
    c.jewels={}
    local expected=0
    for _,gem in ipairs(c.skills) do
        expected=expected+1+#(gem.socketedItems or {})
        local hasLevel=false
        for _,p in ipairs(gem.properties) do if p.name=="Level" then hasLevel=true end end
        if not hasLevel then warn("GEMS") end
    end
    for i,item in ipairs(c.equipment) do item.id=tostring(i) end
    build.importTab:ImportItemsAndSkills(c)
    for _,group in ipairs(build.skillsTab.socketGroupList) do skill(group.gemList) end
    for _,slot in ipairs(slots) do
        local entry=build.itemsTab.slots[slot]
        local item=entry and build.itemsTab.items[entry.selItemId]
        if item then equip(slot,item.raw) end
    end
    if #b.equipment~=#c.equipment then warn("ITEMS") end
    local actual=#b.skillGroups
    for _,group in ipairs(b.skillGroups) do actual=actual+#group.supports end
    if #b.skillGroups~=#c.skills or expected~=actual then warn("GEMS") end
    warn("COUNTS")
else
    local root=assert(require("xml").ParseXML(request.xml))
    assert(#root==1 and root[1].elem=="PathOfBuilding2")
    local function children(parent,key)
        local list={}
        for _,e in ipairs(parent or {}) do
            if type(e)=="table" and e.elem==key then table.insert(list,e) end
        end
        return list
    end
    local function child(parent,key) return children(parent,key)[1] end
    local function active(parent,key,attr)
        if not parent then return end
        local index=parent.attrib[attr] or "1"
        for i,e in ipairs(children(parent,key)) do
            if (e.attrib.id or tostring(i))==index then return e end
        end
    end
    local meta=assert(child(root[1],"Build")).attrib
    local spec=assert(active(child(root[1],"Tree"),"Spec","activeSpec")).attrib
    local id=build.spec.tree.classNameMap[meta.className] or tonumber(spec.classId)
    setClass(id,meta.ascendClassName)
    b.character.level=assert(tonumber(meta.level))
    if spec.masteryEffects and spec.masteryEffects~="" then warn("SPECIAL") end
    if spec.treeVersion~=build.spec.treeVersion then warn("NODES") end
    for hash in assert(spec.nodes):gmatch("%d+") do passive(tonumber(hash)) end
    local skills=active(child(root[1],"Skills"),"SkillSet","activeSkillSet")
    if not skills then warn("GEMS") end
    for _,group in ipairs(children(skills,"Skill")) do
        local gems={}
        if group.attrib.enabled~="false" then
            for _,gem in ipairs(children(group,"Gem")) do
                if gem.attrib.enabled~="false" then table.insert(gems,gem.attrib) else warn("GEMS") end
            end
            skill(gems)
        else warn("GEMS") end
    end
    local items=child(root[1],"Items")
    local set=active(items,"ItemSet","activeItemSet")
    local raw,selected={},{}
    for _,item in ipairs(children(items,"Item")) do raw[item.attrib.id]=item[1] end
    for _,s in ipairs(children(set,"Slot")) do
        if (tonumber(s.attrib.itemId) or 0)>0 then selected[s.attrib.name]=s.attrib.itemId end
    end
    for _,slot in ipairs(slots) do
        if selected[slot] then equip(slot,raw[selected[slot]]); selected[slot]=nil end
    end
    if next(selected) or not set then warn("ITEMS") end
    warn("CONFIG")
end
return out

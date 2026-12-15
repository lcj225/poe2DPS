import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import type {FastifyInstance} from "fastify";
const dir=resolve(import.meta.dirname,"../../data/local");
export function registerPassives(app:FastifyInstance){
app.get("/api/v1/game-data/passives",async(_req,reply)=>{try{const data=JSON.parse(await readFile(resolve(dir,"passives.json"),"utf8"));if(!Array.isArray(data))throw Error("Invalid data");return data;}catch(e){return reply.code((e as NodeJS.ErrnoException).code==="ENOENT"?503:500).send({error:"Passive data unavailable; run import-passives"});}});
app.get<{Params:{file:string}}>("/api/v1/game-data/assets/:file",async(req,reply)=>{if(!["skills.webp","skills-disabled.webp"].includes(req.params.file))return reply.code(404).send();try{return reply.type("image/webp").send(await readFile(resolve(dir,req.params.file)));}catch{return reply.code(404).send();}});
}

import Fastify from "fastify";
import type { CalculationResult } from "@poe2dps/shared";
import {registerPassives} from "./passives.js";
const app = Fastify({logger:true});
registerPassives(app);
app.get("/api/v1/health", async () => ({status:"ok", engine:"unverified"}));
app.post("/api/v1/calculations", {schema:{body:{type:"object",required:["character","passiveNodeIds","skillGroups","equipment"],properties:{character:{type:"object",required:["name","level"],properties:{name:{type:"string"},level:{type:"integer",minimum:1,maximum:100}}},passiveNodeIds:{type:"array",items:{type:"integer"}},skillGroups:{type:"array",items:{type:"object"}},equipment:{type:"array",items:{type:"object"}}}}}}, async (): Promise<CalculationResult> => ({status:"unsupported",totalDps:null,warnings:["PoB2 engine not connected"]}));
await app.listen({host:"127.0.0.1",port:8080});

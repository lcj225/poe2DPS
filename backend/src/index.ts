import { createApp } from "./app.js";
const app = await createApp();
console.log(await app.listen({ host: "127.0.0.1", port: 8080 }));

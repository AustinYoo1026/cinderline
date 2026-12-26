import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { pathToFileURL } from "node:url";
import { physics } from "./physics.js";
import { MatchRoom } from "./room.js";

export async function startServer(port: number) {
  const server = new Server({ transport: new WebSocketTransport(), greet: false, gracefullyShutdown: false });
  server.define("match", MatchRoom);
  await physics(); await server.listen(port);
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 2567);
  await startServer(port); console.log(`Cinderline server on http://localhost:${port}`);
}

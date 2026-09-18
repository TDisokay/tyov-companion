import { body, handle, identity, limit } from "../../../server/http";
import { createRoom, listRooms, joinRoom } from "../../../server/rooms";
export const runtime = "nodejs";
export async function GET(req: Request) {
  return handle(async () => {
    const user = await identity(req);
    await limit(`list:${user.id}`, 60);
    return listRooms(user.id);
  });
}
export async function POST(req: Request) {
  return handle(async () => {
    const user = await identity(req);
    await limit(`rooms:${user.id}`, 10);
    const data = await body(req);
    return new URL(req.url).searchParams.get("action") === "join"
      ? joinRoom(user, data)
      : createRoom(user, data);
  });
}

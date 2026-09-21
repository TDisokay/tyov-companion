import { body, handle, identity, limit, rate } from "../../../server/http";
import { createRoom, joinRoom, listRoomsQuery } from "../../../server/rooms";
import { transaction } from "../../../server/sql";
export const runtime = "nodejs";
export async function GET(req: Request) {
  return handle(async () => {
    const user = await identity(req);
    return transaction(async (db) => {
      await rate(db, `list:${user.id}`, 60);
      return listRoomsQuery(db, user.id);
    });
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

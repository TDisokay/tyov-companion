import { z } from "zod";
import { body, handle, identity, limit } from "../../../../server/http";
import { readRoom, roomCommand } from "../../../../server/rooms";
export const runtime = "nodejs";
const viewOf = (req: Request) =>
  z
    .enum(["full", "record", "prompt", "journal", "shared", "activity", "room"])
    .parse(new URL(req.url).searchParams.get("view") ?? "full");
type Context = { params: Promise<{ id: string }> };
export async function GET(req: Request, c: Context) {
  return handle(async () => {
    const user = await identity(req);
    const id = z
      .string()
      .uuid()
      .parse((await c.params).id);
    await limit(`read:${user.id}`, 180);
    return readRoom(id, user.id);
  });
}
export async function POST(req: Request, c: Context) {
  return handle(async () => {
    const user = await identity(req);
    const id = z
      .string()
      .uuid()
      .parse((await c.params).id);
    await limit(`write:${user.id}`, 60);
    return roomCommand(id, user, await body(req));
  });
}

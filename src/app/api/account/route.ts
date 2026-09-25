import { body, handle, identity, limit } from "../../../server/http";
import { readProfile, updateProfile } from "../../../server/profiles";
export const runtime = "nodejs";
export async function GET(req: Request) {
  return handle(async () => {
    const user = await identity(req);
    await limit(`profile-read:${user.id}`, 60);
    return readProfile(user.id);
  });
}
export async function POST(req: Request) {
  return handle(async () => {
    const user = await identity(req);
    await limit(`profile-write:${user.id}`, 20);
    return updateProfile(user.id, await body(req));
  });
}

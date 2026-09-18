import { GameClient } from "../../../client/GameClient";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <GameClient id={(await params).id} mode="room" />;
}

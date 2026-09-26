"use client";
import type { GameSnapshot, RoomPlayer } from "../../domain/types";
import type { GameCommand } from "../../application/contracts";
import { Avatar } from "../ui/Avatar";
import { Button, Panel } from "../ui/primitives";

interface RoomPanelProps {
  state: GameSnapshot;
  members: RoomPlayer[];
  ownerId: string;
  userId: string | null;
  code: string;
  saving: boolean;
  act: (command: GameCommand) => void;
}

export function RoomPanel({
  state,
  members,
  ownerId,
  userId,
  code,
  saving,
  act,
}: RoomPanelProps) {
  return (
    <Panel title="Around the table">
      <ul className="member-list">
        {members.map((m) => (
          <li key={m.userId}>
            <Avatar name={m.profile?.username} src={m.profile?.avatarUrl} />
            <div>
              <strong>
                {m.profile?.username ?? "Player"}
                {m.userId === userId ? " (you)" : ""}
                {m.userId === ownerId ? " · Owner" : ""}
              </strong>
              {m.profile?.pronouns && <small>{m.profile.pronouns}</small>}
              <small>
                {state.vampires.find((v) => v.playerId === m.userId)?.name ??
                  "Creating a vampire"}
              </small>
            </div>
          </li>
        ))}
      </ul>
      {code && ownerId === userId && state.game.status === "creation" && (
        <p className="note">
          Invitation code: <strong>{code}</strong>
          <br />
          Expires in seven days. Share it with your group.
        </p>
      )}
      {state.game.status === "creation" && members.length < 2 && (
        <p className="note">
          Invite at least one other player. Two players must join and everyone
          must create a vampire before the chronicle can begin.
        </p>
      )}
      {ownerId === userId ? (
        <div className="flex flex-wrap gap-3">
          {state.game.status === "creation" && (
            <>
              <Button
                disabled={
                  saving ||
                  members.length < 2 ||
                  members.some(
                    (member) =>
                      !state.vampires.some((v) => v.playerId === member.userId),
                  )
                }
                onClick={() => act({ kind: "start" })}
              >
                Start chronicle
              </Button>
              <Button
                variant="secondary"
                disabled={saving}
                onClick={() => act({ kind: "rotateInvite" })}
              >
                Refresh invite
              </Button>
            </>
          )}
          {state.game.status !== "ended" && (
            <Button
              variant="primary"
              disabled={saving}
              onClick={() => {
                if (
                  confirm(
                    "Close this room for everyone? Existing records remain readable.",
                  )
                )
                  act({ kind: "close" });
              }}
            >
              Close room
            </Button>
          )}
        </div>
      ) : (
        <Button
          variant="primary"
          disabled={saving}
          onClick={() => {
            if (
              confirm(
                "Leave this room? Your vampire remains in its archive and you lose room access.",
              )
            )
              act({ kind: "leave" });
          }}
        >
          Leave room
        </Button>
      )}
    </Panel>
  );
}

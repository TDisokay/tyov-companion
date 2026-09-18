"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { RoomLobby } from "../components/rooms/RoomLobby";
import { emptyGame } from "../application/create";
import { api, configured } from "./supabase";
import { ErrorNotice } from "../components/ui/primitives";
export function RoomsHome() {
  const [rooms, setRooms] = useState<
      { id: string; title: string; mode: string; status: string }[]
    >([]),
    [error, setError] = useState("");
  const [theft, setTheft] = useState(false),
    [fast, setFast] = useState(false);
  const requestId = useRef<{ id: string; signature: string } | null>(null);
  useEffect(() => {
    if (configured())
      void api("/api/rooms")
        .then(setRooms)
        .catch((e) => setError(e.message));
  }, []);
  return (
    <div className="home">
      <nav className="home-nav">
        <Link href="/">Solo chronicles</Link>
        <Link href="/login">Sign in / account</Link>
      </nav>
      {!configured() ? (
        <p className="note">
          Multiplayer needs Supabase configuration. Solo mode works without it.
        </p>
      ) : (
        <>
          {error && <ErrorNotice message={error} />}
          <div className="game-nav">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={theft}
                onChange={(e) => {
                  setTheft(e.target.checked);
                  requestId.current = null;
                }}
              />
              Enable optional Resource theft
            </label>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={fast}
                onChange={(e) => {
                  setFast(e.target.checked);
                  requestId.current = null;
                }}
              />
              Use accelerated 2d10 − d6
            </label>
          </div>
          <RoomLobby
            room={null}
            snapshot={emptyGame(
              "00000000-0000-4000-8000-000000000000",
              "Rooms",
              "epistolary",
            )}
            connected
            onCreate={async (title, mode) => {
              const signature = JSON.stringify({ title, mode, theft, fast });
              if (requestId.current?.signature !== signature)
                requestId.current = { id: crypto.randomUUID(), signature };
              const result = await api("/api/rooms", {
                commandId: requestId.current.id,
                title,
                mode,
                allowTheft: theft,
                diceCount: fast ? 2 : 1,
              });
              sessionStorage.setItem(
                `tyov-invite:${result.id}`,
                result.joinCode,
              );
              window.location.assign(`/rooms/${result.id}`);
            }}
            onJoin={async (code) => {
              const result = await api("/api/rooms?action=join", { code });
              window.location.assign(`/rooms/${result.id}`);
            }}
            onLeave={async () => {}}
          />
          <h2 className="mt-8">Your rooms</h2>
          <ul className="trait-list">
            {rooms.map((room) => (
              <li key={room.id}>
                <Link className="muted-link" href={`/rooms/${room.id}`}>
                  {room.title}
                </Link>{" "}
                · {room.mode} · {room.status}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

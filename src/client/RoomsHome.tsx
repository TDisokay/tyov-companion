"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { RoomLobby } from "../components/rooms/RoomLobby";
import { emptyGame } from "../application/create";
import { api, configured, supabase, SessionExpiredError } from "./supabase";
import { ErrorNotice } from "../components/ui/primitives";
export function RoomsHome() {
  const [rooms, setRooms] = useState<
      { id: string; title: string; mode: string; status: string }[]
    >([]),
    [error, setError] = useState("");
  const [theft, setTheft] = useState(false),
    [fast, setFast] = useState(false);
  const requestId = useRef<{ id: string; signature: string } | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  useEffect(() => {
    if (!configured()) return;
    const load = () =>
      void api("/api/rooms")
        .then(setRooms)
        .catch((e) => {
          if (e instanceof SessionExpiredError) {
            setAuthenticated(false);
            setError("");
          } else setError(e.message);
        });
    const { data } = supabase().auth.onAuthStateChange((_event, session) => {
      setAuthenticated(Boolean(session));
      if (session) {
        setError("");
        setTimeout(load, 0);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return (
    <div className="home">
      {!configured() ? (
        <p className="note">
          Multiplayer needs Supabase configuration. Solo mode works without it.
        </p>
      ) : (
        <>
          {error && <ErrorNotice message={error} />}
          {!authenticated && (
            <p className="note">
              <Link href="/login?reauth=1">Sign in</Link> to create or join a
              room.
            </p>
          )}
          <RoomLobby
            settings={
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
            }
            room={null}
            snapshot={emptyGame(
              "00000000-0000-4000-8000-000000000000",
              "Rooms",
              "epistolary",
            )}
            connected={authenticated}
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
          <section className="rooms-section" aria-labelledby="your-rooms">
            <header className="panel-heading">
              <div>
                <p className="eyebrow">Return to your correspondence</p>
                <h2 id="your-rooms">Your rooms</h2>
              </div>
              <span className="badge">{rooms.length}</span>
            </header>
            {!rooms.length ? (
              <p className="empty-state">
                No rooms yet. Create a room or join with an invitation above.
              </p>
            ) : (
              <div className="room-grid">
                {rooms.map((room) => (
                  <Link
                    className="room-card"
                    key={room.id}
                    href={`/rooms/${room.id}`}
                  >
                    <h3>{room.title}</h3>
                    <p className="small muted">
                      {room.mode === "live"
                        ? "Live · Take turns together"
                        : "Epistolary · Write at your own pace"}
                    </p>
                    <div className="card-title">
                      <span className="badge">
                        {room.status === "creation"
                          ? "Preparing"
                          : room.status === "playing"
                            ? "In progress"
                            : "Ended"}
                      </span>
                      <span className="room-open">Open room →</span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

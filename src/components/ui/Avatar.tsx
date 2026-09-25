"use client";
import Image from "next/image";
import { useState } from "react";

export function Avatar({
  name = "Player",
  src = "",
  large = false,
}: {
  name?: string | undefined;
  src?: string | undefined;
  large?: boolean;
}) {
  const [failed, setFailed] = useState("");
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => Array.from(part)[0])
      .join("")
      .toUpperCase() || "P";
  return (
    <span
      className={`player-avatar${large ? " player-avatar-large" : ""}`}
      aria-hidden="true"
    >
      {src && src !== failed ? (
        <Image
          src={src}
          alt=""
          width={large ? 144 : 40}
          height={large ? 144 : 40}
          unoptimized
          onError={() => setFailed(src)}
        />
      ) : (
        initials
      )}
    </span>
  );
}

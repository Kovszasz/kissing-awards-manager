import { createContext, useContext, useEffect, useState } from "react";
import { Img, staticFile, useBufferState } from "remotion";
import { Video } from "@remotion/media";
import type { Member } from "./model";

export type LoadAsset = (uri: string) => Promise<Blob>;
export const AssetLoader = createContext<LoadAsset | null>(null);

// Web previews use authenticated, short-lived blob URLs. Studio uses private
// files prepared locally by the CLI. Never put a download token in the props.
function useAsset(src: string | null) {
  const load = useContext(AssetLoader);
  const { delayPlayback } = useBufferState();
  const [asset, set] = useState<{ src: string; url: string | null }>();
  useEffect(() => {
    if (!src || !load) return;
    let active = true;
    let url = "";
    const handle = delayPlayback();
    load(src)
      .then((blob) => {
        if (!active) return;
        url = URL.createObjectURL(blob);
        set({ src, url });
      })
      .catch(() => {
        if (active) set({ src, url: null });
      })
      .finally(handle.unblock);
    return () => {
      active = false;
      handle.unblock();
      if (url) URL.revokeObjectURL(url);
    };
  }, [src, load, delayPlayback]);
  if (!src) return null;
  if (!load) return src.startsWith("gs://") ? null : staticFile(src);
  return asset?.src === src ? asset.url : undefined;
}

export const Portrait = ({ member, size }: { member: Member; size: number }) => {
  const url = useAsset(member.avatar);
  const [failed, setFailed] = useState(false);
  const initials = member.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();
  const caption = member.name.trim();
  return (
    <div
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: "50%",
        overflow: "hidden",
        border: Math.max(8, size * 0.058) + "px solid " + member.color,
        backgroundColor: "#fff8ef",
        display: "grid",
        placeItems: "center",
        color: "#231a2b",
        fontWeight: 900,
        fontSize: size * (initials.length > 1 ? 0.32 : 0.46),
        boxShadow: "0 9px 0 #190e2826",
        boxSizing: "border-box",
      }}
    >
      {url && !failed ? (
        <Img
          src={url}
          alt={member.name}
          pauseWhenLoading
          onError={() => setFailed(true)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: "grayscale(1)",
            minHeight: 0,
          }}
        />
      ) : (
        <div
          style={{ display: "grid", justifyItems: "center", gap: size * 0.022, lineHeight: 1.03 }}
        >
          <span>{initials}</span>
          {size <= 270 && caption !== initials && (
            <span
              style={{
                width: size * 0.73,
                whiteSpace: "nowrap",
                textOverflow: "ellipsis",
                overflow: "hidden",
                fontSize: Math.min(size * 0.158, (size * 1.21) / Math.min(caption.length || 1, 10)),
                fontWeight: 700,
              }}
            >
              {caption}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export const Asset = ({
  src,
  fit,
  video = false,
}: {
  src: string;
  fit: "contain" | "cover";
  video?: boolean;
}) => {
  const url = useAsset(src);
  const [failed, setFailed] = useState(false);
  if (!url || failed)
    return (
      <div
        style={{
          color: "#271a2e",
          fontSize: 47,
          fontWeight: 700,
          background: "#fff8ef",
          padding: 38,
          textAlign: "center",
          margin: "auto",
        }}
      >
        {url === undefined ? "Betöltés…" : "A fájl nem érhető el."}
      </div>
    );
  if (video)
    return (
      <Video
        src={url}
        muted
        objectFit={fit}
        style={{ width: "100%", height: "100%" }}
        fallbackOffthreadVideoProps={{ onError: () => setFailed(true) }}
      />
    );
  return (
    <Img
      src={url}
      alt=""
      pauseWhenLoading
      onError={() => setFailed(true)}
      style={{ width: "100%", height: "100%", objectFit: fit }}
    />
  );
};

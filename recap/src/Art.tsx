import { AbsoluteFill, Img, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { ReactNode } from "react";
import type { Settings } from "./model";
import { palettes } from "./model";
import garden from "./art/garden.svg";
import paper from "./art/paper.svg";
import waves from "./art/waves.svg";

export const displayFont = '"Archivo Variable", sans-serif';
export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const Rise = ({
  children,
  delay = 0,
  distance = 80,
  zoom = false,
}: {
  children: ReactNode;
  delay?: number;
  distance?: number;
  zoom?: boolean;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = spring({
    frame: frame - delay * fps,
    fps,
    config: { damping: 17, stiffness: 138, mass: 0.9 },
  });
  return (
    <div
      style={{
        translate: "0 " + (1 - t) * distance + "px",
        scale: zoom ? 0.65 + 0.35 * t : 1,
        opacity: interpolate(t, [0, 0.8], [0, 1], clamp),
      }}
    >
      {children}
    </div>
  );
};

export const Backdrop = ({
  variant,
  palette,
}: {
  variant: "paper" | "garden" | "waves" | "ribbons";
  palette: Settings["palette"];
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const colors = palettes[palette];
  const phase = frame / fps;
  if (variant === "ribbons") {
    const shift = Math.sin(phase * 0.6) * 55;
    return (
      <AbsoluteFill style={{ background: colors.red, overflow: "hidden" }}>
        <div
          style={{
            position: "absolute",
            background: colors.orange,
            width: 2800,
            height: 900,
            left: -930,
            top: 930 + shift,
            rotate: "45deg",
            boxShadow: "inset 0 64px #32102f40",
          }}
        />
        <div
          style={{
            position: "absolute",
            background: colors.teal,
            width: 2400,
            height: 680,
            top: -538 + shift,
            left: -70,
            rotate: "48deg",
            boxShadow: "0 45px #25163442",
          }}
        />
        <div
          style={{
            position: "absolute",
            width: 185,
            background: colors.teal,
            top: -80,
            height: 1870,
            left: -116 + shift / 2,
            rotate: "-2deg",
            boxShadow: "30px 0 #24192b3b",
          }}
        />
        <div
          style={{
            position: "absolute",
            borderWidth: 17,
            borderStyle: "solid",
            borderColor: "#fff4",
            borderRadius: "50%",
            width: 345,
            height: 345,
            bottom: 28,
            right: -210 + shift,
          }}
        />
        <AbsoluteFill
          style={{ background: "linear-gradient(#21092436,#21092417 80%,#21092435)" }}
        />
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill
      style={{
        backgroundColor: variant === "waves" ? "#f8e9ed" : colors.paper,
        overflow: "hidden",
      }}
    >
      <Img
        src={{ paper, garden, waves }[variant]}
        alt=""
        showInTimeline={false}
        style={{
          width: "100%",
          height: "100%",
          scale: 1.045,
          translate: Math.sin(phase * 0.7) * 12 + "px " + Math.cos(phase * 0.75) * 26 + "px",
          filter:
            palette === "classic"
              ? "none"
              : "hue-rotate(" + (palette === "citrus" ? "48" : "285") + "deg)",
        }}
      />
    </AbsoluteFill>
  );
};

export const Confetti = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {Array.from({ length: 60 }, (_, i) => {
        const t = ((frame / fps) * 0.28 + i * 0.618) % 1;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: ((i * 197) % 1080) + 60 * Math.sin(t * 11 + i),
              top: t * 2160 - 120,
              width: 15 + (i % 8),
              height: 32,
              rotate: i * 20 + t * 750 + "deg",
              scale: "1 " + Math.cos(t * 25 + i),
              background: ["#ffd321", "#ff3656", "#2564ee", "#139488", "#fff"][i % 5],
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};

import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { Backdrop, clamp, displayFont, Rise } from "./Art";
import { Heading, type SceneProps } from "./Scenes";

export const Chart = ({ config, story }: SceneProps) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const rows = story.entries!.map((entry) => ({
    ...entry,
    member: config.members.find((person) => person.id === entry.members[0])!,
  }));
  const max = Math.max(...config.members.map((person) => person.images), 1);
  const columns = rows.length > 10 ? 3 : 2;
  const rates = story.kind === "rates";
  return (
    <>
      <Backdrop variant="ribbons" palette={config.settings.palette} />
      <AbsoluteFill
        style={{
          justifyContent: "center",
          alignItems: "center",
          gap: 78,
          color: "white",
          textAlign: "center",
        }}
      >
        <Rise>
          <Heading title={story.title} />
        </Rise>
        <div
          style={{
            display: "grid",
            gap: rates ? 14 : 11,
            gridTemplateColumns: rates ? "repeat(" + columns + ", 1fr)" : "1fr",
            width: 900,
            fontFamily: displayFont,
            fontWeight: 700,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {rows.map(({ member, value, place }, i) => {
            const t = interpolate(frame / fps, [0.24 + i * 0.073, 0.95 + i * 0.073], [0, 1], clamp);
            const shade = Math.round(100 + (i / Math.max(1, rows.length - 1)) * 220);
            const nameSize = Math.max(23, Math.min(42, 418 / member.name.length));
            return rates ? (
              <Rise key={place} delay={0.2 + i * 0.075} distance={50} zoom>
                <div
                  style={{
                    background: "hsl(" + (233 - shade * 0.74) + ",63%,27%)",
                    borderRadius: 16,
                    padding: "24px 12px",
                    minHeight: 178,
                    boxSizing: "border-box",
                    display: "grid",
                    alignContent: "center",
                    gap: 13,
                  }}
                >
                  <div style={{ fontSize: nameSize, overflowWrap: "anywhere", lineHeight: 1.08 }}>
                    {member.name}
                  </div>
                  <div style={{ fontSize: 61, fontWeight: 900, letterSpacing: "-.04em" }}>
                    {value}
                  </div>
                </div>
              </Rise>
            ) : (
              <div
                key={place}
                style={{
                  display: "grid",
                  gridTemplateColumns: "235px 1fr 114px",
                  gap: 16,
                  alignItems: "center",
                  fontSize: 43,
                  opacity: Math.min(1, t * 5),
                  height: 74,
                }}
              >
                <div
                  style={{
                    textAlign: "right",
                    overflowWrap: "anywhere",
                    lineHeight: 1.05,
                    fontSize: nameSize,
                  }}
                >
                  {member.name}
                </div>
                <div style={{ width: "100%", backgroundColor: "#fff2", borderRadius: 6 }}>
                  <div
                    style={{
                      height: 67,
                      borderRadius: 6,
                      background: "#211929",
                      minWidth: 7,
                      width: (member.images / max) * 100 * t + "%",
                    }}
                  />
                </div>
                <div style={{ textAlign: "left", fontWeight: 900 }}>{value}</div>
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </>
  );
};

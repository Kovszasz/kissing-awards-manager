import {
  AbsoluteFill,
  Img,
  Interactive,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { CSSProperties } from "react";
import { palettes, type Recap, type TimedStory } from "./model";
import { Asset, Portrait } from "./Media";
import { Backdrop, clamp, Confetti, displayFont, Rise } from "./Art";
import kiss from "./art/kiss.svg";
import trophy from "./art/cup.svg";

export type SceneProps = { story: TimedStory; config: Recap };
const centered: CSSProperties = {
  alignItems: "center",
  justifyContent: "center",
  textAlign: "center",
};
const bold: CSSProperties = {
  fontFamily: displayFont,
  fontWeight: 900,
  letterSpacing: "-.035em",
  lineHeight: 1.01,
};

export const Heading = ({ title, outline = false }: { title: string; outline?: boolean }) => (
  <div
    style={{
      ...bold,
      maxWidth: 890,
      textWrap: "balance",
      fontSize: title.length > 39 ? 70 : title.length > 24 ? 79 : 92,
      textTransform: "uppercase",
      overflowWrap: "anywhere",
      WebkitTextStroke: outline ? "3.5px currentColor" : undefined,
      WebkitTextFillColor: outline ? "transparent" : undefined,
    }}
  >
    {title}
  </div>
);

export const Cover = ({ story, config }: SceneProps) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const colors = palettes[config.settings.palette];
  const opening = story.kind === "cover";
  const main = story.kind === "main";
  const title = config.settings.title.toLocaleUpperCase("hu-HU");
  return (
    <>
      <Backdrop variant="paper" palette={config.settings.palette} />
      <AbsoluteFill style={{ ...centered, color: colors.ink, ...bold }}>
        <div
          style={{
            width: 835,
            height: 553,
            position: "absolute",
            top: 646,
            backgroundImage: "radial-gradient(circle, " + colors.ink + " 0 11px, transparent 12px)",
            backgroundSize: "140px 138px",
            backgroundPositionY: Math.sin(frame / fps) * 24,
          }}
        />
        <div style={{ position: "absolute", top: 180, width: 990 }}>
          <Rise>
            {opening ? (
              <>
                <div style={{ fontSize: 190 }}>{config.year}</div>
                <div
                  style={{ fontSize: Math.min(169, 1380 / title.length), overflowWrap: "anywhere" }}
                >
                  {title}
                </div>
              </>
            ) : main ? (
              <Interactive.Div name="Main award opener" style={{ fontSize: 144 }}>
                JÖJJÖN
                <br />A FŐ
              </Interactive.Div>
            ) : (
              <Interactive.Div name="Closing greeting" style={{ fontSize: 148 }}>
                PUSZIKBAN
                <br />
                GAZDAG
              </Interactive.Div>
            )}
          </Rise>
        </div>
        <Rise delay={0.25} distance={0} zoom>
          <Img
            name="Kiss"
            src={kiss}
            alt=""
            style={{ width: 658, rotate: -13 + Math.sin((frame / fps) * 2.4) * 4 + "deg" }}
          />
        </Rise>
        <div style={{ position: "absolute", top: 1190, width: "100%" }}>
          {opening ? (
            ["AWARDS", "AWARDS", "AWARDS"].map((word, i) => (
              <div
                key={i}
                style={{
                  fontSize: 154,
                  lineHeight: 0.88,
                  color: i === 1 ? colors.ink : "transparent",
                  WebkitTextStroke: "4px " + colors.ink,
                  translate:
                    interpolate(
                      frame,
                      [(i * 0.12 + 0.25) * fps, (i * 0.12 + 0.74) * fps],
                      [i === 1 ? -1130 : 1130, 0],
                      clamp,
                    ) + "px",
                }}
              >
                {word}
              </div>
            ))
          ) : main ? (
            <Rise delay={0.5}>
              <Interactive.Div name="Category" style={{ fontSize: 134, lineHeight: 1.05 }}>
                KATEGÓRIA
              </Interactive.Div>
              <Interactive.Div
                name="Main award metric"
                style={{ fontSize: 69, marginTop: 38, fontWeight: 750 }}
              >
                A LEGTÖBB
                <br />
                BEKÜLDÖTT KÉP
              </Interactive.Div>
            </Rise>
          ) : (
            <Rise delay={0.44}>
              <div style={{ fontSize: 125 }}>
                {Number(config.year) + 1}-ES ÉVET
                <br />
                <span style={{ WebkitTextStroke: "4px " + colors.ink, color: "transparent" }}>
                  KÍVÁNUNK!
                </span>
              </div>
            </Rise>
          )}
        </div>
        {(opening || (!main && config.settings.credits)) && (
          <div
            style={{
              position: "absolute",
              top: opening ? 1618 : 1512,
              width: "fit-content",
              maxWidth: 890,
              background: colors.paper,
              padding: "8px 18px",
              borderRadius: 16,
              fontFamily: '"Montserrat Variable", sans-serif',
              fontSize: opening ? 34 : 36,
              letterSpacing: 0,
              fontWeight: 600,
              lineHeight: 1.12,
              overflowWrap: "anywhere",
            }}
          >
            {opening ? "Az adatok nem 100%-os pontosságúak" : config.settings.credits}
          </div>
        )}
      </AbsoluteFill>
    </>
  );
};

function people(config: Recap, ids: string[]) {
  return config.members.filter((m) => ids.includes(m.id));
}

const Faces = ({
  config,
  ids,
  size,
  gap = 22,
  width = 900,
}: {
  config: Recap;
  ids: string[];
  size: number;
  gap?: number;
  width?: number;
}) => (
  <div style={{ ...centered, display: "flex", flexWrap: "wrap", gap, width, marginInline: "auto" }}>
    {people(config, ids).map((member, i) => (
      <Rise key={member.id} delay={i * 0.057} zoom>
        <Portrait member={member} size={size} />
      </Rise>
    ))}
  </div>
);

export const Team = ({ story, config }: SceneProps) => {
  const { members, value } = story.entries![0];
  const roster = story.kind === "roster";
  const count = members.length;
  const size = count <= 1 ? 600 : count <= 4 ? 392 : count <= 9 ? 266 : 248;
  return (
    <>
      <Backdrop variant="garden" palette={config.settings.palette} />
      <AbsoluteFill style={{ ...centered, gap: 85 }}>
        <Rise>
          <Heading title={story.title} outline={roster} />
        </Rise>
        {count ? (
          <Faces config={config} ids={members} size={size} gap={26} />
        ) : (
          <Rise zoom delay={0.34}>
            <Img name="Group kiss" src={kiss} alt="" style={{ width: 715, rotate: "-12deg" }} />
          </Rise>
        )}
        {value && (
          <Rise delay={0.55}>
            <div
              style={{
                maxWidth: 810,
                fontSize: 64,
                lineHeight: 1.24,
                fontWeight: 650,
                textWrap: "balance",
              }}
            >
              {value}
            </div>
          </Rise>
        )}
      </AbsoluteFill>
    </>
  );
};

export const Stats = ({ story, config }: SceneProps) => {
  const facts = story.facts!;
  return (
    <>
      <Backdrop variant="garden" palette={config.settings.palette} />
      <AbsoluteFill style={{ ...centered, gap: facts.length > 2 ? 80 : 143 }}>
        <Rise>
          <Heading title={story.title} outline />
        </Rise>
        {facts.map(({ label, value }, i) => (
          <Rise key={label} delay={0.45 + i * 1.02}>
            <div
              style={{
                maxWidth: 846,
                fontSize: 51,
                fontWeight: 550,
                textWrap: "balance",
                lineHeight: 1.2,
              }}
            >
              {label}
            </div>
            <div
              style={{
                ...bold,
                fontSize: facts.length === 1 ? 272 : facts.length > 2 ? 126 : 147,
                marginTop: 16,
              }}
            >
              {value}
            </div>
          </Rise>
        ))}
      </AbsoluteFill>
    </>
  );
};

export const Award = ({ config, story }: SceneProps) => {
  const pair = story.id.startsWith("kozos-");
  const last = story.kind === "last";
  const { place, members, value } = story.entries![0];
  const names = people(config, members)
    .map((m) => m.name)
    .join(" & ");
  return (
    <>
      <Backdrop variant={pair || last ? "waves" : "ribbons"} palette={config.settings.palette} />
      <AbsoluteFill
        style={{
          ...centered,
          color: pair || last ? palettes[config.settings.palette].ink : "white",
          textShadow: pair || last ? "none" : "0 5px 16px #2c0f3040",
          gap: 46,
        }}
      >
        <Rise>
          <Heading title={story.title} outline={pair} />
        </Rise>
        <Rise delay={0.25}>
          <div style={{ fontSize: 58, fontWeight: 550 }}>
            {place}. helyezett{pair && "ek"}
          </div>
        </Rise>
        <Rise delay={0.48} zoom>
          <Faces config={config} ids={members} size={pair ? 387 : 637} />
        </Rise>
        <Rise delay={0.74}>
          <div
            style={{
              width: 840,
              overflowWrap: "anywhere",
              textWrap: "balance",
              fontSize: names.length > 38 ? 40 : 57,
              fontWeight: 650,
            }}
          >
            {names}
          </div>
        </Rise>
        <Rise delay={0.94} zoom>
          <div style={{ ...bold, fontSize: 150 }}>{value}</div>
        </Rise>
        {pair && (
          <Rise delay={1.16} zoom>
            <Img
              name="Podium cup"
              src={trophy}
              alt=""
              style={{
                width: 245,
                filter:
                  place === 2
                    ? "grayscale(1)"
                    : place === 3
                      ? "sepia(.7) saturate(1.7) brightness(.84)"
                      : undefined,
              }}
            />
          </Rise>
        )}
        {last && (
          <Rise delay={1.16}>
            <Interactive.Div name="Encouragement" style={{ fontSize: 55, fontWeight: 650 }}>
              Szedd össze magad!
            </Interactive.Div>
          </Rise>
        )}
      </AbsoluteFill>
    </>
  );
};

export const Podium = ({ config, story }: SceneProps) => {
  const pairs = story.id === "pairs";
  const entries = story.entries!;
  return (
    <>
      <Backdrop variant={pairs ? "waves" : "ribbons"} palette={config.settings.palette} />
      <AbsoluteFill
        style={{
          ...centered,
          color: pairs ? palettes[config.settings.palette].ink : "white",
          textShadow: pairs ? "none" : "0 5px 15px #35102248",
          gap: 48,
        }}
      >
        <Rise>
          <Heading title={story.title} outline={pairs} />
        </Rise>
        {entries.map(({ place, members, value }, i) => {
          const size = Math.min(192, (852 - 12 * (members.length - 1)) / members.length);
          return (
            <Rise key={place} delay={0.35 + (entries.length - 1 - i) * (pairs ? 1 : 2.3)}>
              <div style={{ fontSize: 47, fontWeight: 600, marginBottom: 13 }}>
                {place}. helyezett{(pairs || members.length > 1) && "ek"}
              </div>
              <Faces config={config} ids={members} size={size} gap={12} />
              <div style={{ ...bold, fontSize: 103, marginTop: 15 }}>{value}</div>
            </Rise>
          );
        })}
      </AbsoluteFill>
    </>
  );
};

export const Cup = ({ config, story }: SceneProps) => {
  const winner = people(config, story.entries?.[0]?.members || [])[0];
  const frame = useCurrentFrame();
  const images = story.media || [];
  const image = images[Math.floor((frame / story.frames) * images.length)];
  return (
    <>
      <Backdrop variant="waves" palette={config.settings.palette} />
      <AbsoluteFill style={{ ...centered, gap: 76 }}>
        <Rise>
          <Heading title={story.title} />
        </Rise>
        <Rise delay={0.25} zoom>
          {image ? (
            <div style={{ display: "flex", width: 920, height: 1090 }}>
              <Asset key={image.src} src={image.src} fit="contain" />
            </div>
          ) : (
            <Img name="Winners cup" src={trophy} alt="" style={{ width: 753 }} />
          )}
        </Rise>
        {winner && (
          <Rise delay={0.63}>
            <div style={{ ...bold, fontSize: 82, maxWidth: 890, overflowWrap: "anywhere" }}>
              {winner.name}
            </div>
          </Rise>
        )}
      </AbsoluteFill>
      <Confetti />
    </>
  );
};

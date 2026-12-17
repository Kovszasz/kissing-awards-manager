import {
  AbsoluteFill,
  interpolate,
  Sequence,
  Track,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import "@fontsource-variable/archivo";
import "@fontsource-variable/montserrat";
import { palettes, timeline, type Media, type RecapProps } from "./model";
import { Backdrop, clamp, Rise } from "./Art";
import { Asset } from "./Media";
import { Award, Cover, Cup, Heading, Podium, Stats, Team, type SceneProps } from "./Scenes";
import { Chart } from "./Charts";

const Shot = ({
  config,
  story,
  item,
  frames,
  index,
}: SceneProps & {
  item: Media;
  frames: number;
  index: number;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const video = story.kind === "outro";
  const feature = story.kind === "feature";
  const fit = feature || story.id.startsWith("group-") ? "contain" : config.settings.fit;
  const reveal = interpolate(frame, [0, Math.round(0.23 * fps)], [0, 100], clamp);
  return (
    <AbsoluteFill
      style={{
        overflow: "hidden",
        justifyContent: "center",
        alignItems: "center",
        gap: 62,
        backgroundColor: video ? "#151320" : "transparent",
        clipPath:
          video || index === 0
            ? undefined
            : "inset(0 " +
              (index % 2 ? 0 : 100 - reveal) +
              "% 0 " +
              (index % 2 ? 100 - reveal : 0) +
              "%)",
      }}
    >
      {!video && <Backdrop variant="waves" palette={config.settings.palette} />}
      {feature && (
        <div style={{ position: "relative" }}>
          <Rise>
            <Heading title={story.title} outline />
          </Rise>
        </div>
      )}
      <div
        style={{
          display: "flex",
          position: "relative",
          width: feature ? "88%" : "100%",
          height: feature ? "70%" : "100%",
          scale:
            video || fit === "contain" ? 1 : interpolate(frame, [0, frames], [1, 1.055], clamp),
        }}
      >
        <Asset src={item.src} video={video} fit={fit} />
      </div>
    </AbsoluteFill>
  );
};

const Montage = (props: SceneProps) => {
  const { fps } = useVideoConfig();
  const { story, config } = props;
  const start =
    story.kind === "award" && story.entries?.length
      ? Math.round((5 * fps) / config.settings.pace)
      : 0;
  let elapsed = 0;
  return (
    <>
      {start > 0 && (
        <Sequence name="Placement" durationInFrames={start}>
          <Award {...props} />
        </Sequence>
      )}
      <Sequence name="Montage" from={start} durationInFrames={story.frames - start}>
        {story.media!.map((item, index) => {
          const from = Math.round(elapsed);
          elapsed += (item.seconds * fps) / (story.kind === "outro" ? 1 : config.settings.pace);
          const frames =
            index === story.media!.length - 1
              ? story.frames - start - from
              : Math.round(elapsed) - from;
          // Keep the previous image behind the incoming wipe, without lengthening the story.
          const overlap =
            story.kind !== "outro" && index + 1 < story.media!.length ? Math.round(0.23 * fps) : 0;
          return (
            <Sequence
              key={index + ":" + item.src}
              name={"Shot " + (index + 1)}
              from={from}
              durationInFrames={frames + overlap}
              premountFor={fps}
            >
              <Shot {...props} item={item} frames={frames} index={index} />
            </Sequence>
          );
        })}
      </Sequence>
    </>
  );
};

const Scene = (props: SceneProps) => {
  switch (props.story.kind) {
    case "cover":
    case "main":
    case "wish":
      return <Cover {...props} />;
    case "welcome":
    case "roster":
      return <Team {...props} />;
    case "stats":
      return <Stats {...props} />;
    case "podium":
      return <Podium {...props} />;
    case "cup":
      return <Cup {...props} />;
    case "totals":
    case "rates":
      return <Chart {...props} />;
    case "last":
      return <Award {...props} />;
    case "award":
      return props.story.media?.length ? <Montage {...props} /> : <Award {...props} />;
    case "outro":
    case "feature":
      return <Montage {...props} />;
  }
};

export const RecapVideo = ({ config }: RecapProps) => {
  const { fps } = useVideoConfig();
  const { stories } = timeline(config, fps);
  return (
    <AbsoluteFill
      style={{
        fontFamily: '"Montserrat Variable", sans-serif',
        lineHeight: 1.15,
        backgroundColor: palettes[config.settings.palette].paper,
        color: palettes[config.settings.palette].ink,
        fontSynthesis: "none",
        overflow: "hidden",
        textAlign: "center",
      }}
    >
      <Track name="Stories">
        {stories.map((story) => (
          <Sequence
            key={story.id}
            name={story.title + " · " + story.id}
            from={story.from}
            durationInFrames={story.frames}
            premountFor={fps}
          >
            <Scene story={story} config={config} />
          </Sequence>
        ))}
      </Track>
    </AbsoluteFill>
  );
};

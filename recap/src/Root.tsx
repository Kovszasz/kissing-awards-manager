import { Composition, type CalculateMetadataFunction } from "remotion";
import { RecapVideo } from "./Composition";
import { timeline, type RecapProps } from "./model";

const calculateMetadata: CalculateMetadataFunction<RecapProps> = ({ props }) => {
  const { config } = props;
  if (
    config.members.some((person) => person.avatar?.startsWith("gs://")) ||
    config.stories.some((story) => story.media?.some((media) => media.src.startsWith("gs://")))
  ) {
    throw new Error(
      "Run npm run studio:recap -- path/to/recap.json to sign in and prepare private media.",
    );
  }
  return {
    durationInFrames: timeline(config).duration,
    defaultOutName: "Kissing-Awards-" + config.year,
  };
};

export const RemotionRoot = () => (
  <Composition
    id="KissingAwards"
    component={RecapVideo}
    fps={30}
    width={1080}
    height={1920}
    calculateMetadata={calculateMetadata}
    defaultProps={{
      config: {
        year: "2024",
        version: 1,
        settings: { title: "Puszilós", palette: "classic", credits: "", pace: 1, fit: "contain" },
        members: [],
        stories: [
          { id: "cover", kind: "cover", title: "Puszilós Awards", seconds: 5 },
          { id: "cup", kind: "cup", title: "Gratulálunk!", seconds: 5 },
          { id: "wish", kind: "wish", title: "Puszikban gazdag évet kívánunk!", seconds: 5 },
        ],
      },
    }}
  />
);

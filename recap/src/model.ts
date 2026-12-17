// The same snapshot drives the editor, the hosted Player and Remotion Studio.
// Keep this module independent of Firebase and the browser.
export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;
export const palettes = {
  classic: {
    name: "Original",
    paper: "#fff8ef",
    ink: "#1d1828",
    red: "#cf473f",
    orange: "#ff9457",
    teal: "#168878",
    pink: "#ff94b1",
    pop: "#4364ec",
  },
  citrus: {
    name: "Citrus",
    paper: "#fffedc",
    ink: "#122f29",
    red: "#006451",
    orange: "#9bc43e",
    teal: "#003e37",
    pink: "#ffd331",
    pop: "#ed603b",
  },
  dusk: {
    name: "After hours",
    paper: "#f6f1ff",
    ink: "#1b1447",
    red: "#5436ae",
    orange: "#ab68f1",
    teal: "#201653",
    pink: "#fc91be",
    pop: "#38cecb",
  },
};
export type Settings = {
  palette: keyof typeof palettes;
  title: string;
  credits: string;
  pace: number;
  fit: "contain" | "cover";
};
export const defaults: Settings = {
  palette: "classic",
  title: "Puszilós",
  credits: "",
  pace: 1,
  fit: "contain",
};

export type Member = {
  id: string;
  name: string;
  color: string;
  avatar: string | null;
  images: number;
  rate: number;
};
export type Entry = { place: number; members: string[]; value: string };
export type Media = { src: string; seconds: number };
export type Story = {
  id: string;
  kind:
    | "cover"
    | "welcome"
    | "roster"
    | "stats"
    | "award"
    | "podium"
    | "feature"
    | "main"
    | "cup"
    | "totals"
    | "rates"
    | "last"
    | "wish"
    | "outro";
  title: string;
  seconds: number;
  facts?: { label: string; value: string }[];
  entries?: Entry[];
  media?: Media[];
};
export type Recap = {
  version: 1;
  year: string;
  settings: Settings;
  members: Member[];
  stories: Story[];
};
export type RecapProps = { config: Recap };
export type TimedStory = Story & { from: number; frames: number };

export function timeline(config: Recap, fps = FPS) {
  let duration = 0;
  const stories = config.stories.map((story) => {
    const from = duration;
    const pace = story.kind === "outro" ? 1 : config.settings.pace;
    const frames = Math.max(1, Math.round((story.seconds * fps) / pace));
    duration += frames;
    return { ...story, from, frames };
  });
  return { stories, duration };
}

export function storyAt(stories: TimedStory[], frame: number) {
  const index = stories.findIndex((story) => frame < story.from + story.frames);
  return index < 0 ? stories.length - 1 : index;
}

export function storagePath(src: string, bucket: string, year: string) {
  const prefix = "gs://" + bucket + "/";
  const path = src.slice(prefix.length);
  if (
    !src.startsWith(prefix) ||
    path.split("/").some((part) => !part || part === "." || part === "..") ||
    !(
      path.startsWith("awards/" + year + "/images/") ||
      path.startsWith("awards/" + year + "/recap/") ||
      /^members\/[^/]+\/avatars\//.test(path)
    )
  ) {
    throw new Error("Media must belong to this award or a member profile.");
  }
  return path;
}

// Check snapshots and local exports before loading media or constructing Sequences.
export function readConfig(value: unknown, year: string, bucket: string): Recap {
  const config = value as Recap;
  const fail = (): never => {
    throw new Error("Invalid recap. Export this year's recap again in the manager.");
  };
  const string = (v: unknown) => typeof v === "string";
  if (
    config?.version !== 1 ||
    config.year !== year ||
    !string(year) ||
    !/^\d{4}$/.test(year) ||
    !Array.isArray(config.members) ||
    !Array.isArray(config.stories) ||
    !config.stories.length ||
    !config.settings ||
    !string(config.settings.palette) ||
    !Object.hasOwn(palettes, config.settings.palette) ||
    ![0.8, 1, 1.25].includes(config.settings.pace) ||
    !["contain", "cover"].includes(config.settings.fit) ||
    !string(config.settings.title) ||
    !string(config.settings.credits)
  )
    fail();
  const members = new Set<string>();
  for (const member of config.members) {
    if (
      !member ||
      !string(member.id) ||
      !member.id ||
      members.has(member.id) ||
      !string(member.name) ||
      !string(member.color) ||
      !/^#[0-9a-f]{6}$/i.test(member.color) ||
      !Number.isFinite(member.images) ||
      !Number.isFinite(member.rate)
    )
      fail();
    if (
      member.avatar !== null &&
      (!string(member.avatar) || !storagePath(member.avatar, bucket, year).startsWith("members/"))
    )
      fail();
    members.add(member.id);
  }
  const ids = new Set<string>();
  for (const story of config.stories) {
    if (
      !story ||
      !string(story.id) ||
      !story.id ||
      ids.has(story.id) ||
      !string(story.title) ||
      ![
        "cover",
        "welcome",
        "roster",
        "stats",
        "award",
        "podium",
        "feature",
        "main",
        "cup",
        "totals",
        "rates",
        "last",
        "wish",
        "outro",
      ].includes(story.kind) ||
      !Number.isFinite(story.seconds) ||
      story.seconds < 1 / FPS ||
      (story.entries !== undefined && !Array.isArray(story.entries)) ||
      (story.facts !== undefined && !Array.isArray(story.facts)) ||
      (story.media !== undefined && !Array.isArray(story.media))
    )
      fail();
    ids.add(story.id);
    const entries = story.entries ?? [];
    const media = story.media ?? [];
    if (
      entries.some(
        (e) =>
          !e ||
          !Number.isInteger(e.place) ||
          !string(e.value) ||
          !Array.isArray(e.members) ||
          !e.members.every((id) => string(id)) ||
          (["totals", "rates"].includes(story.kind) && !members.has(e.members[0])),
      ) ||
      story.facts?.some((f) => !f || !string(f.value) || !string(f.label))
    )
      fail();
    if (
      ["welcome", "roster", "podium", "totals", "rates", "last"].includes(story.kind) &&
      !entries.length
    )
      fail();
    if (story.kind === "stats" && !story.facts?.length) fail();
    if (["outro", "feature"].includes(story.kind) && !media.length) fail();
    if (story.kind === "award" && !media.length && !entries.length) fail();
    for (const item of media) {
      if (
        !item ||
        !string(item.src) ||
        !storagePath(item.src, bucket, year).startsWith("awards/") ||
        !Number.isFinite(item.seconds) ||
        item.seconds < 1 / FPS
      )
        fail();
    }
    // The montage starts after a five-second title if a placement is available.
    if (media.length && ["award", "feature", "outro"].includes(story.kind)) {
      const intro = story.kind === "award" && entries.length ? 5 : 0;
      const seconds = media.reduce((total, item) => total + item.seconds, intro);
      if (Math.abs(story.seconds - seconds) > 1e-6) fail();
    }
  }
  if (!Number.isSafeInteger(timeline(config).duration)) fail();
  return config;
}

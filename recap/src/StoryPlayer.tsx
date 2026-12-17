import { Player, type PlayerRef, type CallbackListener } from "@remotion/player";
import { ChevronLeft, ChevronRight, List, Pause, Play, RotateCcw, X } from "lucide-react";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { RecapVideo } from "./Composition";
import { AssetLoader, type LoadAsset } from "./Media";
import { FPS, HEIGHT, WIDTH, storyAt, timeline, type Recap, type TimedStory } from "./model";
import "./player.css";

export type Controls = { show: (id: string) => void };
type PlayerProps = { config: Recap; loadAsset: LoadAsset; embedded?: boolean };

function label(story: TimedStory) {
  const place = story.kind === "award" ? story.entries?.[0]?.place : null;
  return story.title + (place ? " · " + place + ". hely" : "");
}

// When paused, land on a legible frame instead of the start of an entrance.
function poster(story: TimedStory) {
  if (story.kind === "outro") return 0;
  if (story.kind === "podium" || story.kind === "stats") return Math.floor(story.frames * 0.76);
  return Math.min(FPS * 2, Math.floor(story.frames * 0.65));
}

export const StoryPlayer = forwardRef<Controls, PlayerProps>(function StoryPlayer(
  { config, loadAsset, embedded },
  ref,
) {
  const player = useRef<PlayerRef>(null);
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDialogElement>(null);
  const resume = useRef(false);
  const inputProps = useMemo(() => ({ config }), [config]);
  const { stories, duration } = useMemo(() => timeline(config), [config]);
  const [frame, setFrame] = useState(() => poster(stories[0]));
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [ended, setEnded] = useState(false);
  const [error, setError] = useState(false);
  const untouched = useRef(true);
  const startX = useRef(0);
  const swiped = useRef(false);
  const current = storyAt(stories, frame);
  const active = stories[current];
  const fraction = Math.min(1, (frame - active.from) / active.frames);
  const seek = useCallback(
    (target: number) => {
      untouched.current = false;
      setEnded(false);
      player.current?.seekTo(Math.min(duration - 1, Math.max(0, target)));
    },
    [duration],
  );
  const jump = useCallback(
    (index: number) => {
      const target = stories[index];
      if (!target) return;
      seek(target.from + (player.current?.isPlaying() || resume.current ? 0 : poster(target)));
    },
    [stories, seek],
  );
  const toggle = useCallback(() => {
    if (untouched.current || ended) seek(0);
    player.current?.toggle();
  }, [ended, seek]);
  useImperativeHandle(
    ref,
    () => ({
      show(id) {
        jump(stories.findIndex((story) => story.id === id));
      },
    }),
    [jump, stories],
  );

  useEffect(() => {
    const api = player.current;
    if (!api) return;
    const update: CallbackListener<"frameupdate"> = (e) => setFrame(e.detail.frame);
    const play = () => {
      setPlaying(true);
      setEnded(false);
    };
    const pause = () => setPlaying(false);
    const end = () => {
      setEnded(true);
      pause();
    };
    const wait = () => setBuffering(true);
    const ready = () => setBuffering(false);
    const fail = () => setError(true);
    api.addEventListener("frameupdate", update);
    api.addEventListener("play", play);
    api.addEventListener("pause", pause);
    api.addEventListener("ended", end);
    api.addEventListener("waiting", wait);
    api.addEventListener("resume", ready);
    api.addEventListener("error", fail);
    return () => {
      api.removeEventListener("frameupdate", update);
      api.removeEventListener("play", play);
      api.removeEventListener("pause", pause);
      api.removeEventListener("ended", end);
      api.removeEventListener("waiting", wait);
      api.removeEventListener("resume", ready);
      api.removeEventListener("error", fail);
    };
  }, []);
  useEffect(() => {
    if (frame >= duration) seek(duration - 1);
  }, [duration, frame, seek]);
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (event.altKey || event.metaKey || event.ctrlKey || menu.current?.open) return;
      if (embedded && !root.current?.contains(event.target as Node)) return;
      if ((event.target as Element)?.matches?.("input,textarea,select,[contenteditable]")) return;
      if (event.key === "ArrowRight") jump(current + 1);
      else if (event.key === "ArrowLeft") jump(current - 1);
      else if (event.key === "Home") jump(0);
      else if (event.key === "End") jump(stories.length - 1);
      else if (event.code === "Space" && !(event.target as Element)?.closest?.("button,a"))
        toggle();
      else return;
      event.preventDefault();
    }
    const hide = () => {
      if (document.hidden) player.current?.pause();
    };
    window.addEventListener("keydown", keydown);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("keydown", keydown);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [jump, current, stories, embedded, toggle]);

  function openMenu() {
    resume.current = Boolean(player.current?.isPlaying());
    player.current?.pause();
    menu.current?.showModal();
    menu.current?.querySelector<HTMLButtonElement>("[aria-current=true]")?.focus();
  }

  return (
    <div ref={root} className="story-player" role="region" aria-label="Recap player" tabIndex={0}>
      <AssetLoader.Provider value={loadAsset}>
        <Player
          ref={player}
          component={RecapVideo}
          inputProps={inputProps}
          compositionWidth={WIDTH}
          compositionHeight={HEIGHT}
          fps={FPS}
          durationInFrames={duration}
          style={{ width: "100%", height: "100%" }}
          controls={false}
          clickToPlay={false}
          doubleClickToFullscreen={false}
          spaceKeyToPlayOrPause={false}
          initialFrame={poster(stories[0])}
          moveToBeginningWhenEnded={false}
          errorFallback={() => (
            <div className="story-message">Playback failed. Reload the recap to try again.</div>
          )}
        />
      </AssetLoader.Provider>
      <div
        className="story-touch"
        aria-hidden="true"
        onPointerDown={(event) => {
          startX.current = event.clientX;
          swiped.current = false;
        }}
        onPointerUp={(event) => {
          const shift = event.clientX - startX.current;
          if (Math.abs(shift) > 40) {
            jump(current + (shift < 0 ? 1 : -1));
            swiped.current = true;
          }
        }}
        onClick={(event) => {
          if (swiped.current) return;
          const x = event.nativeEvent.offsetX / event.currentTarget.clientWidth;
          if (x < 0.29) jump(current - 1);
          else if (x > 0.71) jump(current + 1);
          else toggle();
        }}
      />
      <div className="story-progress">
        {stories.map((item, index) => (
          <span key={item.id}>
            <i
              style={{
                width: (index === current ? fraction * 100 : index < current ? 100 : 0) + "%",
              }}
            />
          </span>
        ))}
        <input
          type="range"
          min={0}
          step={0.01}
          max={stories.length}
          value={current + fraction}
          aria-label="Story progress"
          aria-valuetext={label(active)}
          onChange={(event) => {
            const value = Number(event.target.value);
            const story = stories[Math.min(stories.length - 1, Math.floor(value))];
            seek(
              value === stories.length
                ? duration - 1
                : story.from + Math.round((value % 1) * story.frames),
            );
          }}
        />
      </div>
      {!error && buffering && (
        <div role="status" className="story-message">
          Loading media…
        </div>
      )}
      <div className="story-controls">
        <button aria-label="Previous story" disabled={!current} onClick={() => jump(current - 1)}>
          <ChevronLeft />
        </button>
        <button aria-label={ended ? "Replay" : playing ? "Pause" : "Play"} onClick={toggle}>
          {ended ? (
            <RotateCcw />
          ) : playing ? (
            <Pause fill="currentColor" />
          ) : (
            <Play fill="currentColor" />
          )}
        </button>
        <button
          aria-label="Next story"
          disabled={current === stories.length - 1}
          onClick={() => jump(current + 1)}
        >
          <ChevronRight />
        </button>
        <button aria-label="All stories" onClick={openMenu}>
          <List />
          {current + 1}/{stories.length}
        </button>
      </div>
      <dialog
        ref={menu}
        className="story-menu"
        aria-label="All stories"
        onClose={() => {
          if (resume.current) player.current?.play();
          resume.current = false;
        }}
      >
        <div>
          <strong>{config.year} · Stories</strong>
          <button aria-label="Close stories" onClick={() => menu.current?.close()}>
            <X />
          </button>
        </div>
        {stories.map((story, index) => (
          <button
            key={story.id}
            aria-current={current === index}
            onClick={() => {
              jump(index);
              menu.current?.close();
            }}
          >
            <span>{String(index + 1).padStart(2, "0")}</span>
            {label(story)}
          </button>
        ))}
      </dialog>
    </div>
  );
});

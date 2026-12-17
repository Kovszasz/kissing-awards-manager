import { createRoot } from "react-dom/client";
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from "firebase/auth";
import { loadYear, withAvatars } from "./load";
import { getBlob, ref } from "firebase/storage";
import { auth, storage } from "../../src/firebaseClient";
import { createImageCache } from "../../src/imageCache";
import { storagePath, type Recap } from "./model";
import kiss from "./art/kiss.svg?no-inline";
import "@fontsource-variable/montserrat";
import "./web.css";

const Player = lazy(() =>
  import("./StoryPlayer").then((module) => ({ default: module.StoryPlayer })),
);
const year = location.pathname.match(/^\/recap\/(\d{4})\/?$/)?.[1] ?? "";
const bucket = storage.app.options.storageBucket!;

function Brand() {
  return (
    <div className="brand-lockup">
      <span style={{ backgroundImage: "url(" + kiss + ")" }} /> Kissing Awards {year}
    </div>
  );
}

function SignIn() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    try {
      await signInWithEmailAndPassword(
        auth,
        String(data.get("email")),
        String(data.get("password")),
      );
    } catch {
      setError("Sign-in failed. Check your email and password and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="login-card" onSubmit={submit}>
      <Brand />
      <h1>Your year in kisses</h1>
      <p>Sign in with your dashboard account to watch the recap.</p>
      <label>
        Email
        <input name="email" type="email" required autoComplete="username" />
      </label>
      <label>
        Password
        <input name="password" type="password" required autoComplete="current-password" />
      </label>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}

function YearPicker() {
  return (
    <form
      className="login-card"
      onSubmit={(event) => {
        event.preventDefault();
        location.assign("/recap/" + new FormData(event.currentTarget).get("year"));
      }}
    >
      <Brand />
      <h1>Watch a recap</h1>
      <label>
        Award year
        <input name="year" required pattern="[0-9]{4}" inputMode="numeric" placeholder="2024" />
      </label>
      <button>Continue</button>
    </form>
  );
}

function Viewer() {
  const [config, setConfig] = useState<Recap>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [local, setLocal] = useState(false);
  const [generated, setGenerated] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const cache = useMemo(
    () => createImageCache((uri: string) => getBlob(ref(storage, storagePath(uri, bucket, year)))),
    [],
  );
  async function load(exported?: File) {
    setLoading(true);
    setError("");
    try {
      setLocal(false);
      setGenerated(false);
      if (exported) {
        if (exported.size > 2000000) throw new Error("Choose a recap JSON export under 2 MB.");
        setConfig(await withAvatars(JSON.parse(await exported.text()).config, year));
      } else {
        const result = await loadYear(year);
        if (!result) {
          setError(
            "No saved recap or rankings for " +
              year +
              ". Save one in the manager or open an export.",
          );
          return;
        }
        setConfig(result.config);
        setGenerated(result.generated);
      }
      setLocal(Boolean(exported));
    } catch {
      setError(
        exported
          ? "Could not read the file. Choose a valid " + year + " recap JSON export."
          : "Could not load this recap. Check your connection and try again.",
      );
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
    return () => cache.clear();
  }, [cache]);
  return (
    <div className="viewer">
      <div className="viewer-bar">
        <Brand />
        <div>
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(event) => {
              const selected = event.currentTarget.files?.[0];
              if (selected) void load(selected);
              event.currentTarget.value = "";
            }}
          />
          <button disabled={loading} onClick={() => (local ? load() : file.current?.click())}>
            {local ? "Open saved" : "Open JSON"}
          </button>
          <button onClick={() => signOut(auth)}>Sign out</button>
        </div>
      </div>
      {loading ? (
        <p role="status">Loading {year}…</p>
      ) : error ? (
        <div className="login-card">
          <p role="alert">{error}</p>
          <button onClick={() => load()}>Reload saved recap</button>
        </div>
      ) : (
        config && (
          <div className="stage" lang="hu">
            {generated && <div className="generated-badge">Auto preview</div>}
            <Suspense fallback={<p role="status">Loading player…</p>}>
              <Player config={config} loadAsset={cache.get} />
            </Suspense>
          </div>
        )
      )}
    </div>
  );
}

function App() {
  const [user, setUser] = useState<User | null>();
  const [allowed, setAllowed] = useState(false);
  useEffect(
    () =>
      onAuthStateChanged(auth, async (current) => {
        setAllowed(false);
        if (current) {
          const token = await current.getIdTokenResult().catch(() => null);
          if (current !== auth.currentUser) return;
          setAllowed(token?.claims.dashboard === true);
        }
        setUser(current);
      }),
    [],
  );
  if (!year) return <YearPicker />;
  if (user === undefined) return <p role="status">Checking access…</p>;
  if (!user) return <SignIn />;
  if (!allowed)
    return (
      <div className="login-card">
        <p role="alert">Dashboard access is required. Sign out to use another account.</p>
        <button onClick={() => signOut(auth)}>Sign out</button>
      </div>
    );
  return <Viewer key={user.uid} />;
}

createRoot(document.getElementById("root")!).render(<App />);

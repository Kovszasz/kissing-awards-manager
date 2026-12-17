import { collection, doc, getDoc, getDocs, orderBy, query, where } from "firebase/firestore";
import { db, storage } from "../../src/firebaseClient";
import { arrangeMedia } from "../../src/recapTags";
import { buildRecap } from "../../src/recap";
import { readConfig } from "./model";

const bucket = storage.app.options.storageBucket!;

async function profiles() {
  const snapshot = await getDocs(collection(db, "members"));
  return new Map(snapshot.docs.map((member) => [member.id, member.data()]));
}

export async function withAvatars(data: unknown, year: string) {
  const config = readConfig(data, year, bucket);
  const members = await profiles();
  // Refresh only portraits. Everything else stays as it was when saved.
  return readConfig(
    {
      ...config,
      members: config.members.map((member) => {
        const profile = members.get(member.id);
        if (!profile || !Object.hasOwn(profile, "avatarPath")) return member;
        return {
          ...member,
          avatar: profile.avatarPath ? "gs://" + bucket + "/" + profile.avatarPath : null,
        };
      }),
    },
    year,
    bucket,
  );
}

export async function loadYear(year: string) {
  const project = doc(db, "awards", year);
  const saved = await getDoc(doc(project, "recaps", "current"));
  if (saved.exists())
    return { config: await withAvatars(saved.data().config, year), generated: false };

  // Before the first save, preview only starred photos and explicitly tagged
  // uploads. Fetch reaction counts just for the selected reaction posts.
  const results = (await getDoc(doc(project, "results", "current"))).data();
  if (!results?.personal) return null;
  const [members, gallery, extra, prior] = await Promise.all([
    profiles(),
    getDocs(query(collection(project, "images"), where("wrapUp", "==", true))),
    getDocs(query(collection(project, "recapMedia"), orderBy("createdAt"))),
    getDoc(doc(db, "awards", String(Number(year) - 1), "results", "current")),
  ]);
  const images = gallery.docs.map((row) => ({ ...row.data(), id: row.id }));
  const uploads = extra.docs.map((row) => ({
    ...row.data(),
    id: row.id,
    timestamp: row.data().createdAt.toMillis(),
  }));
  const { slots } = arrangeMedia(images, uploads);
  const ids = new Set<string>();
  for (const tag of ["reaction-3", "reaction-2", "reaction-1"]) {
    const rows: { messageId?: string }[] = slots[tag];
    const id = rows.find((item) => item.messageId)?.messageId;
    if (id) ids.add(id);
  }
  const posts = await Promise.all([...ids].map((id) => getDoc(doc(project, "messages", id))));
  const messages = Object.fromEntries(
    posts.map((row) => [row.id, { reactions: row.data()?.reactions || [] }]),
  );
  const config = buildRecap({
    year,
    bucket,
    profiles: members,
    results,
    slots,
    previous: prior.data(),
    messages,
    // Partial albums cannot establish an overall most-reacted ranking.
    images: [],
    newcomers: null,
    previousTotal: null,
  });
  return { config: readConfig(config, year, bucket), generated: true };
}

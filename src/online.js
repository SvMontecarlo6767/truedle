// The only file that talks to Firebase. The SDK is loaded on first use, so the game starts without it.
import { FIREBASE } from '../config.js';

const TOP = 100;
let loading;

function connect() {
  loading ??= load().catch((error) => {
    loading = undefined; // offline now, so try again next time
    throw error;
  });
  return loading;
}

async function load() {
  const [app, auth, store] = await Promise.all([
    import('../vendor/firebase/firebase-app.js'),
    import('../vendor/firebase/firebase-auth.js'),
    import('../vendor/firebase/firebase-firestore-lite.js'),
  ]);
  const firebase = app.initializeApp(FIREBASE);
  const session = auth.initializeAuth(firebase, {
    persistence: [auth.indexedDBLocalPersistence, auth.browserLocalPersistence, auth.inMemoryPersistence],
  });
  await session.authStateReady();
  return { auth, store, session, db: store.getFirestore(firebase) };
}

const scoreRef = ({ store, db }, day, uid) => store.doc(db, 'days', day, 'scores', uid);

/** Hands in the player's results of one day. The first call creates the anonymous player. */
export async function postScore(day, row) {
  const link = await connect();
  if (!link.session.currentUser) await link.auth.signInAnonymously(link.session);
  await link.store.setDoc(scoreRef(link, day, link.session.currentUser.uid), row);
}

/**
 * The best rows of a day by `field`: 'atlas', 'archive' or 'total'.
 * `me` is the player's own row with its rank if it did not make the list.
 */
export async function loadRanking(day, field) {
  const link = await connect();
  const { store, session } = link;
  const uid = session.currentUser?.uid;
  const scores = store.collection(link.db, 'days', day, 'scores');
  const found = await store.getDocs(store.query(scores, store.orderBy(field, 'desc'), store.limit(TOP)));
  const toRow = (doc) => ({ name: doc.get('name'), points: doc.get(field), mine: doc.id === uid });
  const rows = found.docs.map(toRow);
  if (!uid || rows.length < TOP || rows.some((row) => row.mine)) return { rows };
  const own = await store.getDoc(scoreRef(link, day, uid));
  if (own.get(field) === undefined) return { rows };
  const better = await store.getCount(store.query(scores, store.where(field, '>', own.get(field))));
  return { rows, me: { ...toRow(own), rank: better.data().count + 1 } };
}

/** Deletes the anonymous player and their results of the given days. */
export async function forgetPlayer(days) {
  const link = await connect();
  const user = link.session.currentUser;
  if (!user) return;
  await Promise.all(days.map((day) => link.store.deleteDoc(scoreRef(link, day, user.uid))));
  await link.auth.deleteUser(user);
}

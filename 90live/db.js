// 90Live database layer (MongoDB).
// MongoDB stores data as "documents" inside "collections".
// We use three collections:
//   users     - one document per account (email + scrambled password)
//   sessions  - one document per logged-in browser
//   favorites - one document per (user, followed team)

const { MongoClient, ObjectId, Binary } = require("mongodb");
const crypto = require("crypto");

let users;
let sessions;
let favorites;
let news;
let images;

// Called once when the server starts
async function connect(uri) {
  const client = new MongoClient(uri);
  await client.connect();
  const database = client.db("90live");

  users = database.collection("users");
  sessions = database.collection("sessions");
  favorites = database.collection("favorites");
  news = database.collection("news");
  images = database.collection("images");

  // Indexes: they make searches fast and stop duplicates
  await users.createIndex({ email: 1 }, { unique: true });
  await sessions.createIndex({ tokenHash: 1 }, { unique: true });
  // MongoDB deletes expired sessions by itself
  await sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await favorites.createIndex({ userId: 1, team: 1 }, { unique: true });
  await news.createIndex({ createdAt: -1 });
}

// Turns text into a MongoDB id, or null if the text is not a valid id
function toId(text) {
  const value = String(text || "");
  return /^[a-f0-9]{24}$/i.test(value) ? new ObjectId(value) : null;
}

// ---------- Passwords ----------
// We never store the real password. We store a scrambled version (a "hash").
// scrypt is a slow, safe scrambler that is built into Node.
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return salt + ":" + hash;
}

function checkPassword(password, stored) {
  const parts = stored.split(":");
  const salt = parts[0];
  const real = Buffer.from(parts[1], "hex");
  const test = crypto.scryptSync(password, salt, 64);
  return real.length === test.length && crypto.timingSafeEqual(real, test);
}

function sha256(text) {
  return crypto.createHash("sha256").update(text).digest("hex");
}

// Used so a wrong email takes the same time as a wrong password
const DUMMY_HASH = hashPassword("not-a-real-password");

// ---------- Users ----------
async function createUser(email, password) {
  try {
    const result = await users.insertOne({
      email,
      passwordHash: hashPassword(password),
      createdAt: new Date()
    });
    return { id: result.insertedId, email };
  } catch (error) {
    if (error && error.code === 11000) return null; // email already used
    throw error;
  }
}

async function verifyUser(email, password) {
  const user = await users.findOne({ email });
  if (!user) {
    checkPassword(password, DUMMY_HASH);
    return null;
  }
  if (!checkPassword(password, user.passwordHash)) return null;
  return { id: user._id, email: user.email };
}

// ---------- Sessions (this is what keeps you logged in) ----------
const SESSION_SECONDS = 30 * 24 * 60 * 60; // 30 days

async function createSession(userId) {
  const token = crypto.randomBytes(32).toString("hex");
  await sessions.insertOne({
    tokenHash: sha256(token),
    userId,
    expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000)
  });
  return { token, maxAgeSeconds: SESSION_SECONDS };
}

async function getUserBySession(token) {
  const session = await sessions.findOne({
    tokenHash: sha256(token),
    expiresAt: { $gt: new Date() }
  });
  if (!session) return null;
  const user = await users.findOne({ _id: session.userId });
  if (!user) return null;
  return { id: user._id, email: user.email };
}

async function deleteSession(token) {
  await sessions.deleteOne({ tokenHash: sha256(token) });
}

// ---------- Followed teams ----------
async function listFavorites(userId) {
  const rows = await favorites.find({ userId }).sort({ team: 1 }).toArray();
  return rows.map((row) => row.team);
}

async function addFavorite(userId, team) {
  await favorites.updateOne(
    { userId, team },
    { $setOnInsert: { createdAt: new Date() } },
    { upsert: true }
  );
}

async function removeFavorite(userId, team) {
  await favorites.deleteOne({ userId, team });
}

// ---------- News and poster images ----------
// Images are stored inside MongoDB (not on disk), so they are never lost
// when the website is moved or redeployed.
async function saveImage(buffer, contentType) {
  const result = await images.insertOne({
    contentType,
    data: new Binary(buffer),
    createdAt: new Date()
  });
  return String(result.insertedId);
}

async function getImage(id) {
  const _id = toId(id);
  if (!_id) return null;
  const doc = await images.findOne({ _id });
  if (!doc) return null;
  const raw = doc.data.buffer;
  return { contentType: doc.contentType, data: Buffer.from(raw.subarray(0, doc.data.position)) };
}

async function imageExists(id) {
  const _id = toId(id);
  if (!_id) return false;
  return (await images.countDocuments({ _id }, { limit: 1 })) === 1;
}

function newsToJson(doc) {
  return {
    id: String(doc._id),
    title: doc.title,
    body: doc.body,
    imageUrl: doc.imageId ? "/api/news/image/" + doc.imageId : null,
    createdAt: doc.createdAt.toISOString()
  };
}

async function listNews(limit) {
  const docs = await news.find({}).sort({ createdAt: -1 }).limit(limit).toArray();
  return docs.map(newsToJson);
}

async function createNews(item) {
  const doc = {
    title: item.title,
    body: item.body,
    imageId: item.imageId || null,
    author: item.author,
    createdAt: new Date()
  };
  const result = await news.insertOne(doc);
  doc._id = result.insertedId;
  return newsToJson(doc);
}

async function deleteNews(id) {
  const _id = toId(id);
  if (!_id) return false;
  const doc = await news.findOneAndDelete({ _id });
  const removed = doc && doc.value !== undefined ? doc.value : doc;
  if (!removed) return false;
  const imageId = toId(removed.imageId);
  if (imageId) await images.deleteOne({ _id: imageId });
  return true;
}

module.exports = {
  connect,
  saveImage,
  getImage,
  imageExists,
  listNews,
  createNews,
  deleteNews,
  createUser,
  verifyUser,
  createSession,
  getUserBySession,
  deleteSession,
  listFavorites,
  addFavorite,
  removeFavorite
};

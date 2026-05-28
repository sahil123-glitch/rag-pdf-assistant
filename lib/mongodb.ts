import { MongoClient, Db, MongoClientOptions } from "mongodb";

const MONGODB_URI = process.env.MONGODB_URI;
const MONGODB_DB_NAME = process.env.MONGODB_DB_NAME || "rag-book-assistant";

if (!MONGODB_URI) {
  throw new Error("MONGODB_URI environment variable is not set");
}

const mongoUri = MONGODB_URI as string;

interface CachedClient {
  client: MongoClient | null;
  db: Db | null;
  promise: Promise<{ client: MongoClient; db: Db }> | null;
}

declare global {
  // eslint-disable-next-line no-var
  var mongoCache: CachedClient;
}

let cached: CachedClient = global.mongoCache || {
  client: null,
  db: null,
  promise: null,
};

if (!global.mongoCache) {
  global.mongoCache = cached;
}

async function connectToDatabase(): Promise<{ client: MongoClient; db: Db }> {
  if (cached.client && cached.db) {
    return { client: cached.client, db: cached.db };
  }

  if (!cached.promise) {
    const options: MongoClientOptions = {
      maxPoolSize: 10,
      minPoolSize: 5,
    };

    cached.promise = MongoClient.connect(mongoUri, options).then((client) => {
      const dbName = MONGODB_DB_NAME || "rag-book-assistant";
      const db = client.db(dbName);
      cached.client = client;
      cached.db = db;
      return { client, db };
    });
  }

  return cached.promise;
}

export async function getDatabase(): Promise<Db> {
  const { db } = await connectToDatabase();
  return db;
}

export async function getMongoClient(): Promise<MongoClient> {
  const { client } = await connectToDatabase();
  return client;
}

export async function createCollectionIfNotExists(
  collectionName: string
): Promise<void> {
  const db = await getDatabase();
  const collections = await db.listCollections({ name: collectionName }).toArray();

  if (collections.length === 0) {
    await db.createCollection(collectionName);
  }
}

export async function ensureIndexes(): Promise<void> {
  const db = await getDatabase();

  // Sessions collection indexes
  await db.collection("sessions").createIndex({ sessionId: 1 }, { unique: true });

  // PDFs collection indexes
  await db.collection("pdfs").createIndex({ sessionId: 1 });

  // Chunks collection indexes - includes vector search index
  await db.collection("chunks").createIndex({ sessionId: 1 });
  await db.collection("chunks").createIndex({ pdfId: 1 });

  // Chat collection indexes
  await db.collection("chat").createIndex({ sessionId: 1 });

  await db.collection("users").createIndex({ email: 1 }, { unique: true });
  await db.collection("chatSessions").createIndex({ userId: 1, updatedAt: -1 });
  await db.collection("messages").createIndex({ chatId: 1, userId: 1, createdAt: 1 });
  await db.collection("uploadedPdfs").createIndex({ userId: 1, chatId: 1 });
  await db.collection("chunks").createIndex({ sessionId: 1, userId: 1 });
  await db.collection("pdfs").createIndex({ sessionId: 1, userId: 1 });
}

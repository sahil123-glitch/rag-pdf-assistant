import { randomUUID } from "crypto";
import { ObjectId } from "mongodb";
import { getDatabase } from "./mongodb";
import { generateChatTitle } from "./chat-utils";

export interface ChatSessionDoc {
  _id?: ObjectId;
  userId: string;
  title: string;
  ragSessionId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface MessageDoc {
  _id?: ObjectId;
  chatId: ObjectId;
  userId: string;
  role: "user" | "assistant";
  content: string;
  sources?: string[];
  createdAt: Date;
}

export async function createChatSession(userId: string): Promise<{
  chatId: string;
  ragSessionId: string;
}> {
  const db = await getDatabase();
  const ragSessionId = randomUUID();
  const now = new Date();

  const chatResult = await db.collection<ChatSessionDoc>("chatSessions").insertOne({
    userId,
    title: "New Chat",
    ragSessionId,
    createdAt: now,
    updatedAt: now,
  });

  await db.collection("sessions").updateOne(
    { sessionId: ragSessionId },
    {
      $set: {
        sessionId: ragSessionId,
        userId,
        updatedAt: now,
      },
      $setOnInsert: {
        createdAt: now,
      },
    },
    { upsert: true }
  );

  return {
    chatId: chatResult.insertedId.toString(),
    ragSessionId,
  };
}

export async function getUserChatSessions(userId: string): Promise<ChatSessionDoc[]> {
  const db = await getDatabase();
  return db
    .collection<ChatSessionDoc>("chatSessions")
    .find({ userId })
    .sort({ updatedAt: -1 })
    .toArray();
}

export async function getChatSessionForUser(
  chatId: string,
  userId: string
): Promise<ChatSessionDoc | null> {
  if (!ObjectId.isValid(chatId)) {
    return null;
  }

  const db = await getDatabase();
  return db.collection<ChatSessionDoc>("chatSessions").findOne({
    _id: new ObjectId(chatId),
    userId,
  });
}

export async function getChatMessages(
  chatId: string,
  userId: string
): Promise<MessageDoc[]> {
  if (!ObjectId.isValid(chatId)) {
    return [];
  }

  const db = await getDatabase();
  return db
    .collection<MessageDoc>("messages")
    .find({
      chatId: new ObjectId(chatId),
      userId,
    })
    .sort({ createdAt: 1 })
    .toArray();
}

export async function saveChatMessages(
  chatId: string,
  userId: string,
  userQuery: string,
  assistantResponse: string,
  sources: string[]
): Promise<void> {
  if (!ObjectId.isValid(chatId)) {
    throw new Error("Invalid chat ID");
  }

  const db = await getDatabase();
  const chatObjectId = new ObjectId(chatId);
  const now = new Date();

  await db.collection<MessageDoc>("messages").insertMany([
    {
      chatId: chatObjectId,
      userId,
      role: "user",
      content: userQuery,
      createdAt: now,
    },
    {
      chatId: chatObjectId,
      userId,
      role: "assistant",
      content: assistantResponse,
      sources,
      createdAt: new Date(now.getTime() + 1),
    },
  ]);

  const chat = await db.collection<ChatSessionDoc>("chatSessions").findOne({
    _id: chatObjectId,
    userId,
  });

  const titleUpdate =
    chat?.title === "New Chat"
      ? { title: generateChatTitle(userQuery) }
      : {};

  await db.collection("chatSessions").updateOne(
    { _id: chatObjectId, userId },
    {
      $set: {
        ...titleUpdate,
        updatedAt: new Date(),
      },
    }
  );
}

export async function chatHasUploads(
  ragSessionId: string,
  userId: string
): Promise<boolean> {
  const db = await getDatabase();
  const count = await db.collection("pdfs").countDocuments({
    sessionId: ragSessionId,
    userId,
  });
  return count > 0;
}

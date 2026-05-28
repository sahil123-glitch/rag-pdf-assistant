import { ObjectId } from "mongodb";

export interface Session {
  _id?: ObjectId;
  sessionId: string;
  userId?: string;
  createdAt: Date;
  updatedAt: Date;
  userAgent?: string;
}

export interface PDFMetadata {
  _id?: ObjectId;
  sessionId: string;
  userId?: string;
  chatId?: string;
  filename: string;
  pageCount?: number;
  uploadedAt: Date;
}

export interface Chunk {
  _id?: ObjectId;
  sessionId: string;
  userId?: string;
  chatId?: string;
  pdfId: ObjectId;
  pdfFilename: string;
  text: string;
  embedding: number[];
  chunkIndex: number;
  metadata: {
    uploadedAt: Date;
  };
}

export interface AppUser {
  _id?: ObjectId;
  name: string;
  email: string;
  password: string;
  createdAt: Date;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
  retrievedChunks?: string[];
}

export interface Chat {
  _id?: ObjectId;
  sessionId: string;
  messages: ChatMessage[];
  createdAt: Date;
  updatedAt: Date;
}

export interface APIResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  sessionId?: string;
}

export interface ChatResponse {
  text: string;
  sources: string[];
  retrievedChunks?: string[];
}

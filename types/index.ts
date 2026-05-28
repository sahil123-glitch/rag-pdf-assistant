export interface UploadResponse {
  pdfId: string;
  filename: string;
  pageCount?: number;
  uploadedAt: string;
}

export interface ProcessResponse {
  sessionId: string;
  chatId?: string;
  status: "processing" | "completed" | "failed";
  totalChunks: number;
  totalEmbeddings: number;
  error?: string;
}

export interface RetrievedChunk {
  text: string;
  pdfFilename: string;
  score: number;
  chunkIndex?: number;
}

export interface ChatRequestPayload {
  query: string;
  chatId: string;
}

export interface ChatListItem {
  id: string;
  title: string;
  ragSessionId: string;
  createdAt: string;
  updatedAt: string;
  hasUploads: boolean;
}

export interface ChatResponsePayload {
  text: string;
  sources: string[];
  retrievedChunks: RetrievedChunk[];
}

export interface PDFFile {
  name: string;
  size: number;
  type: string;
}

export interface UploadError {
  file: string;
  error: string;
}

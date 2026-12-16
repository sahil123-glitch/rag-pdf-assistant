export interface Doc {
  id: string;
  filename: string;
  size_bytes: number;
  page_count: number;
  chunk_count: number;
  created_at: string;
  /** Starter questions generated from this PDF at upload time. */
  suggestions?: string[];
}

export interface ChatSummary {
  id: string;
  title: string;
  updated_at: string;
}

export interface Source {
  n: number;
  chunkId: number;
  documentId: string;
  filename: string;
  page: number;
  text: string;
}

export interface Message {
  id: string | number;
  role: 'user' | 'assistant';
  content: string;
  sources: Source[];
  pending?: boolean;
  error?: boolean;
}

export interface Me {
  id: string;
  email: string | null;
  name: string;
  isGuest: boolean;
}

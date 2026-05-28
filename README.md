# RAG-Based PDF Assistant

An AI-powered RAG (Retrieval-Augmented Generation) PDF Assistant built with Next.js, MongoDB Atlas, Auth.js, and OpenRouter.

Upload one or multiple PDFs and ask questions directly from the uploaded documents. The assistant retrieves relevant context using vector search and generates grounded answers with sources.

## Features

### Authentication
- Secure user authentication using Auth.js (NextAuth v5)
- Email + Password login
- JWT-based sessions
- Persistent login
- Protected routes
- User-specific chat history

### PDF Chat (RAG)
- Upload 1 or multiple PDFs
- Ask questions from uploaded PDFs
- Multi-PDF retrieval support
- Context-aware responses
- Source attribution
- Semantic retrieval + reranking

### Chat System
- Persistent chat history
- User-specific conversations
- Auto-saved messages
- New chat support
- Reopen previous conversations

### Security
- Password hashing using bcrypt
- User-isolated PDF access
- Protected API routes
- MongoDB Atlas cloud database

---

## Tech Stack

### Frontend
- Next.js (App Router)
- TypeScript
- Tailwind CSS
- shadcn/ui

### Backend
- Next.js API Routes
- Auth.js (NextAuth v5)
- MongoDB Atlas
- OpenRouter API

### AI / RAG
- PDF Parsing
- Chunking
- Embeddings
- Vector Retrieval
- Reranking
- Multi-document Retrieval

---

## Project Structure

txt app/ ├── api/ │   ├── auth/ │   ├── chat/ │   ├── chats/ │   └── upload/ ├── chat/ ├── login/ ├── register/ └── upload/  components/ hooks/ lib/ types/ 

---

## Environment Variables

Create a .env.local file:

env AUTH_SECRET=  AUTH_URL=http://localhost:3000  MONGODB_URI=  NEXT_PUBLIC_APP_URL=http://localhost:3000  OPENROUTER_API_KEY= 

For production (Vercel):

env AUTH_URL=https://your-domain.vercel.app NEXT_PUBLIC_APP_URL=https://your-domain.vercel.app 

---

## Installation

Clone repository:

bash git clone https://github.com/yourusername/rag-pdf-assistant.git 

Install dependencies:

bash npm install 

Run development server:

bash npm run dev 

Build production:

bash npm run build 

Start production:

bash npm start 

---

## Authentication Flow

1. Register account  
2. Login securely  
3. Upload PDFs  
4. Ask questions from uploaded documents  
5. Chat history saved automatically

Each user has:

- Their own chats
- Their own PDFs
- Their own retrieval context
- Their own sessions

---

## Deployment

This project is optimized for:

- Vercel
- MongoDB Atlas

Before deployment:

1. Add environment variables in Vercel
2. Configure MongoDB Atlas Network Access (0.0.0.0/0)
3. Deploy directly from GitHub

---

## Author

Sahil Patil

Computer Engineering Student | AI + RAG Projects | Full Stack Development

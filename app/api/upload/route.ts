import { NextRequest } from "next/server";
import { ObjectId } from "mongodb";
import { createSuccessResponse, createErrorResponse } from "@/lib/api-utils";
import { requireAuthUserId } from "@/lib/auth-helpers";
import { getDatabase } from "@/lib/mongodb";
import { parsePDFBuffer, validatePDFFile } from "@/lib/pdf-parser";
import { chunkText } from "@/lib/chunking";
import { generateEmbeddings } from "@/lib/embeddings";
import { Chunk, PDFMetadata } from "@/lib/db-schemas";
import { getChatSessionForUser } from "@/lib/user-chat";
import { ProcessResponse } from "@/types";

export async function POST(request: NextRequest): Promise<Response> {
  try {
    const userId = await requireAuthUserId();
    const db = await getDatabase();

    const formData = await request.formData();
    const chatId = formData.get("chatId")?.toString();

    if (!chatId) {
      return createErrorResponse("chatId is required", 400);
    }

    const chat = await getChatSessionForUser(chatId, userId);
    if (!chat) {
      return createErrorResponse("Chat not found", 404);
    }

    const sessionId = chat.ragSessionId;

    await db.collection("sessions").updateOne(
      { sessionId, userId },
      {
        $set: {
          sessionId,
          userId,
          updatedAt: new Date(),
          userAgent: request.headers.get("user-agent") || undefined,
        },
        $setOnInsert: {
          createdAt: new Date(),
        },
      },
      { upsert: true }
    );

    const files = formData.getAll("files") as File[];

    if (!files || files.length === 0) {
      return createErrorResponse("No files provided", 400);
    }

    if (files.length < 1) {
      return createErrorResponse("At least 1 PDF is required", 400);
    }

    if (files.length > 10) {
      return createErrorResponse("Maximum 10 PDFs allowed", 400);
    }

    const uploadedPDFs: PDFMetadata[] = [];
    let totalChunks = 0;
    let totalEmbeddings = 0;
    const errors: string[] = [];

    for (const file of files) {
      const validation = validatePDFFile(file);
      if (!validation.valid) {
        errors.push(`${file.name}: ${validation.error}`);
        continue;
      }

      try {
        const buffer = Buffer.from(await file.arrayBuffer());
        const pdfContent = await parsePDFBuffer(buffer);

        const pdfId = new ObjectId();
        const pdfMetadata: PDFMetadata & { userId: string; chatId: string } = {
          _id: pdfId,
          sessionId,
          userId,
          chatId,
          filename: file.name,
          pageCount: pdfContent.pageCount,
          uploadedAt: new Date(),
        };

        await db.collection("pdfs").insertOne(pdfMetadata);
        uploadedPDFs.push(pdfMetadata);

        await db.collection("uploadedPdfs").insertOne({
          userId,
          chatId,
          fileName: file.name,
          namespace: sessionId,
          pdfId,
          uploadedAt: new Date(),
        });

        const chunks = chunkText(pdfContent.text);
        totalChunks += chunks.length;

        if (chunks.length > 0) {
          const chunkTexts = chunks.map((c) => c.text);
          const embeddings = await generateEmbeddings(chunkTexts);

          const chunkDocuments = embeddings.map((emb, index) => ({
            sessionId,
            userId,
            chatId,
            pdfId,
            pdfFilename: file.name,
            text: emb.text,
            embedding: emb.embedding,
            chunkIndex: index,
            metadata: {
              uploadedAt: new Date(),
            },
          } as Chunk & { userId: string; chatId: string }));

          await db.collection("chunks").insertMany(chunkDocuments);
          totalEmbeddings += embeddings.length;
        }
      } catch (error) {
        errors.push(
          `${file.name}: ${error instanceof Error ? error.message : "Processing failed"}`
        );
      }
    }

    if (uploadedPDFs.length === 0) {
      return createErrorResponse(
        `Failed to process PDFs: ${errors.join("; ")}`,
        400
      );
    }

    const response: ProcessResponse & { chatId: string } = {
      sessionId,
      chatId,
      status: "completed",
      totalChunks,
      totalEmbeddings,
      ...(errors.length > 0 && { error: errors.join("; ") }),
    };

    return createSuccessResponse(response, sessionId, 200);
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return createErrorResponse("Unauthorized", 401);
    }
    console.error("Upload error:", error);
    return createErrorResponse(
      error instanceof Error ? error.message : "Upload failed",
      500
    );
  }
}

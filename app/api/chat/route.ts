import { NextRequest } from "next/server";
import { createSuccessResponse, createErrorResponse } from "@/lib/api-utils";
import { requireAuthUserId } from "@/lib/auth-helpers";
import { answerQuestionSmartly } from "@/lib/rag";
import {
  getChatSessionForUser,
  saveChatMessages,
} from "@/lib/user-chat";
import { ChatRequestPayload } from "@/types";

export async function POST(request: NextRequest): Promise<Response> {
  try {
    const userId = await requireAuthUserId();
    const body = (await request.json()) as ChatRequestPayload;
    const { query, chatId } = body;

    if (!chatId) {
      return createErrorResponse("chatId is required", 400);
    }

    if (!query || typeof query !== "string" || query.trim().length === 0) {
      return createErrorResponse("Query is required", 400);
    }

    const chat = await getChatSessionForUser(chatId, userId);
    if (!chat) {
      return createErrorResponse("Chat not found", 404);
    }

    const response = await answerQuestionSmartly(chat.ragSessionId, query.trim(), {
      topK: 30,
      includeChunks: true,
      userId,
    });

    await saveChatMessages(
      chatId,
      userId,
      query.trim(),
      response.text,
      response.sources
    );

    return createSuccessResponse(
      {
        ...response,
        chatId,
        ragSessionId: chat.ragSessionId,
      },
      chat.ragSessionId,
      200
    );
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return createErrorResponse("Unauthorized", 401);
    }
    console.error("Chat error:", error);
    return createErrorResponse(
      error instanceof Error ? error.message : "Chat request failed",
      500
    );
  }
}

export async function GET(): Promise<Response> {
  return createErrorResponse("Method not allowed", 405);
}

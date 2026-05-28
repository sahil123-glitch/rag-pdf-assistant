import { requireAuthUserId } from "@/lib/auth-helpers";
import { createErrorResponse, createSuccessResponse } from "@/lib/api-utils";
import {
  chatHasUploads,
  createChatSession,
  getUserChatSessions,
} from "@/lib/user-chat";

export async function GET(): Promise<Response> {
  try {
    const userId = await requireAuthUserId();
    const sessions = await getUserChatSessions(userId);

    const data = await Promise.all(
      sessions.map(async (session) => ({
        id: session._id!.toString(),
        title: session.title,
        ragSessionId: session.ragSessionId,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        hasUploads: await chatHasUploads(session.ragSessionId, userId),
      }))
    );

    return createSuccessResponse(data);
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return createErrorResponse("Unauthorized", 401);
    }
    return createErrorResponse(
      error instanceof Error ? error.message : "Failed to load chats",
      500
    );
  }
}

export async function POST(): Promise<Response> {
  try {
    const userId = await requireAuthUserId();
    const chat = await createChatSession(userId);

    return createSuccessResponse({
      id: chat.chatId,
      ragSessionId: chat.ragSessionId,
      title: "New Chat",
      hasUploads: false,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return createErrorResponse("Unauthorized", 401);
    }
    return createErrorResponse(
      error instanceof Error ? error.message : "Failed to create chat",
      500
    );
  }
}

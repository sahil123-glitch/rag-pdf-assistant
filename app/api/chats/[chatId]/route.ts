import { requireAuthUserId } from "@/lib/auth-helpers";
import { createErrorResponse, createSuccessResponse } from "@/lib/api-utils";
import {
  chatHasUploads,
  getChatMessages,
  getChatSessionForUser,
} from "@/lib/user-chat";

export async function GET(
  _request: Request,
  context: { params: Promise<{ chatId: string }> }
): Promise<Response> {
  try {
    const userId = await requireAuthUserId();
    const { chatId } = await context.params;

    const chat = await getChatSessionForUser(chatId, userId);
    if (!chat) {
      return createErrorResponse("Chat not found", 404);
    }

    const messages = await getChatMessages(chatId, userId);

    return createSuccessResponse({
      id: chat._id!.toString(),
      title: chat.title,
      ragSessionId: chat.ragSessionId,
      hasUploads: await chatHasUploads(chat.ragSessionId, userId),
      messages: messages.map((message) => ({
        role: message.role,
        content: message.content,
        sources: message.sources,
        timestamp: message.createdAt,
      })),
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return createErrorResponse("Unauthorized", 401);
    }
    return createErrorResponse(
      error instanceof Error ? error.message : "Failed to load chat",
      500
    );
  }
}

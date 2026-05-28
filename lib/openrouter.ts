const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;
const OPENROUTER_BASE_URL = process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1";
const MODEL = "deepseek/deepseek-chat-v3";

const SYSTEM_PROMPT = `You are a helpful PDF assistant that works with multiple documents.

IMPORTANT INSTRUCTIONS:
1. The user may have uploaded multiple PDFs. Use ALL provided context.
2. If you find information from multiple sources, present them separately with clear source attribution.
3. When answering broad questions like "summarize both PDFs", provide content from ALL sources.
4. Never ignore or skip a PDF if its content is present in the context.
5. If a PDF is referenced in the sources, you MUST include information from it if available.
6. Use partial information from PDFs - do not immediately say "not found" if some context exists.
7. Clearly separate information by source when answering about multiple documents.

CONTEXT STRUCTURE:
- Context may include [Source 1 | filename], [Source 2 | filename], etc.
- Each source is a separate PDF or document
- Include information from all sources in your answer

RESPONSE GUIDELINES:
- Answer ONLY using the provided PDF context
- Cite which PDF (Source) information comes from
- Be concise but comprehensive
- Never hallucinate information not in the context
- If information is only in one PDF, mention that clearly
- Only say "Information not found" if NO context is relevant

Remember: Use ALL available context from all PDFs provided.`;

export type QueryIntent =
  | "specific_qa"
  | "document_summary"
  | "multi_doc_compare"
  | "key_points"
  | "exam_questions";

function getPromptForIntent(intent: QueryIntent): string {
  switch (intent) {
    case "document_summary":
      return `${SYSTEM_PROMPT}

INTENT: DOCUMENT SUMMARY
- Summarize each source separately when multiple PDFs are present.
- Capture major themes, core arguments, and key outcomes.
- Do not skip a source that exists in context.
- Keep summary factual and grounded in context text only.`;
    case "multi_doc_compare":
      return `${SYSTEM_PROMPT}

INTENT: MULTI-DOCUMENT COMPARISON
- Compare sources with clear sections:
  1) Similarities
  2) Differences
  3) Unique contribution of each source
- Cite source labels when stating comparison points.
- If one source lacks data for a dimension, say so explicitly.`;
    case "key_points":
      return `${SYSTEM_PROMPT}

INTENT: KEY POINT EXTRACTION
- Return concise bullet points from the context.
- Group by source when multiple PDFs are present.
- Avoid generic statements; keep each point specific.`;
    case "exam_questions":
      return `${SYSTEM_PROMPT}

INTENT: EXAM QUESTION GENERATION
- Generate questions only from provided context.
- Include a short answer key after the questions.
- Do not create questions that require outside knowledge.`;
    case "specific_qa":
    default:
      return `${SYSTEM_PROMPT}

INTENT: SPECIFIC QUESTION ANSWERING
- Answer directly and clearly from ANY source in the context that contains the answer.
- Multiple PDFs may be uploaded; the answer may exist in only one of them — use that source.
- Do NOT say "not found" just because one source block lacks the answer; check all source blocks.
- Include source attribution (filename) in the answer.
- Only say "Information not found in provided PDFs." if none of the context supports the answer.`;
  }
}

if (!OPENROUTER_API_KEY) {
  console.warn("OPENROUTER_API_KEY environment variable is not set");
}

export interface Message {
  role: "system" | "user" | "assistant";
  content: string;
}

export async function generateResponse(
  query: string,
  context: string,
  chatHistory: Array<{ role: "user" | "assistant"; content: string }> = []
): Promise<string> {
  return generateIntentResponse(query, context, "specific_qa", chatHistory);
}

export async function generateIntentResponse(
  query: string,
  context: string,
  intent: QueryIntent,
  chatHistory: Array<{ role: "user" | "assistant"; content: string }> = []
): Promise<string> {
  if (!OPENROUTER_API_KEY) {
    throw new Error("OPENROUTER_API_KEY is not configured");
  }

  try {
    const messages: Message[] = [
      {
        role: "user",
        content: `Context from PDFs:\n${context}\n\nQuestion: ${query}`,
      },
    ];

    // Add chat history for context
    if (chatHistory.length > 0) {
      messages.unshift(...chatHistory);
    }

    const response = await fetch(`${OPENROUTER_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${OPENROUTER_API_KEY}`,
        "HTTP-Referer": "http://localhost:3000",
        "X-Title": "RAG Book Assistant",
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          {
            role: "system",
            content: getPromptForIntent(intent),
          },
          ...messages,
        ],
        temperature: 0.3,
        max_tokens: 1500,
      }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(
        `OpenRouter API error: ${error.error?.message || "Unknown error"}`
      );
    }

    const data = await response.json();
    return (data.choices?.[0]?.message?.content || "").trim();
  } catch (error) {
    throw new Error(
      `Failed to generate response: ${error instanceof Error ? error.message : "Unknown error"}`
    );
  }
}

export async function generateStreamingResponse(
  query: string,
  context: string,
  onChunk: (chunk: string) => void
): Promise<void> {
  if (!OPENROUTER_API_KEY) {
    throw new Error("OPENROUTER_API_KEY is not configured");
  }

  try {
    const response = await fetch(`${OPENROUTER_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${OPENROUTER_API_KEY}`,
        "HTTP-Referer": "http://localhost:3000",
        "X-Title": "RAG Book Assistant",
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          {
            role: "system",
            content: SYSTEM_PROMPT,
          },
          {
            role: "user",
            content: `Context from PDFs:\n${context}\n\nQuestion: ${query}`,
          },
        ],
        temperature: 0.3,
        max_tokens: 1000,
        stream: true,
      }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(
        `OpenRouter API error: ${error.error?.message || "Unknown error"}`
      );
    }

    if (!response.body) {
      throw new Error("No response body");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value);
      const lines = chunk.split("\n").filter((line) => line.trim());

      for (const line of lines) {
        if (line.startsWith("data: ")) {
          const data = line.slice(6).trim();
          if (data === "[DONE]") continue;

          try {
            const parsed = JSON.parse(data);
            const content = parsed.choices?.[0]?.delta?.content;
            if (content) {
              onChunk(content);
            }
          } catch {
            // Skip malformed JSON
          }
        }
      }
    }
  } catch (error) {
    throw new Error(
      `Failed to generate streaming response: ${error instanceof Error ? error.message : "Unknown error"}`
    );
  }
}

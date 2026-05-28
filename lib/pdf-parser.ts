import pdfParse from "pdf-parse";

export interface PDFContent {
  text: string;
  pageCount: number;
}

export async function parsePDFBuffer(buffer: Buffer): Promise<PDFContent> {
  try {
    const data = await pdfParse(buffer);
    return {
      text: data.text,
      pageCount: data.numpages,
    };
  } catch (error) {
    throw new Error(
      `Failed to parse PDF: ${error instanceof Error ? error.message : "Unknown error"}`
    );
  }
}

export function validatePDFFile(
  file: File
): { valid: boolean; error?: string } {
  if (file.type !== "application/pdf") {
    return {
      valid: false,
      error: "File must be a PDF",
    };
  }

  const maxSize = 10 * 1024 * 1024; // 10MB
  if (file.size > maxSize) {
    return {
      valid: false,
      error: "File size must be less than 10MB",
    };
  }

  return { valid: true };
}

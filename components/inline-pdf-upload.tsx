"use client";

import { useCallback, useRef, useState } from "react";
import { AlertCircle, File, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";

interface InlinePdfUploadProps {
  open: boolean;
  chatId: string;
  onClose: () => void;
  onUploadSuccess: () => void;
}

export function InlinePdfUpload({
  open,
  chatId,
  onClose,
  onUploadSuccess,
}: InlinePdfUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const reset = useCallback(() => {
    setFiles([]);
    setError("");
    setUploading(false);
  }, []);

  const handleClose = () => {
    if (!uploading) {
      reset();
      onClose();
    }
  };

  const handleUpload = async () => {
    if (files.length < 1) {
      setError("Please upload at least 1 PDF");
      return;
    }

    setUploading(true);
    setError("");

    try {
      const formData = new FormData();
      formData.append("chatId", chatId);
      files.forEach((file) => formData.append("files", file));

      const response = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Upload failed");
      }

      if (data.success) {
        onUploadSuccess();
      }

      reset();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-zinc-900 p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-white">Upload PDFs</h3>
          <button
            type="button"
            onClick={handleClose}
            disabled={uploading}
            className="text-zinc-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="flex w-full flex-col items-center rounded-xl border border-dashed border-violet-500/40 bg-violet-500/5 px-6 py-10 transition hover:bg-violet-500/10"
        >
          <Upload className="mb-3 h-10 w-10 text-violet-400" />
          <p className="font-medium text-white">Select PDF files</p>
          <p className="mt-1 text-sm text-zinc-400">Upload 1 or more PDFs, max 10MB each</p>
        </button>

        <input
          ref={inputRef}
          type="file"
          accept="application/pdf"
          multiple
          className="hidden"
          onChange={(e) => {
            const selected = Array.from(e.target.files || []);
            setFiles((prev) => [...prev, ...selected]);
            e.target.value = "";
          }}
        />

        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">
            <AlertCircle className="h-4 w-4" />
            {error}
          </div>
        )}

        {files.length > 0 && (
          <div className="mt-4 max-h-40 space-y-2 overflow-y-auto">
            {files.map((file, index) => (
              <div
                key={`${file.name}-${index}`}
                className="flex items-center justify-between rounded-lg bg-zinc-800/80 px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <File className="h-4 w-4 text-violet-400" />
                  <span className="truncate text-sm text-zinc-200">{file.name}</span>
                </div>
                {!uploading && (
                  <button
                    type="button"
                    onClick={() =>
                      setFiles((prev) => prev.filter((_, i) => i !== index))
                    }
                    className="text-zinc-400 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={handleClose} disabled={uploading}>
            Cancel
          </Button>
          <Button
            onClick={handleUpload}
            disabled={uploading || files.length < 1}
            className="bg-violet-600 hover:bg-violet-500"
          >
            {uploading ? "Processing..." : "Upload & Process"}
          </Button>
        </div>
      </div>
    </div>
  );
}

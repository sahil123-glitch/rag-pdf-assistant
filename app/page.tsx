"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { FileUp, MessageSquare, Zap, CheckCircle, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Page() {
  return (
    <div className="min-h-screen bg-black text-white">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-32 top-20 h-72 w-72 rounded-full bg-violet-600/20 blur-3xl" />
        <div className="absolute right-0 top-40 h-96 w-96 rounded-full bg-fuchsia-600/10 blur-3xl" />
      </div>

      <div className="relative mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-12 text-center"
        >
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-violet-500/30 bg-violet-500/10 px-4 py-2 text-sm text-violet-200">
            <Sparkles className="h-4 w-4" />
            Powered by AI & RAG
          </div>
          <h1 className="mb-6 text-5xl font-bold tracking-tight sm:text-6xl">
            Chat with Your PDFs
          </h1>
          <p className="mx-auto mb-8 max-w-2xl text-lg text-zinc-400">
            Upload your PDFs and get instant answers using advanced retrieval and
            generation. Ask anything — summaries, explanations, comparisons, and more.
          </p>

          <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
            <Link href="/chat">
              <Button
                size="lg"
                className="gap-2 bg-violet-600 hover:bg-violet-500"
              >
                <MessageSquare className="h-5 w-5" />
                Start Chat
              </Button>
            </Link>
            <Link href="/chat">
              <Button
                size="lg"
                variant="outline"
                className="gap-2 border-white/15 bg-white/5 text-white hover:bg-white/10"
              >
                <FileUp className="h-5 w-5" />
                Upload PDFs
              </Button>
            </Link>
          </div>
        </motion.div>

        <div className="mb-16 grid gap-6 md:grid-cols-3">
          {[
            {
              icon: FileUp,
              title: "Easy Upload",
              text: "Upload 1 or more PDFs directly inside chat. Max 10MB each.",
            },
            {
              icon: Zap,
              title: "Smart Retrieval",
              text: "Vector search + hybrid reranking finds the most relevant document context.",
            },
            {
              icon: MessageSquare,
              title: "Instant Answers",
              text: "Grounded responses with source attribution from your uploaded PDFs.",
            },
          ].map((feature, index) => (
            <motion.div
              key={feature.title}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.08 }}
              className="rounded-2xl border border-white/10 bg-zinc-900/50 p-6 backdrop-blur-md"
            >
              <div className="mb-4 inline-flex rounded-lg bg-violet-600/20 p-3 ring-1 ring-violet-500/30">
                <feature.icon className="h-6 w-6 text-violet-300" />
              </div>
              <h3 className="mb-2 text-lg font-semibold">{feature.title}</h3>
              <p className="text-sm text-zinc-400">{feature.text}</p>
            </motion.div>
          ))}
        </div>

        <div className="rounded-2xl border border-white/10 bg-zinc-900/40 p-8 backdrop-blur-md">
          <h2 className="mb-6 text-center text-2xl font-bold">How RAG Works</h2>
          <div className="grid gap-6 md:grid-cols-4">
            {["Upload", "Process", "Retrieve", "Answer"].map((step, index) => (
              <div key={step} className="text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-violet-600/20 text-lg font-bold text-violet-300 ring-1 ring-violet-500/30">
                  {index + 1}
                </div>
                <h3 className="font-semibold">{step}</h3>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-12 space-y-3">
          {[
            "Accurate answers grounded in your documents",
            "Sources cited for every response",
            "Unified chat + upload experience",
            "Persistent local chat history",
            "Premium dark UI optimized for focus",
          ].map((feature) => (
            <div key={feature} className="flex items-center gap-3">
              <CheckCircle className="h-5 w-5 flex-shrink-0 text-violet-400" />
              <span className="text-zinc-400">{feature}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

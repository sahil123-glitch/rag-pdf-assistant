"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileText, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function Navbar() {
  const pathname = usePathname();

  const isActive = (path: string) => pathname === path;

  if (pathname === "/" || pathname === "/chat" || pathname === "/login" || pathname === "/register") {
    return null;
  }

  return (
    <nav className="border-b border-muted bg-background/80 backdrop-blur-sm">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          <Link href="/" className="font-semibold text-lg hover:text-primary transition-colors">
            PDF Assistant
          </Link>

          <div className="flex items-center gap-6">
            <Link href="/upload">
              <Button
                variant={isActive("/upload") ? "default" : "ghost"}
                size="sm"
                className="gap-2"
              >
                <FileText className="h-4 w-4" />
                Upload
              </Button>
            </Link>

            <Link href="/chat">
              <Button
                variant={isActive("/chat") ? "default" : "ghost"}
                size="sm"
                className="gap-2"
              >
                <MessageSquare className="h-4 w-4" />
                Chat
              </Button>
            </Link>
          </div>
        </div>
      </div>
    </nav>
  );
}

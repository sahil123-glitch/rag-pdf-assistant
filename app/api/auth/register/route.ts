import { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { getDatabase } from "@/lib/mongodb";
import { createErrorResponse, createSuccessResponse } from "@/lib/api-utils";

export async function POST(request: NextRequest): Promise<Response> {
  try {
    const body = await request.json();
    const name = body.name?.toString().trim();
    const email = body.email?.toString().trim().toLowerCase();
    const password = body.password?.toString();

    if (!name || name.length < 2) {
      return createErrorResponse("Name must be at least 2 characters", 400);
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return createErrorResponse("Valid email is required", 400);
    }

    if (!password || password.length < 6) {
      return createErrorResponse("Password must be at least 6 characters", 400);
    }

    const db = await getDatabase();
    const existing = await db.collection("users").findOne({ email });

    if (existing) {
      return createErrorResponse("An account with this email already exists", 409);
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    await db.collection("users").insertOne({
      name,
      email,
      password: hashedPassword,
      createdAt: new Date(),
    });

    return createSuccessResponse({ message: "Account created successfully" }, undefined, 201);
  } catch (error) {
    console.error("Register error:", error);
    return createErrorResponse(
      error instanceof Error ? error.message : "Registration failed",
      500
    );
  }
}

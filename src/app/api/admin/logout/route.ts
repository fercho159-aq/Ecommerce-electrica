import { NextResponse } from "next/server";
import { clearSessionCookies } from "@/lib/auth";

export const POST = () => clearSessionCookies(NextResponse.json({ ok: true }));

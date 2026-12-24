import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  checkPassword,
  createSessionToken,
  isLoginConfigured,
} from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!isLoginConfigured()) {
    return NextResponse.json(
      {
        success: false,
        error:
          "Login is not set up. Set APP_PASSWORD (12+ characters) and AUTH_SECRET (32+ characters), then redeploy.",
      },
      { status: 503 }
    );
  }

  const body = await req.json().catch(() => null);
  const password = typeof body?.password === "string" ? body.password : "";
  if (!password || password.length > 256 || !(await checkPassword(password))) {
    await new Promise((resolve) => setTimeout(resolve, 1000)); // slow down guessing
    return NextResponse.json({ success: false, error: "Incorrect password." }, { status: 401 });
  }

  const res = NextResponse.json({ success: true });
  res.cookies.set(SESSION_COOKIE, await createSessionToken(), {
    httpOnly: true,
    sameSite: "lax",
    // Vercel always serves HTTPS; a local `next start` runs on plain http.
    secure: Boolean(process.env.VERCEL),
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  return res;
}

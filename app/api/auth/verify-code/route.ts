import { NextResponse } from "next/server";
import { findUserById, startSession, toSessionUser } from "@/lib/server/auth";
import { handle, readJson } from "@/lib/server/respond";
import { checkCode } from "@/lib/server/twoFactor";

/** Second step of the Owner sign-in: the code emailed after a correct password. */
export async function POST(request: Request) {
  return handle(async () => {
    const body = await readJson(request);
    const code = typeof body.code === "string" ? body.code : "";
    if (!/^\s*\d{6}\s*$/.test(code)) {
      return NextResponse.json({ error: "Enter the 6-digit code from the email." }, { status: 400 });
    }

    const result = await checkCode(code);
    if (result.userId === undefined) return NextResponse.json({ error: result.error }, { status: 401 });

    const row = await findUserById(result.userId);
    if (!row || !row.active) {
      return NextResponse.json({ error: "This account has been deactivated. Ask the owner to reactivate it." }, { status: 403 });
    }

    await startSession(row.id);
    return NextResponse.json({ user: toSessionUser(row) });
  });
}

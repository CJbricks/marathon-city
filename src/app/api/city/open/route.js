// POST /api/city/open
// Makes one of this user's saved cities the one on screen. The other
// saves stay. The response is the same payload as /api/session, replayed
// from the opened city's own runs.
//
// Opening a city that no longer fits on the map still succeeds. The
// payload flags that save and keeps the other cities in the list, so
// the phone can switch away. setActive is not undone when the drawing fails.

import { NextResponse } from "next/server";
import { getStore } from "@/lib/db";
import { cityPayload, degradedCityPayload } from "@/lib/payload";
import { getUserId } from "@/lib/session";

export async function POST(request) {
  const userId = await getUserId();
  const body = await request.json().catch(() => ({}));
  const saveId = typeof body.saveId === "string" ? body.saveId : "";
  if (!saveId) return NextResponse.json({ error: "Pick a city." }, { status: 400 });
  const store = getStore();
  await store.ensureUser(userId);
  const save = await store.setActive(userId, saveId);
  if (!save) return NextResponse.json({ error: "That city is not one of yours." }, { status: 404 });
  try {
    return NextResponse.json(await cityPayload(userId));
  } catch (error) {
    // Why: the city is already the active one. A 500 here sent the phone
    // back to the list with "could not open", even though the other saves
    // were fine. Return the degraded payload so the full-city card can show.
    console.error("city open rebuild failed", save.id, error);
    return NextResponse.json(await degradedCityPayload(userId, error));
  }
}

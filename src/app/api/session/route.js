// GET /api/session
// First call mints the browser's user id cookie. Every later call loads
// that user's save from the store and replays it. This is a Route Handler:
// it runs only on the server, which is why it can read the cookie and the
// database. The page itself never imports the store.
//
// One saved city can be too full for the map. The payload flags that city
// and still returns the others. If the rebuild throws anyway, this route
// answers 200 with that degraded payload so the phone is not stuck on an
// error with no list of cities to open.

import { NextResponse } from "next/server";
import { cityPayload, degradedCityPayload } from "@/lib/payload";
import { getUserId } from "@/lib/session";

export async function GET() {
  const userId = await getUserId();
  try {
    const body = await cityPayload(userId);
    return NextResponse.json(body);
  } catch (error) {
    // Why: a throw here used to be a 500, and the client then had no
    // saves to switch to. The runs are not touched. The fallback lists
    // them and leaves the layout out.
    console.error("session rebuild failed", userId, error);
    return NextResponse.json(await degradedCityPayload(userId, error));
  }
}

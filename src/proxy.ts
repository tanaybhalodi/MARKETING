import { NextResponse, type NextRequest } from "next/server";

// Fast redirect for signed-out visitors. Real checks happen in every page, action and route (requireUser).
export function proxy(request: NextRequest) {
  if (!request.cookies.has("session")) return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  matcher: ["/((?!login|api/webhooks|api/cron|_next/|favicon.ico).*)"],
};

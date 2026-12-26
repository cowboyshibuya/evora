import { getAuth } from "./auth";
import { initializeLocalDatabase } from "./db";

/** True for a signed-in account; the anonymous demo does not count. */
export async function hasAccount(request: Request) {
  if (!request.headers.has("cookie")) return false;
  try {
    await initializeLocalDatabase();
    const session = await getAuth(request).api.getSession({
      headers: request.headers,
      query: { disableRefresh: true },
    });
    return Boolean(session && !session.user.isAnonymous);
  } catch (error) {
    // The public page must open even when sessions cannot be read.
    console.error("Unable to read the session", error);
    return false;
  }
}

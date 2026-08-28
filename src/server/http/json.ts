import "server-only";

export async function parseEmptyJson(request: Request): Promise<boolean> {
  try {
    const body: unknown = await request.json();

    return (
      body !== null &&
      typeof body === "object" &&
      !Array.isArray(body) &&
      Object.keys(body).length === 0
    );
  } catch {
    return false;
  }
}

export async function parsePinJson(request: Request): Promise<string | null> {
  try {
    const body: unknown = await request.json();

    if (
      body === null ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).length !== 1 ||
      !("pin" in body) ||
      typeof body.pin !== "string"
    ) {
      return null;
    }

    return body.pin;
  } catch {
    return null;
  }
}

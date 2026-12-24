export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export const json = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
export function fail(status: number, message: string): never {
  throw new HttpError(status, message);
}
export const safeBody = async (request: Request, limit = 1_000_000) => {
  const text = await new Response(limitedBody(request, limit)).text();
  return JSON.parse(text);
};

export function limitedBody(request: Request, limit: number) {
  let bytes = 0;
  return (
    request.body?.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          bytes += chunk.byteLength;
          if (bytes > limit)
            controller.error(new HttpError(413, "This upload is too large."));
          else controller.enqueue(chunk);
        },
      }),
    ) ?? null
  );
}

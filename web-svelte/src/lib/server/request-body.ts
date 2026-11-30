import { error } from "@sveltejs/kit";

export const MAX_UPLOAD_REQUEST_BYTES = 50 * 1024 * 1024;
export const MAX_JSON_REQUEST_BYTES = 64 * 1024;

// Enforce the cap while consuming the stream, including requests with no length header.
// Do not clone/buffer the entire upload before the multipart parser reads it.
export async function readLimitedBody<T>(
  request: Request,
  maxBytes: number,
  consume: (bounded: Request) => Promise<T>,
): Promise<T> {
  const tooLarge = () => error(413, "Request body exceeds the maximum allowed size.");
  const declared = request.headers.get("content-length");
  if (declared && Number(declared) > maxBytes) throw tooLarge();
  if (!request.body) return consume(request);

  const reader = request.body.getReader();
  let total = 0;
  let exceeded = false;
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) { controller.close(); return; }
        total += value.byteLength;
        if (total > maxBytes) {
          exceeded = true;
          void reader.cancel().catch(() => {});
          controller.error(new Error("Request body limit exceeded"));
          return;
        }
        controller.enqueue(value);
      } catch (err) {
        controller.error(err);
      }
    },
    cancel(reason) { return reader.cancel(reason); },
  });
  // duplex is required by Node's Fetch implementation and ignored by Workers.
  const init = { body: stream, duplex: "half" } as RequestInit;
  try {
    return await consume(new Request(request, init));
  } catch (err) {
    if (exceeded) throw tooLarge();
    throw err;
  }
}

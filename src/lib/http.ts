/** Requests of the page to its own API. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    /** `message` in the answer of the API */
    readonly answer?: string
  ) {
    super(answer ?? `Request failed with status ${status}`);
  }
}

async function read<Value>(response: Response): Promise<Value> {
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new HttpError(response.status, typeof data?.message === 'string' ? data.message : undefined);
  return data as Value;
}

export const getJson = async <Value>(url: string, signal?: AbortSignal) => read<Value>(await fetch(url, { signal }));

export async function postJson<Value>(url: string, body?: unknown, signal?: AbortSignal): Promise<Value> {
  const isForm = body instanceof FormData;
  return read<Value>(
    await fetch(url, {
      method: 'POST',
      headers: isForm || body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: isForm ? body : body === undefined ? undefined : JSON.stringify(body),
      signal,
    })
  );
}

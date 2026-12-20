/** The same limits as web/contact/server.mjs. */
export const MAX_FILES = 5;
export const MAX_BYTES = 15 * 1024 * 1024;
export const ACCEPT = ".png,.jpg,.jpeg,.gif,.webp,.heic,.heif,.mp4,.mov,.webm,.pdf,.txt,.log,.json,.zip";
export const TOPICS = ["problem", "question", "idea", "other"] as const;

export const allowed = (name: string) => ACCEPT.split(",").some((ending) => name.toLowerCase().endsWith(ending));

export type SendError = "busy" | "size" | "type" | "count" | "email" | "message" | "mail";
const KNOWN: string[] = ["busy", "size", "type", "count", "email", "message"] satisfies SendError[];

/** XMLHttpRequest and not fetch: it tells how much of the files has gone. Gives null once sent. */
export function send(form: FormData, onProgress: (part: number) => void): Promise<SendError | null> {
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    request.open("POST", `${import.meta.env.BASE_URL}api/contact`);
    request.timeout = 180_000;
    request.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    request.onerror = request.ontimeout = () => resolve("mail");
    request.onload = () => {
      if (request.status === 200) return resolve(null);
      if (request.status === 413) return resolve("size");
      let code = "";
      try {
        code = (JSON.parse(request.responseText) as { error: string }).error;
      } catch {
        // Not from our server (nginx's own page): the general error.
      }
      resolve(KNOWN.includes(code) ? (code as SendError) : "mail");
    };
    request.send(form);
  });
}

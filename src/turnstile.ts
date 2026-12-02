/**
 * Cloudflare Turnstile on the page: the check a visitor passes before the invite endpoint
 * hands out a Discord invite (server/invite.ts verifies the token).
 *
 * Only loaded when a visitor first asks for an invite, so the page itself carries no
 * third-party script. The widget runs in "interaction-only" mode: most visitors pass without
 * seeing anything; Cloudflare shows a challenge only when it isn't sure.
 * (https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/)
 *
 * VITE_TURNSTILE_SITE_KEY, set at build time, turns it on. Unset (`npm run dev`), there is no
 * check and the dev invite endpoint answers without a token.
 */

export const TURNSTILE_SITE_KEY: string = import.meta.env.VITE_TURNSTILE_SITE_KEY || "";

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

interface TurnstileOptions {
  sitekey: string;
  appearance: "always" | "execute" | "interaction-only";
  /** "never": an error settles the request once, instead of Turnstile retrying in the background. */
  retry: "auto" | "never";
  callback: (token: string) => void;
  "error-callback": () => void;
  "expired-callback": () => void;
  /** An interactive challenge that wasn't solved in time. */
  "timeout-callback": () => void;
}

interface TurnstileApi {
  render(container: HTMLElement, options: TurnstileOptions): string;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

/** How long the script may take to load, and how long a whole check may take (a person solving a challenge included). */
export const SCRIPT_TIMEOUT_MS = 15_000;
export const CHECK_TIMEOUT_MS = 90_000;

let loading: Promise<TurnstileApi> | undefined;

/**
 * The Turnstile script, loaded once. Any failure (it didn't load, it loaded without the API,
 * it took too long) forgets the attempt, so the next click tries again instead of failing
 * until the page is reloaded.
 */
function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      clearTimeout(timer);
      loading = undefined;
      script.remove();
      reject(new Error("Turnstile didn't load"));
    };
    const timer = setTimeout(fail, SCRIPT_TIMEOUT_MS);
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => {
      clearTimeout(timer);
      if (window.turnstile) resolve(window.turnstile);
      else fail();
    };
    script.onerror = fail;
    document.head.append(script);
  });
  return loading;
}

/**
 * A Turnstile token, from a widget rendered into `container` (where a challenge appears if
 * Cloudflare asks for one). Each token is good for one check, so this runs once per request.
 * It always settles: with a token, or with an error on failure, expiry, an unsolved challenge
 * or CHECK_TIMEOUT_MS; and the widget is removed either way, so the next try starts clean.
 */
export async function turnstileToken(container: HTMLElement, siteKey: string = TURNSTILE_SITE_KEY): Promise<string> {
  const turnstile = await loadTurnstile();
  return new Promise<string>((resolve, reject) => {
    let widget: string | undefined;
    let settled = false;
    const settle = (outcome: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      outcome();
      // Removed after the callback returns: Turnstile is still inside it.
      setTimeout(() => {
        if (widget !== undefined) {
          try {
            turnstile.remove(widget);
          } catch {
            // Already gone.
          }
        }
      }, 0);
    };
    const timer = setTimeout(() => settle(() => reject(new Error("verification timed out"))), CHECK_TIMEOUT_MS);
    try {
      widget = turnstile.render(container, {
        sitekey: siteKey,
        appearance: "interaction-only",
        retry: "never",
        callback: (token) => settle(() => resolve(token)),
        "error-callback": () => settle(() => reject(new Error("verification failed"))),
        "expired-callback": () => settle(() => reject(new Error("verification expired"))),
        "timeout-callback": () => settle(() => reject(new Error("verification timed out"))),
      });
    } catch {
      settle(() => reject(new Error("verification failed")));
    }
  });
}

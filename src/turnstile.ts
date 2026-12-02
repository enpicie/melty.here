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
  callback: (token: string) => void;
  "error-callback": () => void;
  "expired-callback": () => void;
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

let loading: Promise<TurnstileApi> | undefined;

/** The Turnstile script, loaded once. */
function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile didn't load")));
    script.onerror = () => {
      loading = undefined;
      reject(new Error("Turnstile didn't load"));
    };
    document.head.append(script);
  });
  return loading;
}

/**
 * A Turnstile token, from a widget rendered into `container` (where a challenge appears if
 * Cloudflare asks for one). Each token is good for one check, so this runs once per request.
 */
export async function turnstileToken(container: HTMLElement, siteKey: string = TURNSTILE_SITE_KEY): Promise<string> {
  const turnstile = await loadTurnstile();
  return new Promise<string>((resolve, reject) => {
    const widget = turnstile.render(container, {
      sitekey: siteKey,
      appearance: "interaction-only",
      callback: (token) => {
        resolve(token);
        // Done with it: the token is used once.
        setTimeout(() => turnstile.remove(widget), 0);
      },
      "error-callback": () => reject(new Error("verification failed")),
      "expired-callback": () => reject(new Error("verification expired")),
    });
  });
}

export function registerServiceWorker() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator) || !import.meta.env.PROD) return;
  const register = () => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    const manifestUrl = new URL(link?.getAttribute("href") ?? "./manifest.webmanifest", document.baseURI);
    const swUrl = new URL("sw.js", manifestUrl).href;
    const scope = new URL("./", manifestUrl).href;
    navigator.serviceWorker
      .register(swUrl, { scope, updateViaCache: "none" })
      .catch((error) => console.warn("Service worker non enregistre", error));
  };
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}

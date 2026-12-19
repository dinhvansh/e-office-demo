import { createHash, randomBytes } from "node:crypto";
import { Failure } from "./sdk";

// One browser transaction in memory. Never log or serialize the returned exchange object.
export function browserProof(redirect: string, now = Date.now()) {
  const url = new URL(redirect);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port || url.pathname !== "/callback" ||
    url.search || url.hash || url.username || url.password || url.href !== redirect) throw new Failure("INVALID_INPUT");
  const verifier = randomBytes(32).toString("base64url");
  const state = randomBytes(32).toString("base64url");
  let consumed = false;
  const request = { response_type: "code", state, redirect_uri: redirect, code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url") };
  return { request, consume(callback: URL, at = Date.now()) {
    const params = callback.searchParams;
    const code = params.get("code");
    if (consumed || at < now || at - now >= 120000 || callback.origin !== url.origin || callback.pathname !== url.pathname ||
      callback.username || callback.password || callback.hash || params.size !== 2 || params.get("state") !== state ||
      !code || code.length > 2048 || /[\p{Cc}\s]/u.test(code)) throw new Failure("AUTH_REQUIRED");
    consumed = true;
    return { grant_type: "authorization_code", redirect_uri: redirect, code, code_verifier: verifier };
  } };
}

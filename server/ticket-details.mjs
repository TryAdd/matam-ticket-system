const prefix = "v1.";
const algorithm = "AES-GCM";
const ivLength = 12;
const tagLength = 16;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const context = encoder.encode("counter-ticket:details:v1");

function encodeBase64Url(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function decodeBase64Url(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;

  const binary = atob(value.replaceAll("-", "+").replaceAll("_", "/"));
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return encodeBase64Url(bytes) === value ? bytes : null;
}

function importKey(secret, usage) {
  if (typeof secret !== "string" || secret.length !== 64 || /[^\da-f]/i.test(secret)) {
    throw new Error("A 32-byte ticket details key is required.");
  }

  const bytes = Uint8Array.from(secret.match(/../g), (pair) => Number.parseInt(pair, 16));
  return crypto.subtle.importKey("raw", bytes, algorithm, false, [usage]);
}

export async function encryptTicketDetails({ name, phone }, secret) {
  if (typeof name !== "string" || typeof phone !== "string") {
    throw new Error("A name and phone number are required to encrypt ticket details.");
  }

  const key = await importKey(secret, "encrypt");
  const iv = crypto.getRandomValues(new Uint8Array(ivLength));
  const plaintext = encoder.encode(JSON.stringify({ name, phone }));
  const ciphertext = await crypto.subtle.encrypt(
    { name: algorithm, iv, additionalData: context, tagLength: tagLength * 8 },
    key,
    plaintext,
  );

  const envelope = new Uint8Array(ivLength + ciphertext.byteLength);
  envelope.set(iv);
  envelope.set(new Uint8Array(ciphertext), ivLength);
  return prefix + encodeBase64Url(envelope);
}

export async function decryptTicketDetails(encoded, secret) {
  if (typeof encoded !== "string" || !encoded.startsWith(prefix)) return null;

  try {
    const envelope = decodeBase64Url(encoded.slice(prefix.length));
    if (!envelope || envelope.byteLength <= ivLength + tagLength) return null;

    const key = await importKey(secret, "decrypt");
    const plaintext = await crypto.subtle.decrypt(
      {
        name: algorithm,
        iv: envelope.subarray(0, ivLength),
        additionalData: context,
        tagLength: tagLength * 8,
      },
      key,
      envelope.subarray(ivLength),
    );
    const details = JSON.parse(decoder.decode(plaintext));

    if (!details || typeof details.name !== "string" || typeof details.phone !== "string") {
      return null;
    }

    return { name: details.name, phone: details.phone };
  } catch {
    return null;
  }
}

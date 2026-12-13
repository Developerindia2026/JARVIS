import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

const apiKey1 = process.env.NARAROUTER_API_KEY;
const apiKey2 = process.env.DEVELOPERACCOUTKEY;
const apiKey3 = process.env.THIRD_ACCOUNT;

// Only accounts that actually have a key are used
const apiKeys = [apiKey1, apiKey2, apiKey3].filter((key): key is string => !!key);

if (!apiKeys.length) {
  throw new Error("No NaraRouter API key is configured");
}

export const models = apiKeys.map((apiKey, i) =>
  createOpenAICompatible({
    name: `nararouter-${i + 1}`,
    baseURL: "https://router.bynara.id/v1",
    apiKey,
  })("glm-5.3-flash-free"),
);

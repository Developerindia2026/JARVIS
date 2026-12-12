import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

const apiKey1 = process.env.NARAROUTER_API_KEY;
const apiKey2 = process.env.DEVELOPERACCOUTKEY;
const apiKey3 = process.env.THIRD_ACCOUNT;

if (!apiKey1) {
  throw new Error("NARAROUTER_API_KEY is missing");
}

export const firstModel = createOpenAICompatible({
  name: "nararouter-primary",
  baseURL: "https://router.bynara.id/v1",
  apiKey: apiKey1,
})("glm-5.3-flash-free");

export const secondModel = createOpenAICompatible({
  name: "nararouter-secondary",
  baseURL: "https://router.bynara.id/v1",
  apiKey: apiKey2 || "",
})("glm-5.3-flash-free");

export const thirdModel = createOpenAICompatible({
  name: "nararouter-tertiary",
  baseURL: "https://router.bynara.id/v1",
  apiKey: apiKey3 || "",
})("glm-5.3-flash-free");

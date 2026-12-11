import { createOpenAICompatible } from '@ai-sdk/openai-compatible';

export const model = createOpenAICompatible({
  name: 'ollama',
  baseURL: 'http://127.0.0.1:11434/v1',
  apiKey: 'ollama',
})('qwen3.5:4b');

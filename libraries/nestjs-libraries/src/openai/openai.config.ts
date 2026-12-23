// Centralized configuration so the AI agent can point at any OpenAI-compatible
// API (Azure OpenAI, OpenRouter, Groq, vLLM, Ollama, etc.) instead of only api.openai.com.
// Set OPENAI_BASE_URL / OPENAI_MODEL / OPENAI_IMAGE_MODEL to override the defaults below.
export const getOpenAIApiKey = (): string =>
  process.env.OPENAI_API_KEY || 'sk-proj-';

export const getOpenAIBaseUrl = (): string | undefined =>
  process.env.OPENAI_BASE_URL || undefined;

export const getOpenAIModel = (fallback: string): string =>
  process.env.OPENAI_MODEL || fallback;

export const getOpenAIImageModel = (): string =>
  process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2.6-sunburst';

// OpenRouter passes a request on to any company that hosts the model. With
// OPENROUTER_PROVIDERS set, text requests only go to the listed ones.
export const openAIFetch: typeof fetch = async (input, init) => {
  const only = (process.env.OPENROUTER_PROVIDERS || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  if (!only.length || typeof init?.body !== 'string') {
    return fetch(input, init);
  }

  const body = JSON.parse(init.body);
  // the image model is hosted elsewhere, the list would leave it without a host
  if (body.model === getOpenAIImageModel()) {
    return fetch(input, init);
  }

  const headers = new Headers(init.headers);
  headers.delete('content-length');
  return fetch(input, {
    ...init,
    headers,
    body: JSON.stringify({ ...body, provider: { ...body.provider, only } }),
  });
};

export const openAIClientOptions = () => ({
  apiKey: getOpenAIApiKey(),
  baseURL: getOpenAIBaseUrl(),
  fetch: openAIFetch,
});

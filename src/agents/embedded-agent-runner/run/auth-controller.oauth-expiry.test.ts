import "../../auth-profiles/external-auth.test-support.js";
import { beforeEach, expect, it, vi, type Mock } from "vitest";
import { makeProviderModelFixture } from "../../test-helpers/provider-model-fixture.js";

const mocks = vi.hoisted(() => ({
  prepareProviderRuntimeAuth: vi.fn(),
  getApiKeyForModelCore: vi.fn(),
}));
vi.mock("../../../plugins/provider-runtime.js", async () => ({
  ...(await vi.importActual<typeof import("../../../plugins/provider-runtime.js")>(
    "../../../plugins/provider-runtime.js",
  )),
  prepareProviderRuntimeAuth: mocks.prepareProviderRuntimeAuth,
}));
vi.mock("../../model-auth.js", async () => ({
  ...(await vi.importActual<typeof import("../../model-auth.js")>("../../model-auth.js")),
  getApiKeyForModelCore: mocks.getApiKeyForModelCore,
}));

import { createEmbeddedRunAuthController, type EmbeddedRunAuthState } from "./auth-controller.js";

const model = () =>
  makeProviderModelFixture({
    id: "gpt-6.1-sol",
    provider: "openai",
    api: "openai-chatgpt-responses",
    baseUrl: "https://chatgpt.com/backend-api/codex",
    contextWindow: 272_000,
    maxTokens: 128_000,
  });
let state: EmbeddedRunAuthState;
let setRuntimeApiKey: Mock<(provider: string, apiKey: string) => void>;

beforeEach(() => {
  state = {
    models: { runtime: model(), effective: model() },
    apiKeyInfo: null,
    lastProfileId: undefined,
    runtimeAuthState: null,
    runtimeAuthRefreshCancelled: false,
    profileIndex: 0,
    thinkLevel: "medium",
  };
  setRuntimeApiKey = vi.fn();
  mocks.prepareProviderRuntimeAuth.mockReset().mockResolvedValue(undefined);
  mocks.getApiKeyForModelCore.mockReset();
});

function controller() {
  return createEmbeddedRunAuthController({
    config: undefined,
    agentDir: "/tmp/agent",
    workspaceDir: "/tmp/workspace",
    authStore: { version: 1, profiles: {} },
    authStorage: { setRuntimeApiKey },
    profileCandidates: ["openai:device-login"],
    initialThinkLevel: "medium",
    attemptedThinking: new Set(),
    fallbackConfigured: false,
    allowTransientCooldownProbe: false,
    provider: "openai",
    modelId: "gpt-6.1-sol",
    state,
    log: { debug: () => undefined, info: () => undefined, warn: () => undefined },
  });
}

it.each([
  "401 Your authentication token has expired. Please try refreshing it.",
  '401 {"error":{"code":"token_expired","message":"Provided authentication token is expired."}}',
])(
  "force-refreshes a ChatGPT login token rejected before its stored expiry, once: %s",
  async (error) => {
    mocks.getApiKeyForModelCore.mockImplementation(async ({ forceRefresh }) => ({
      apiKey: forceRefresh ? "synthetic-fresh-access" : "synthetic-revoked-access",
      mode: "oauth" as const,
      profileId: "openai:device-login",
      source: "profile",
    }));
    const run = controller();
    await run.initializeAuthProfile();

    await expect(run.maybeRefreshRuntimeAuthForAuthError(error, false)).resolves.toBe(true);
    expect(mocks.getApiKeyForModelCore).toHaveBeenLastCalledWith(
      expect.objectContaining({ forceRefresh: true }),
    );
    expect(setRuntimeApiKey).toHaveBeenLastCalledWith("openai", "synthetic-fresh-access");
    await expect(run.maybeRefreshRuntimeAuthForAuthError(error, true)).resolves.toBe(false);
  },
);

it("does not replay the request when the forced refresh returns the rejected token", async () => {
  mocks.getApiKeyForModelCore.mockResolvedValue({
    apiKey: "synthetic-same-access",
    mode: "oauth" as const,
    profileId: "openai:device-login",
    source: "profile",
  });
  const run = controller();
  await run.initializeAuthProfile();

  await expect(
    run.maybeRefreshRuntimeAuthForAuthError("401 Your authentication token has expired.", false),
  ).resolves.toBe(false);
  expect(mocks.getApiKeyForModelCore).toHaveBeenLastCalledWith(
    expect.objectContaining({ forceRefresh: true }),
  );
});

import assert from 'node:assert/strict';
import {
  AiResponseError,
  buildChatbotPlanningPrompt,
  callOpenAiCompatible,
  normalizeOpenAiEndpoint,
  optimizeDailySchedule,
} from '../src/utils/aiScheduler';

const prefs: any = {
  aiProvider: 'openrouter',
  openRouterApiKey: 'test-key',
  openRouterModel: 'nvidia/nemotron-3.5-super-vl:free',
  currentEnergy: 'medium',
  sensoryState: 'balanced',
  chronotype: 'balanced',
};

const validSchedule = {
  choices: [
    {
      finish_reason: 'stop',
      message: {
        content: JSON.stringify({
          scheduleBlocks: [
            {
              id: 'block-1',
              startTime: '09:00',
              endTime: '09:25',
              title: 'Test task',
              type: 'task',
              energyDemand: 'medium',
              durationMinutes: 25,
            },
          ],
        }),
      },
    },
  ],
};

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

async function runPlanner(
  responses: Array<Response | (() => Response)>,
  extraPrefs: Record<string, unknown> = {},
  entries: any[] = [],
  habits: any[] = []
) {
  const calls: any[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (_url: string, init: any) => {
    calls.push(JSON.parse(init.body));
    const next = responses[Math.min(calls.length - 1, responses.length - 1)];
    return typeof next === 'function' ? next() : next;
  }) as any;
  try {
    const result = await optimizeDailySchedule({
      targetDate: '2026-12-28',
      entries,
      habits,
      focusSessions: [],
      prefs: { ...prefs, ...extraPrefs },
    } as any);
    return { result, calls };
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function expectRateLimit(responses: Array<Response | (() => Response)>, extraPrefs: Record<string, unknown> = {}) {
  try {
    await runPlanner(responses, extraPrefs);
  } catch (err) {
    return err;
  }
  throw new Error('Expected planner to throw');
}

async function main() {
  // Empty JSON object is not a usable schedule. Planner must retry, not accept it.
  {
    const { result, calls } = await runPlanner([
      jsonResponse({ choices: [{ finish_reason: 'stop', message: { content: '{}' } }] }),
      jsonResponse(validSchedule),
    ]);
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0].reasoning, { enabled: false });
    assert.equal(result.plan.scheduleBlocks.length, 1);
  }

  // First reasoning-off retry accepted but still empty: planner must try effort=low next.
  {
    const { result, calls } = await runPlanner(
      [
        jsonResponse({
          choices: [{ finish_reason: 'stop', message: { content: '', reasoning: 'thinking' } }],
        }),
        jsonResponse({
          choices: [{ finish_reason: 'stop', message: { content: '', reasoning: 'still thinking' } }],
        }),
        jsonResponse(validSchedule),
      ],
      { openRouterModel: 'google/gemma-4-26b-a4b-it:free' }
    );
    assert.equal(calls.length, 3);
    assert.equal(calls[0].reasoning, undefined);
    assert.deepEqual(calls[1].reasoning, { enabled: false });
    assert.deepEqual(calls[2].reasoning, { effort: 'low' });
    assert.equal(result.plan.scheduleBlocks.length, 1);
  }

  // Nemotron already starts with reasoning disabled, so do not burn a duplicate retry with the same patch.
  {
    const { result, calls } = await runPlanner([
      jsonResponse({
        choices: [{ finish_reason: 'stop', message: { content: '', reasoning: 'thinking' } }],
      }),
      jsonResponse(validSchedule),
    ]);
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0].reasoning, { enabled: false });
    assert.deepEqual(calls[1].reasoning, { effort: 'low' });
    assert.equal(result.plan.scheduleBlocks.length, 1);
  }

  // 429 with short Retry-After is retried.
  {
    const { result, calls } = await runPlanner([
      jsonResponse({ error: { message: 'rate limited' } }, 429, { 'Retry-After': '0' }),
      jsonResponse(validSchedule),
    ]);
    assert.equal(calls.length, 2);
    assert.equal(result.plan.scheduleBlocks.length, 1);
  }

  // 429 with long Retry-After stops immediately with a clear rate-limit error.
  {
    const err = await expectRateLimit([
      jsonResponse({ error: { message: 'rate limited' } }, 429, { 'Retry-After': '30' }),
    ]);
    assert.ok(err instanceof AiResponseError);
    assert.equal(err.code, 'RATE_LIMIT');
    assert.match(err.message, /OpenRouter rate limit reached \(429\)/);
    assert.match(err.message, /30s/);
  }

  // Completed or migrated entries on the target day must not be scheduled again.
  {
    const entries = [
      { id: 'open-1', date: '2026-12-28', type: 'task', status: 'open', content: 'Open task', energyCost: 'medium', createdAt: 0 },
      { id: 'done-1', date: '2026-12-28', type: 'task', status: 'completed', content: 'Finished task', energyCost: 'medium', createdAt: 0 },
      { id: 'moved-1', date: '2026-12-28', type: 'task', status: 'migrated', content: 'Migrated task', energyCost: 'medium', createdAt: 0 },
    ];
    const { calls } = await runPlanner([jsonResponse(validSchedule)], {}, entries);
    const promptPayload = calls[0].messages[1].content;
    assert.match(promptPayload, /Open task/);
    assert.doesNotMatch(promptPayload, /Finished task|Migrated task/);

    const prompt = buildChatbotPlanningPrompt({
      targetDate: '2026-12-28',
      entries,
      habits: [],
      focusSessions: [],
      prefs,
    } as any, 'en');
    assert.match(prompt, /Open task/);
    assert.doesNotMatch(prompt, /Finished task|Migrated task/);
  }

  // Habits already completed on the target day (or archived) must not be scheduled again.
  {
    const testHabits = [
      {
        id: 'habit-open',
        title: 'Pending habit',
        timeBucket: 'morning',
        energyCost: 'low',
        createdAt: '2026-12-01',
        completedDates: ['2026-12-27'],
        totalCompletions: 1,
      },
      {
        id: 'habit-done',
        title: 'Completed habit',
        timeBucket: 'morning',
        energyCost: 'low',
        createdAt: '2026-12-01',
        completedDates: ['2026-12-28'],
        totalCompletions: 1,
      },
      {
        id: 'habit-archived',
        title: 'Archived habit',
        timeBucket: 'evening',
        energyCost: 'low',
        isArchived: true,
        createdAt: '2026-12-01',
        completedDates: [],
        totalCompletions: 0,
      },
    ];
    const { calls } = await runPlanner([jsonResponse(validSchedule)], {}, [], testHabits);
    const promptPayload = calls[0].messages[1].content;
    assert.match(promptPayload, /Pending habit/);
    assert.doesNotMatch(promptPayload, /Completed habit|Archived habit/);

    const prompt = buildChatbotPlanningPrompt({
      targetDate: '2026-12-28',
      entries: [],
      habits: testHabits,
      focusSessions: [],
      prefs,
    } as any, 'en');
    assert.match(prompt, /Pending habit/);
    assert.doesNotMatch(prompt, /Completed habit|Archived habit/);
  }

  // OpenRouter endpoint normalization avoids www redirect and strips api-version.
  assert.equal(
    normalizeOpenAiEndpoint('https://www.openrouter.ai/api/v1', '2024-02-15-preview'),
    'https://openrouter.ai/api/v1/chat/completions'
  );
  assert.equal(
    normalizeOpenAiEndpoint('https://openrouter.ai/api', '2024-02-15-preview'),
    'https://openrouter.ai/api/v1/chat/completions'
  );
  assert.equal(
    normalizeOpenAiEndpoint('https://example.openai.azure.com/openai/deployments/test', '2024-02-15-preview'),
    'https://example.openai.azure.com/openai/deployments/test/chat/completions?api-version=2024-02-15-preview'
  );

  // OpenRouter must always send Authorization: Bearer (never Azure api-key) even if apiVersion is passed.
  {
    const requests: Array<{ url: string; headers: Record<string, string> }> = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string, init: any) => {
      requests.push({ url, headers: init.headers });
      return jsonResponse({ choices: [{ finish_reason: 'stop', message: { content: 'OK' } }] });
    }) as any;
    try {
      await callOpenAiCompatible({
        baseUrl: 'https://www.openrouter.ai/api/v1',
        apiKey: 'Bearer sk-or-v1-test-123',
        model: 'nvidia/nemotron-3.5-super-vl:free',
        apiVersion: '2024-02-15-preview',
        userPrompt: 'ping',
      });
      await callOpenAiCompatible({
        baseUrl: 'https://example.openai.azure.com/openai/deployments/gpt',
        apiKey: 'azure-key-456',
        model: 'gpt',
        apiVersion: '2024-02-15-preview',
        userPrompt: 'ping',
      });
      await assert.rejects(
        () =>
          callOpenAiCompatible({
            baseUrl: 'https://openrouter.ai/api/v1',
            apiKey: '   ',
            model: 'nvidia/nemotron-3.5-super-vl:free',
            userPrompt: 'ping',
          }),
        /No OpenRouter API key/
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
    assert.equal(requests.length, 2);
    assert.equal(requests[0].url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(requests[0].headers['Authorization'], 'Bearer sk-or-v1-test-123');
    assert.equal(requests[0].headers['api-key'], undefined);
    assert.equal(requests[1].headers['api-key'], 'azure-key-456');
    assert.equal(requests[1].headers['Authorization'], undefined);
  }

  console.log('AI planner checks passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

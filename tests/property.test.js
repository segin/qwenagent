const { chatCompletionsHandler, getModelsHandler, getModelByIdHandler, healthCheckHandler } = require('../src/server');

describe('Property Tests', () => {
  /**
   * Property: All valid chat completion responses must include required OpenAI fields
   * For all valid message arrays, the response must contain:
   * - id (string)
   * - object (must be 'chat.completion')
   * - created (numeric timestamp)
   * - model (string)
   * - choices (non-empty array)
   * - usage (object with token counts)
   */
  test('property: valid responses contain all required fields', () => {
    const validInputs = [
      { messages: [{ role: 'user', content: 'a' }] },
      { messages: [{ role: 'user', content: 'short message' }] },
      { messages: [{ role: 'user', content: 'a'.repeat(100) }] },
      { messages: [{ role: 'system', content: 'system prompt' }, { role: 'user', content: 'user message' }] },
      { messages: [{ role: 'assistant', content: 'assistant said hi' }] },
    ];

    validInputs.forEach(input => {
      const req = { body: { ...input, stream: false } };
      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
        set: jest.fn().mockReturnThis(),
        write: jest.fn(),
        end: jest.fn(),
      };

      chatCompletionsHandler(req, res);

      const response = res.json.mock.calls[0][0];
      expect(response).toHaveProperty('id');
      expect(typeof response.id).toBe('string');
      expect(response.id).toMatch(/^chatcmf-/);

      expect(response.object).toBe('chat.completion');

      expect(typeof response.created).toBe('number');
      expect(response.created).toBeGreaterThan(0);

      expect(typeof response.model).toBe('string');

      expect(Array.isArray(response.choices)).toBe(true);
      expect(response.choices.length).toBeGreaterThan(0);

      expect(response.choices[0].message.role).toBe('assistant');
      expect(typeof response.choices[0].message.content).toBe('string');
      expect(response.choices[0].finish_reason).toBe('stop');

      expect(response.usage).toBeDefined();
      expect(typeof response.usage.prompt_tokens).toBe('number');
      expect(typeof response.usage.completion_tokens).toBe('number');
      expect(typeof response.usage.total_tokens).toBe('number');
      expect(response.usage.total_tokens).toBe(
        response.usage.prompt_tokens + response.usage.completion_tokens
      );
    });
  });

  /**
   * Property: All error responses must include an error object with message, type, and code
   */
  test('property: error responses contain structured error info', () => {
    const invalidInputs = [
      { messages: undefined },
      { messages: null },
      { messages: 'string' },
      { messages: 123 },
      { messages: { not: 'array' } },
    ];

    invalidInputs.forEach(input => {
      const req = { body: { ...input } };
      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };

      chatCompletionsHandler(req, res);

      const error = res.json.mock.calls[0][0];
      expect(error.error).toBeDefined();
      expect(typeof error.error.message).toBe('string');
      expect(error.error.message).not.toBe('');
      expect(typeof error.error.type).toBe('string');
      expect(error.error.type).not.toBe('');
   // param is a string identifying the problematic field
    expect(typeof error.error.param).toBe('string');
    expect(error.error.param).not.toBe('');
    expect(error.error.code).toBeNull();
    });
  });

  /**
   * Property: Models endpoint returns consistent model data structure
   */
  test('property: model responses have consistent structure', () => {
    const modelIds = ['demo-model-1'];

    modelIds.forEach(id => {
      const req = { params: { id } };
      const res = {
        json: jest.fn(),
        status: jest.fn().mockReturnThis(),
      };

      getModelByIdHandler(req, res);

      const response = res.json.mock.calls[0][0];
      expect(response.id).toBe(id);
      expect(response.object).toBe('model');
      expect(typeof response.owned_by).toBe('string');
      expect(typeof response.created).toBe('number');
      expect(response.type).toBe('chat');
    });
  });

  /**
   * Property: Health endpoint always returns uptime >= 0
   */
  test('property: health response has valid uptime', () => {
    const req = {};
    const res = {
      json: jest.fn(),
      status: jest.fn().mockReturnThis(),
    };

    healthCheckHandler(req, res);

    const response = res.json.mock.calls[0][0];
    expect(response.status).toBe('ok');
    expect(typeof response.uptime).toBe('number');
    expect(response.uptime).toBeGreaterThanOrEqual(0);
  });
});

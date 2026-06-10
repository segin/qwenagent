const axios = require('axios');
const { chatCompletionsHandler, getModelsHandler, getModelByIdHandler, healthCheckHandler } = require('../src/server');

jest.mock('axios');

describe('Property Tests', () => {
  beforeEach(() => {
    const mockClient = {
      get: jest.fn().mockResolvedValue({ data: { data: [] } }),
      post: jest.fn().mockResolvedValue({ data: { choices: [{ message: { content: 'test' } }] } }),
    };
    axios.create.mockReturnValue(mockClient);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  /**
   * Property: Valid chat completion requests are processed by the provider
   */
  test('property: valid requests call the provider API', async () => {
    const validInputs = [
      { messages: [{ role: 'user', content: 'a' }] },
      { messages: [{ role: 'user', content: 'short message' }] },
      { messages: [{ role: 'user', content: 'a'.repeat(100) }] },
    ];

    for (const input of validInputs) {
      const req = { body: { ...input, stream: false } };
      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
        set: jest.fn().mockReturnThis(),
        write: jest.fn(),
        end: jest.fn(),
      };

      await chatCompletionsHandler(req, res);

      expect(axios.create).toHaveBeenCalled();
    }
  });

  /**
   * Property: All error responses must include structured error info
   */
  test('property: error responses contain structured error info', async () => {
    const invalidInputs = [
      { messages: undefined },
      { messages: null },
      { messages: 'string' },
      { messages: 123 },
      { messages: { not: 'array' } },
    ];

    for (const input of invalidInputs) {
      const req = { body: { ...input } };
      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };

      await chatCompletionsHandler(req, res);

      const error = res.json.mock.calls[0][0];
      expect(error.error).toBeDefined();
      expect(typeof error.error.message).toBe('string');
      expect(error.error.message).not.toBe('');
      expect(typeof error.error.type).toBe('string');
      expect(error.error.type).not.toBe('');
      expect(typeof error.error.param).toBe('string');
      expect(error.error.param).not.toBe('');
      expect(error.error.code).toBeNull();
    }
  });

  /**
   * Property: Health endpoint always returns valid config info
   */
  test('property: health response has valid config structure', () => {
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
    expect(typeof response.provider).toBe('string');
    expect(response.provider).not.toBe('');
    expect(typeof response.configured).toBe('boolean');
    expect(typeof response.timestamp).toBe('string');
    expect(response.timestamp).not.toBe('');
  });
});

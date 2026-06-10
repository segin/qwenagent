const axios = require('axios');
const { createApp, chatCompletionsHandler, getModelsHandler, getModelByIdHandler, healthCheckHandler } = require('../src/server');

jest.mock('axios');

describe('Server Unit Tests', () => {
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

  describe('Request Validation', () => {
    test('returns 400 when messages is missing', () => {
      const req = { body: {} };
      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };

      chatCompletionsHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalled();
      const error = res.json.mock.calls[0][0];
      expect(error.error.message).toContain('messages');
      expect(error.error.type).toBe('invalid_request_error');
    });

    test('returns 400 when messages is not an array', () => {
      const req = { body: { messages: 'not an array' } };
      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };

      chatCompletionsHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
    });

    test('returns response for valid request', async () => {
      const req = {
        body: {
          messages: [{ role: 'user', content: 'Hello' }],
          stream: false,
        },
      };
      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
        set: jest.fn().mockReturnThis(),
        write: jest.fn(),
        end: jest.fn(),
      };

      await chatCompletionsHandler(req, res);

      expect(res.json).toHaveBeenCalled();
    });
  });

  describe('Models Endpoint', () => {
    test('GET /v1/models calls provider and returns models', () => {
      const req = { params: {} };
      const res = {
        json: jest.fn(),
        status: jest.fn().mockReturnThis(),
      };

      getModelsHandler(req, res);

      expect(axios.create).toHaveBeenCalled();
    });

    test('GET /v1/models/:id returns model for configured provider', async () => {
      const req = { params: { id: 'qwen3.6-35b-a3b' } };
      const res = {
        json: jest.fn(),
        status: jest.fn().mockReturnThis(),
      };

      await getModelByIdHandler(req, res);

      expect(res.json).toHaveBeenCalled();
    });
  });

  describe('Health Endpoint', () => {
    test('GET /health returns status with config info', () => {
      const req = {};
      const res = {
        json: jest.fn(),
        status: jest.fn().mockReturnThis(),
      };

      healthCheckHandler(req, res);

      expect(res.json).toHaveBeenCalled();
      const response = res.json.mock.calls[0][0];
      expect(response.status).toBe('ok');
      expect(response.provider).toBe('openai');
      expect(response.uptime).toBeGreaterThanOrEqual(0);
    });
  });
});

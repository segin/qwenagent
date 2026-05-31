const { chatCompletionsHandler, getModelsHandler, getModelByIdHandler, healthCheckHandler } = require('../src/server');

describe('Server Unit Tests', () => {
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

    test('returns 200 for valid request without stream', () => {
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

      chatCompletionsHandler(req, res);

      expect(res.json).toHaveBeenCalled();
      const response = res.json.mock.calls[0][0];
      expect(response.id).toBeDefined();
      expect(response.object).toBe('chat.completion');
      expect(response.choices).toHaveLength(1);
      expect(response.choices[0].message.role).toBe('assistant');
      expect(response.choices[0].finish_reason).toBe('stop');
      expect(response.usage).toBeDefined();
      expect(response.usage.total_tokens).toBeGreaterThan(0);
    });
  });

  describe('Models Endpoint', () => {
    test('GET /v1/models returns model list', () => {
      const req = { params: {} };
      const res = {
        json: jest.fn(),
        status: jest.fn().mockReturnThis(),
      };

      getModelsHandler(req, res);

      expect(res.json).toHaveBeenCalled();
      const response = res.json.mock.calls[0][0];
      expect(response.data).toHaveLength(1);
      expect(response.data[0].id).toBe('demo-model-1');
    });

    test('GET /v1/models/:id returns specific model', () => {
      const req = { params: { id: 'demo-model-1' } };
      const res = {
        json: jest.fn(),
        status: jest.fn().mockReturnThis(),
      };

      getModelByIdHandler(req, res);

      expect(res.json).toHaveBeenCalled();
      const response = res.json.mock.calls[0][0];
      expect(response.id).toBe('demo-model-1');
      expect(response.type).toBe('chat');
    });

    test('GET /v1/models/:id returns 404 for unknown model', () => {
      const req = { params: { id: 'unknown-model' } };
      const res = {
        json: jest.fn(),
        status: jest.fn().mockReturnThis(),
      };

      getModelByIdHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalled();
      const error = res.json.mock.calls[0][0];
      expect(error.error.message).toContain('not found');
    });
  });

  describe('Health Endpoint', () => {
    test('GET /health returns status ok', () => {
      const req = {};
      const res = {
        json: jest.fn(),
        status: jest.fn().mockReturnThis(),
      };

      healthCheckHandler(req, res);

      expect(res.json).toHaveBeenCalled();
      const response = res.json.mock.calls[0][0];
      expect(response.status).toBe('ok');
      expect(response.uptime).toBeGreaterThanOrEqual(0);
    });
  });
});

const request = require('supertest');
const { createApp } = require('../src/server');

const app = createApp();

describe('Integration Tests', () => {
  beforeAll(() => {
    // The app is created and ready for supertest
  });

  describe('POST /v1/chat/completions', () => {
    test('returns 200 with valid non-streaming request', async () => {
      const res = await request(app)
        .post('/v1/chat/completions')
        .send({
          messages: [{ role: 'user', content: 'Hello' }],
          stream: false,
        });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('id');
      expect(res.body).toHaveProperty('object', 'chat.completion');
      expect(res.body).toHaveProperty('choices');
      expect(Array.isArray(res.body.choices)).toBe(true);
      expect(res.body.choices.length).toBeGreaterThan(0);
      expect(res.body.choices[0].message.role).toBe('assistant');
      expect(res.body.choices[0].finish_reason).toBe('stop');
      expect(res.body).toHaveProperty('usage');
      expect(typeof res.body.usage.prompt_tokens).toBe('number');
      expect(typeof res.body.usage.completion_tokens).toBe('number');
      expect(typeof res.body.usage.total_tokens).toBe('number');
    });

    test('returns 200 with streaming request', async () => {
      const res = await request(app)
        .post('/v1/chat/completions')
        .send({
          messages: [{ role: 'user', content: 'Stream me' }],
          stream: true,
        });

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/text\/event-stream/);
      expect(res.text).toContain('data:');
      expect(res.text).toContain('[DONE]');

      // Verify SSE format: each data line should be a JSON object
      const dataLines = res.text.split('\n').filter(line => line.startsWith('data:'));
      expect(dataLines.length).toBeGreaterThan(0);

      dataLines.forEach(line => {
        const jsonStr = line.slice(6);
        if (jsonStr === '[DONE]') return;
        const parsed = JSON.parse(jsonStr);
        expect(parsed).toHaveProperty('choices');
        expect(parsed).toHaveProperty('id');
        expect(parsed).toHaveProperty('created');
        expect(parsed).toHaveProperty('model');
      });
    });

    test('returns 400 when messages are missing', async () => {
      const res = await request(app)
        .post('/v1/chat/completions')
        .send({});

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty('error');
      expect(res.body.error).toHaveProperty('message');
      expect(res.body.error).toHaveProperty('type', 'invalid_request_error');
    });

    test('returns 400 when messages is not an array', async () => {
      const res = await request(app)
        .post('/v1/chat/completions')
        .send({ messages: 'not an array' });

      expect(res.status).toBe(400);
      expect(res.body.error.type).toBe('invalid_request_error');
    });

    test('streaming response has correct SSE headers', async () => {
      const res = await request(app)
        .post('/v1/chat/completions')
        .send({
          messages: [{ role: 'user', content: 'test' }],
          stream: true,
        });

      expect(res.headers['cache-control']).toBe('no-cache');
      expect(res.headers.connection).toBe('keep-alive');
    });

    test('streaming response body starts with header chunk', async () => {
      const res = await request(app)
        .post('/v1/chat/completions')
        .send({
          messages: [{ role: 'user', content: 'header test' }],
          stream: true,
        });

      const firstLine = res.text.split('\n')[0];
      expect(firstLine).toMatch(/^data:/);

      const jsonStr = firstLine.slice(6);
      const parsed = JSON.parse(jsonStr);
      expect(parsed.choices).toBeInstanceOf(Array);
    });
  });

  describe('GET /v1/models', () => {
    test('returns model list', async () => {
      const res = await request(app).get('/v1/models');

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('data');
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
    });

    test('each model has required fields', async () => {
      const res = await request(app).get('/v1/models');

      res.body.data.forEach(model => {
        expect(model).toHaveProperty('id');
        expect(model).toHaveProperty('object', 'model');
        expect(model).toHaveProperty('owned_by');
        expect(model).toHaveProperty('created');
        expect(model).toHaveProperty('type');
      });
    });
  });

  describe('GET /v1/models/:id', () => {
    test('returns model for existing id', async () => {
      const res = await request(app).get('/v1/models/demo-model-1');

      expect(res.status).toBe(200);
      expect(res.body.id).toBe('demo-model-1');
      expect(res.body.type).toBe('chat');
    });

    test('returns 404 for non-existing model', async () => {
      const res = await request(app).get('/v1/models/nonexistent-model');

      expect(res.status).toBe(404);
      expect(res.body.error).toHaveProperty('message');
      expect(res.body.error.code).toBe('model_not_found');
    });
  });

  describe('GET /health', () => {
    test('returns 200 with health status', async () => {
      const res = await request(app).get('/health');

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
      expect(typeof res.body.uptime).toBe('number');
      expect(res.body.uptime).toBeGreaterThanOrEqual(0);
    });
  });
});

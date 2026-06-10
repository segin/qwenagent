const request = require('supertest');
const { createApp } = require('../src/server');

const app = createApp();

describe('Integration Tests', () => {
  describe('POST /v1/chat/completions', () => {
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
  });

  describe('GET /health', () => {
    test('returns 200 with health status', async () => {
      const res = await request(app).get('/health');

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
      expect(typeof res.body.uptime).toBe('number');
      expect(res.body.uptime).toBeGreaterThanOrEqual(0);
      expect(typeof res.body.provider).toBe('string');
      expect(typeof res.body.configured).toBe('boolean');
      expect(typeof res.body.timestamp).toBe('string');
    });
  });
});

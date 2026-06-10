const axios = require('axios');

jest.mock('axios', () => {
  const mockClient = {
    post: jest.fn(),
    get: jest.fn(),
  };
  return {
    create: jest.fn(() => mockClient),
    post: mockClient.post,
    get: mockClient.get,
  };
});

const request = require('supertest');
const { createApp } = require('../src/server');

// Shared mock SSE response that simulates what a real provider would return
function mockSseResponse(chunks = ['Hello', ' ', 'world']) {
  return chunks
    .map(c => {
      const payload = {
        id: 'chatcmf-123',
        object: 'chat.completion.chunk',
        created: Math.floor(Date.now() / 1000),
        model: 'test-model',
        choices: [{ index: 0, delta: { content: c }, finish_reason: null }],
      };
      return `data: ${JSON.stringify(payload)}`;
    })
    .join('\n') + '\n\ndata: [DONE]\n';
}

// Non-streaming mock response
function mockNonStreamingResponse(text = 'Hello world') {
  return {
    id: 'chatcmf-123',
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: 'test-model',
    choices: [
      {
        index: 0,
        message: { role: 'assistant', content: text, refusal: null },
        finish_reason: 'stop',
      },
    ],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  };
}

describe('SSE Streaming Integration', () => {
  const app = createApp();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Streaming endpoint', () => {
    test('returns SSE content-type header', async () => {
      axios.create().post.mockResolvedValue({
        data: mockSseResponse(['Hello']),
      });

      const res = await request(app)
        .post('/v1/chat/completions')
        .send({
          messages: [{ role: 'user', content: 'test' }],
          stream: true,
          model: 'test-model',
        })
        .set('Authorization', 'Bearer test-key');

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/text\/event-stream/);
      expect(res.headers['cache-control']).toBe('no-cache');
      expect(res.headers['connection']).toBe('keep-alive');
    });

    test('streaming response contains valid SSE protocol format', async () => {
      axios.create().post.mockResolvedValue({
        data: mockSseResponse(['A', 'B', 'C']),
      });

      const res = await request(app)
        .post('/v1/chat/completions')
        .send({
          messages: [{ role: 'user', content: 'test' }],
          stream: true,
          model: 'test-model',
        })
        .set('Authorization', 'Bearer test-key');

      const body = res.text;

      // Verify SSE protocol: each data line must start with "data: "
      const lines = body.split('\n').filter(l => l.trim());
      const dataLines = lines.filter(l => l.startsWith('data: ') && !l.includes('[DONE]'));
      const doneLine = lines.find(l => l.includes('[DONE]'));

      expect(dataLines.length).toBe(3);
      expect(doneLine).toBeDefined();

      // Verify each SSE data line is valid JSON (except [DONE])
      for (const line of dataLines) {
        const jsonStr = line.slice(6);
        expect(() => JSON.parse(jsonStr)).not.toThrow();
        const parsed = JSON.parse(jsonStr);
        expect(parsed).toHaveProperty('choices');
        expect(Array.isArray(parsed.choices)).toBe(true);
        expect(parsed.choices[0]).toHaveProperty('delta');
      }

      // Verify [DONE] is sent as the final event
      const doneIndex = lines.indexOf(doneLine);
      expect(doneIndex).toBe(lines.length - 1);
    });

    test('streaming response preserves token order from provider', async () => {
      axios.create().post.mockResolvedValue({
        data: mockSseResponse(['foo', 'bar', 'baz']),
      });

      const res = await request(app)
        .post('/v1/chat/completions')
        .send({
          messages: [{ role: 'user', content: 'test' }],
          stream: true,
          model: 'test-model',
        })
        .set('Authorization', 'Bearer test-key');

      const body = res.text;
      const lines = body.split('\n').filter(l => l.trim());
      const dataLines = lines.filter(l => l.startsWith('data: ') && !l.includes('[DONE]'));

      // Extract content tokens in order
      const tokens = dataLines.map(line => {
        const parsed = JSON.parse(line.slice(6));
        return parsed.choices[0].delta.content;
      });

      expect(tokens).toEqual(['foo', 'bar', 'baz']);
    });

    test('streaming sends [DONE] even if provider data has no [DONE] marker', async () => {
      const providerWithoutDone = 'data: {"id":"x","choices":[{"delta":{"content":"hi"}}]}';

      axios.create().post.mockResolvedValue({
        data: providerWithoutDone,
      });

      const res = await request(app)
        .post('/v1/chat/completions')
        .send({
          messages: [{ role: 'user', content: 'test' }],
          stream: true,
          model: 'test-model',
        })
        .set('Authorization', 'Bearer test-key');

      const body = res.text;
      expect(body).toContain('[DONE]');
    });

    test('streaming calls the provider API once with correct params', async () => {
      axios.create().post.mockResolvedValue({
        data: mockSseResponse(['x']),
      });

      await request(app)
        .post('/v1/chat/completions')
        .send({
          messages: [{ role: 'user', content: 'send this' }],
          stream: true,
          model: 'custom-model',
          temperature: 0.5,
        })
        .set('Authorization', 'Bearer test-key');

      expect(axios.create().post).toHaveBeenCalledTimes(1);
      const callArgs = axios.create().post.mock.calls[0];
      expect(callArgs[0]).toBe('/chat/completions');
      expect(callArgs[1]).toHaveProperty('messages');
      expect(callArgs[1].messages[0].content).toBe('send this');
      expect(callArgs[1]).toHaveProperty('model', 'custom-model');
    });
  });

  describe('Non-streaming endpoint', () => {
    test('returns JSON with OpenAI-compatible structure', async () => {
      axios.create().post.mockResolvedValue({
        data: mockNonStreamingResponse('Hello'),
      });

      const res = await request(app)
        .post('/v1/chat/completions')
        .send({
          messages: [{ role: 'user', content: 'test' }],
          stream: false,
          model: 'test-model',
        })
        .set('Authorization', 'Bearer test-key');

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/json/);
      expect(res.body).toHaveProperty('id');
      expect(res.body).toHaveProperty('choices');
      expect(res.body.choices[0]).toHaveProperty('message');
      expect(res.body.choices[0].message.content).toBe('Hello');
      expect(res.body).toHaveProperty('usage');
    });

    test('non-streaming content-type is application/json', async () => {
      axios.create().post.mockResolvedValue({
        data: mockNonStreamingResponse('test'),
      });

      const res = await request(app)
        .post('/v1/chat/completions')
        .send({
          messages: [{ role: 'user', content: 'test' }],
          stream: false,
          model: 'test-model',
        })
        .set('Authorization', 'Bearer test-key');

      expect(res.headers['content-type']).toMatch(/application\/json/);
    });
  });

  describe('Streaming vs non-streaming: different protocols for different modes', () => {
    test('stream=true returns text/event-stream, stream=false returns application/json', async () => {
      axios.create().post.mockResolvedValue({
        data: mockSseResponse(['x']),
      });

      const streamRes = await request(app)
        .post('/v1/chat/completions')
        .send({
          messages: [{ role: 'user', content: 'test' }],
          stream: true,
          model: 'test-model',
        })
        .set('Authorization', 'Bearer test-key');

      axios.create().post.mockResolvedValue({
        data: mockNonStreamingResponse('x'),
      });

      const nonStreamRes = await request(app)
        .post('/v1/chat/completions')
        .send({
          messages: [{ role: 'user', content: 'test' }],
          stream: false,
          model: 'test-model',
        })
        .set('Authorization', 'Bearer test-key');

      expect(streamRes.headers['content-type']).toMatch(/text\/event-stream/);
      expect(nonStreamRes.headers['content-type']).toMatch(/application\/json/);
    });
  });

  describe('Error propagation', () => {
    test('provider 500 error is forwarded to client', async () => {
      axios.create().post.mockRejectedValue({
        response: { status: 500, data: { error: { message: 'provider down' } } },
      });

      const res = await request(app)
        .post('/v1/chat/completions')
        .send({
          messages: [{ role: 'user', content: 'test' }],
          stream: true,
          model: 'test-model',
        })
        .set('Authorization', 'Bearer test-key');

      expect(res.status).toBe(500);
      expect(res.body.error.message).toBe('provider down');
    });
  });
});

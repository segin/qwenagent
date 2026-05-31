#!/usr/bin/env node

const express = require('express');
const cors = require('cors');

// Simulated AI responses for demo purposes
const demoResponses = [
  'Hello! How can I help you today?',
  "That's a great question. Let me think about it...",
  'Based on my analysis, here are some key points to consider.',
  "I'd be happy to assist you with that.",
];

// Route handlers exported for testing
function chatCompletionsHandler(req, res) {
  const { messages, stream = false, model = 'demo-model-1' } = req.body;

  // Validate request
  if (!messages || !Array.isArray(messages)) {
    res.status(400).json({
      error: {
        message: 'Invalid or missing required parameter: messages',
        type: 'invalid_request_error',
        param: 'messages',
        code: null,
      },
    });
    return;
  }

  const response = demoResponses[Math.floor(Math.random() * demoResponses.length)];

  if (stream) {
    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const header = JSON.stringify({
      id: `chatcmf-${Date.now()}`,
      object: 'chat.completion.chunk',
      created: Math.floor(Date.now() / 1000),
      model,
      system_fingerprint: `fp_${Date.now()}`,
      choices: [],
    });

    res.write(`data: ${header}\n\n`);

    const chunks = [];
    for (let i = 0; i < response.length; i++) {
      chunks.push(response.slice(0, i + 1));
    }

    let currentChunk = 0;
    const streamInterval = setInterval(() => {
      if (currentChunk >= chunks.length) {
        clearInterval(streamInterval);
        res.write('data: [DONE]\n\n');
        res.end();
        return;
      }

      const chunkText = chunks[currentChunk];
      const data = JSON.stringify({
        choices: [
          {
            delta: {
              content: chunkText.slice(currentChunk === 0 ? 0 : currentChunk, currentChunk + 1) || '',
            },
            index: 0,
            finish_reason: currentChunk === chunks.length - 1 ? 'stop' : null,
          },
        ],
        id: `chatcmf-${Date.now()}`,
        object: 'chat.completion.chunk',
        created: Math.floor(Date.now() / 1000),
        model: 'demo-model-1',
        system_fingerprint: `fp_${Date.now()}`,
        usage: null,
      });

      res.write(`data: ${data}\n\n`);
      currentChunk++;
    }, 50);
  } else {
    res.json({
      id: `chatcmf-${Date.now()}`,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model,
      system_fingerprint: `fp_${Date.now()}`,
      choices: [
        {
          index: 0,
          message: {
            role: 'assistant',
            content: response,
            refusal: null,
          },
          finish_reason: 'stop',
        },
      ],
      usage: {
        prompt_tokens: messages.reduce((sum, m) => sum + m.content.length, 0),
        completion_tokens: response.length,
        total_tokens: messages.reduce((sum, m) => sum + m.content.length, 0) + response.length,
      },
    });
  }
}

function getModelsHandler(req, res) {
  res.json({
    data: [
      {
        id: 'demo-model-1',
        object: 'model',
        owned_by: 'demo',
        created: Math.floor(Date.now() / 1000),
        permission: [],
        type: 'chat',
      },
    ],
  });
}

function getModelByIdHandler(req, res) {
  const { id } = req.params;
  if (id === 'demo-model-1') {
    res.json({
      id,
      object: 'model',
      owned_by: 'demo',
      created: Math.floor(Date.now() / 1000),
      permission: [],
      type: 'chat',
    });
  } else {
    res.status(404).json({
      error: {
        message: `Model '${id}' not found`,
        type: 'model_not_found',
        param: null,
        code: 'model_not_found',
      },
    });
  }
}

function healthCheckHandler(req, res) {
  res.json({ status: 'ok', uptime: process.uptime() });
}

function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json());
  app.use(express.static('public'));

  app.post('/v1/chat/completions', chatCompletionsHandler);
  app.get('/v1/models', getModelsHandler);
  app.get('/v1/models/:id', getModelByIdHandler);
  app.get('/health', healthCheckHandler);

  return app;
}

const app = createApp();

const PORT = process.env.PORT || 3000;

// Only start server if this is the main module
if (require.main === require(__filename)) {
  const server = app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  // Graceful shutdown
  process.on('SIGTERM', () => {
    console.log('Received SIGTERM, shutting down gracefully...');
    server.close(() => process.exit(0));
  });

  process.on('SIGINT', () => {
    console.log('Received SIGINT, shutting down gracefully...');
    server.close(() => process.exit(0));
  });
}

module.exports = { createApp, chatCompletionsHandler, getModelsHandler, getModelByIdHandler, healthCheckHandler };

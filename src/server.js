#!/usr/bin/env node

const express = require('express');
const cors = require('cors');
const axios = require('axios');
const config = require('./config');

// HTTP logger for debugging
function logRequest(req, res) {
  const timestamp = new Date().toISOString();
  const { method, url, query, body } = req;
  console.log(`[${timestamp}] REQUEST ${method} ${url}`);
  console.log(`  Query: ${JSON.stringify(query || {})}`);
  console.log(`  Body: ${JSON.stringify(body || {})}`);
  if (!config.logging.enabled) return;
  const originalEnd = res.end;
  res.end = function(...args) {
    const status = res.statusCode || res.status || res._status || 200;
    console.log(`  Response: ${status}`);
    return originalEnd.apply(this, args);
  };
}

// Logger utility for verbose debugging
const Logger = {
  log(prefix, ...args) {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] ${prefix}`, ...args);
  },
  error(prefix, ...args) {
    const timestamp = new Date().toISOString();
    console.error(`[${timestamp}] ERROR ${prefix}`, ...args);
  },
  request(prefix, ...args) {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] REQ ${prefix}`, ...args);
  },
  response(prefix, ...args) {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] RES ${prefix}`, ...args);
  },
};

// Create axios instance for API provider
function createApiClient() {
  const providerConfig = config.providerConfig[config.provider.type] || config.providerConfig.custom;

  return axios.create({
    baseURL: config.provider.baseUrl,
    timeout: 10000,
    headers: {
      [providerConfig.apiKeyHeader]: providerConfig.apiKeyPrefix + config.provider.apiKey,
      'Content-Type': 'application/json',
    },
  });
}

// Transform Anthropic response to OpenAI-compatible format
function transformAnthropicToOpenAI(response, stream = true) {
  const { data } = response;

  if (stream) {
    // Anthropic streaming uses different format, need to transform
    return {
      choices: [
        {
          delta: {
            content: data.content?.[0]?.text || '',
          },
          index: 0,
          finish_reason: data.stop_reason === null ? null : 'stop',
        },
      ],
      id: `chatcmf-${Date.now()}`,
      object: 'chat.completion.chunk',
      created: Math.floor(Date.now() / 1000),
      model: data.model || config.provider.model,
      system_fingerprint: `fp_${Date.now()}`,
      usage: null,
    };
  } else {
    return {
      id: `chatcmf-${Date.now()}`,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model: data.model || config.provider.model,
      system_fingerprint: `fp_${Date.now()}`,
      choices: [
        {
          index: 0,
          message: {
            role: 'assistant',
            content: data.content?.[0]?.text || '',
            refusal: null,
          },
          finish_reason: data.stop_reason === null ? null : 'stop',
        },
      ],
      usage: {
        prompt_tokens: data.usage?.input_tokens || 0,
        completion_tokens: data.usage?.output_tokens || 0,
        total_tokens: (data.usage?.input_tokens || 0) + (data.usage?.output_tokens || 0),
      },
    };
  }
}

// Route handlers for testing
async function chatCompletionsHandler(req, res) {
  const startTime = Date.now();
  Logger.log('[handler] chatCompletionsHandler', {
    method: req.method,
    url: req.url,
    body: req.body,
  });

  if (!req.body || !req.body.messages) {
    Logger.log('[handler] Missing body or messages, request:', { hasBody: !!req.body, hasMessages: req.body && !!req.body.messages, body: req.body });
  }

  try {
    const { messages, stream = false, model } = req.body;
    Logger.log('[handler] Extracted params', { messagesCount: Array.isArray(messages) ? messages.length : 'N/A', stream, model });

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

    // Check for API key
    if (!config.provider.apiKey) {
      Logger.error('[handler] No API key configured');
      res.status(401).json({
        error: {
          message: 'No API key configured. Set API_KEY in .env or apiKey in config.json',
          type: 'unauthorized_error',
          param: null,
          code: 'unauthorized',
        },
      });
      Logger.response('[handler] 401 Unauthorized', `${Date.now() - startTime}ms`);
      return;
    }
    Logger.log('[handler] API key configured', { apiKey: config.provider.apiKey ? `${config.provider.apiKey.substring(0, 3)}***` : 'none' });

    const apiClient = createApiClient();

    // Build provider-specific request
    let requestBody = { ...req.body };

    // Ensure model is always included (required by some APIs)
    requestBody.model = requestBody.model || model || config.provider.model;

    if (config.provider.type === 'anthropic') {
      // Transform Anthropic request format
      requestBody = {
        model: requestBody.model,
        messages: messages
          .filter(m => m.role !== 'system')
          .map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.content })),
        system: messages.find(m => m.role === 'system')?.content || '',
        max_tokens: config.provider.maxTokens || 1024,
        temperature: config.provider.temperature || 0.7,
        stream: config.provider.stream !== false,
      };
    }

    const providerConfig = config.providerConfig[config.provider.type] || config.providerConfig.custom;
    const endpoint = providerConfig.chatEndpoint;
    Logger.log('[api] Provider config', {
      type: config.provider.type,
      baseUrl: config.provider.baseUrl,
      endpoint,
      model: config.provider.model,
      temperature: config.provider.temperature,
      maxTokens: config.provider.maxTokens,
    });

    try {
      Logger.log('[api] Sending request to provider', {
        url: `${config.provider.baseUrl}${endpoint}`,
        body: JSON.stringify(requestBody).substring(0, 500),
      });
      const response = await apiClient.post(endpoint, requestBody);
      Logger.log('[api] Received response', {
        status: response.status,
        dataLength: response.data ? String(response.data).length : 0,
        contentType: response.headers?.['content-type'],
        dataPreview: typeof response.data === 'string' ? response.data.substring(0, 200) : JSON.stringify(response.data).substring(0, 200),
      });

      if (stream) {
        res.set({
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        });

        // Handle streaming response
        // Parse SSE events from the provider response (axios buffers the full response as a string)
        const sseData = response.data;
        const lines = (typeof sseData === 'string' ? sseData : String(sseData)).split('\n').filter(l => l.trim());

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const jsonStr = line.slice(6);
            if (jsonStr === '[DONE]') {
              res.write('data: [DONE]\n\n');
              continue;
            }

            try {
              const parsed = JSON.parse(jsonStr);
              const content = parsed.choices?.[0]?.delta?.content || parsed.choices?.[0]?.content || '';
              const reasoningContent = parsed.choices?.[0]?.delta?.reasoning_content || parsed.choices?.[0]?.reasoning_content;

              if (reasoningContent) {
                Logger.log('[stream] Received reasoning_content', {
                  preview: reasoningContent.substring(0, 100),
                });
              }

              if (content || reasoningContent) {
                res.write(`data: ${JSON.stringify(parsed)}\n\n`);
              }
            } catch (e) {
              Logger.log('[stream] Parse error', e.message);
              // Ignore parse errors for malformed chunks
            }
          }
        }

        // Send final [DONE] if provider didn't already send it
        const providerSentDone = lines.some(l => {
          if (!l.startsWith('data: ')) return false;
          const jsonStr = l.slice(6);
          return jsonStr === '[DONE]';
        });
        if (!providerSentDone) {
          res.write('data: [DONE]\n\n');
        }
        res.end();
      } else {
        Logger.log('[response] Non-streaming response');
        // Non-streaming response
        const result = config.provider.type === 'anthropic'
          ? transformAnthropicToOpenAI(response, false)
          : response.data;

        Logger.log('[response] Sending final response', {
          hasId: !!result?.id,
          choicesCount: result?.choices?.length,
          contentLength: result?.choices?.[0]?.message?.content?.length,
        });
        res.json(result);
      }
      Logger.response('[handler] Complete', `${Date.now() - startTime}ms`);
    } catch (error) {
      Logger.error('[handler] API Error', error.message, error);
      if (error.response) {
        Logger.error('[handler] Provider error response', {
          status: error.response.status,
          statusText: error.response.statusText,
          data: error.response.data,
        });
        res.status(error.response.status).json(error.response.data);
      } else {
        res.status(500).json({
          error: {
            message: `Provider error: ${error.message}`,
            type: 'server_error',
            param: null,
            code: 'internal_error',
          },
        });
      }
    }
  } catch (error) {
    Logger.error('[handler] Unexpected error', error.message, error);
    res.status(500).json({
      error: {
        message: error.message,
        type: 'server_error',
        param: null,
        code: 'internal_error',
      },
    });
  }
}

 function getModelsHandler(req, res) {
    Logger.log('[handler] getModelsHandler', { method: req.method, url: req.url });

  if (!config.provider.apiKey) {
    Logger.error('[handler] No API key for models endpoint');
    res.status(401).json({
      error: {
        message: 'No API key configured. Set API_KEY in .env or apiKey in config.json',
        type: 'unauthorized_error',
        param: null,
        code: 'unauthorized',
      },
    });
    return;
  }

  const apiClient = createApiClient();
  const providerConfig = config.providerConfig[config.provider.type] || config.providerConfig.custom;
  Logger.log('[api] Fetching models', {
    type: config.provider.type,
    url: `${config.provider.baseUrl}${providerConfig.modelsEndpoint}`,
  });

  apiClient.get(providerConfig.modelsEndpoint)
    .then(response => {
      Logger.log('[api] Models response', {
        status: response.status,
        dataLength: response.data ? (Array.isArray(response.data) ? response.data.length : String(response.data).length) : 0,
        dataPreview: Array.isArray(response.data) ? JSON.stringify(response.data).substring(0, 500) : response.data.substring(0, 500),
      });
      if (config.provider.type === 'anthropic') {
        // Transform Anthropic models response
        res.json({
          data: (response.data || []).map(model => ({
            id: model.id || model.name,
            object: 'model',
            owned_by: model.name || 'anthropic',
            created: Math.floor(Date.now() / 1000),
            permission: [],
            type: 'chat',
          })),
        });
      } else {
        res.json(response.data);
      }
    })
    .catch(error => {
      Logger.error('[handler] Models error', error.message, error);
      if (error.response) {
        Logger.error('[handler] Models provider error', {
          status: error.response.status,
          data: error.response.data,
        });
        res.status(error.response.status).json(error.response.data);
      } else {
        res.status(500).json({
          error: {
            message: `Provider error: ${error.message}`,
            type: 'server_error',
            param: null,
            code: 'internal_error',
          },
        });
      }
    });
}

function getModelByIdHandler(req, res) {
    Logger.log('[handler] getModelByIdHandler', { id: req.params.id, method: req.method, url: req.url });

  const { id } = req.params;

  if (!config.provider.apiKey) {
    Logger.error('[handler] No API key for model by id');
    res.status(401).json({
      error: {
        message: 'No API key configured',
        type: 'unauthorized_error',
        param: null,
        code: 'unauthorized',
      },
    });
    return;
  }

  const apiClient = createApiClient();
  const providerConfig = config.providerConfig[config.provider.type] || config.providerConfig.custom;

  // For OpenAI, use models endpoint directly
  if (config.provider.type === 'openai') {
    const apiClient2 = createApiClient();
    Logger.log('[api] Fetching model by id', {
      url: `${config.provider.baseUrl}${providerConfig.modelsEndpoint}/${id}`,
    });
    apiClient2.get(`${providerConfig.modelsEndpoint}/${id}`)
      .then(response => {
        Logger.log('[api] Model by id response', {
          status: response.status,
          data: response.data,
        });
        res.json(response.data);
      })
      .catch(error => {
        Logger.error('[handler] Model by id error', error.message, error);
        if (error.response && error.response.status === 404) {
          res.status(404).json({
            error: {
              message: `Model '${id}' not found`,
              type: 'model_not_found',
              param: null,
              code: 'model_not_found',
            },
          });
        } else {
          res.status(500).json({
            error: {
              message: `Provider error: ${error.message}`,
              type: 'server_error',
              param: null,
              code: 'internal_error',
            },
          });
        }
      });
  } else {
    // For other providers, return the configured model if it matches
    if (id === config.provider.model) {
      res.json({
        id,
        object: 'model',
        owned_by: config.provider.type,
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
}

function healthCheckHandler(req, res) {
    Logger.log('[handler] healthCheckHandler', { method: req.method, url: req.url });

  const health = {
    status: 'ok',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    provider: config.provider.type,
    model: config.provider.model,
    configured: config.provider.apiKey !== '',
  };

  res.json(health);
}

function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json({ type: 'application/json' }));
  app.use(express.static('public'));

  // Add logging middleware
  app.use((req, res, next) => {
    logRequest(req, res);
    next();
  });

  app.post('/v1/chat/completions', chatCompletionsHandler);
  app.get('/v1/models', getModelsHandler);
  app.get('/v1/models/:id', getModelByIdHandler);
  app.get('/health', healthCheckHandler);

  // Catch-all error handler
  app.use((err, req, res, next) => {
    Logger.error('[middleware] Unhandled error', err.message);
    res.status(500).json({
      error: {
        message: err.message || 'Internal server error',
        type: 'server_error',
        param: null,
        code: 'internal_error',
      },
    });
  });

  return app;
}

const PORT = config.server.port;

if (require.main === module) {
  const app = createApp();

  const server = app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`Provider: ${config.provider.type}`);
    console.log(`API Base URL: ${config.provider.baseUrl}`);
    console.log(`Model: ${config.provider.model}`);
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

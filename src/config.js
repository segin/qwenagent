const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

// Load .env file
const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
}

// Load config.json
const configPath = path.join(__dirname, '..', 'config.json');
let configFile = {};
if (fs.existsSync(configPath)) {
  configFile = JSON.parse(fs.readFileSync(configPath, 'utf8'));
}

// Merge configuration: .env takes precedence over config.json
const config = {
  server: {
    port: parseInt(process.env.PORT) || configFile.server?.port || 3000,
  },
  provider: {
    type: process.env.PROVIDER_TYPE || configFile.provider?.type || 'openai',
    apiKey: process.env.API_KEY || configFile.provider?.apiKey || '',
    baseUrl: process.env.API_BASE_URL || configFile.provider?.baseUrl || '',
    model: process.env.MODEL || configFile.provider?.model || 'gpt-4',
    temperature: parseFloat(process.env.TEMPERATURE) || configFile.provider?.temperature || 0.7,
    maxTokens: parseInt(process.env.MAX_TOKENS) || configFile.provider?.maxTokens || 1024,
    stream: true,
  },
  logging: {
    enabled: process.env.LOGGING_ENABLED === 'true' || configFile.logging?.enabled || true,
    level: process.env.LOGGING_LEVEL || configFile.logging?.level || 'verbose',
  },
};

// Validate required configuration
if (!config.provider.apiKey) {
  console.warn('WARNING: No API key configured. Set API_KEY in .env or apiKey in config.json');
}

if (!config.provider.baseUrl) {
  // Set default base URLs based on provider type
  switch (config.provider.type) {
    case 'openai':
      config.provider.baseUrl = 'https://api.openai.com/v1';
      break;
    case 'anthropic':
      config.provider.baseUrl = 'https://api.anthropic.com/v1';
      break;
    case 'custom':
      console.warn('WARNING: Custom provider configured but no API base URL set');
      break;
  }
}

// Provider-specific configuration
config.providerConfig = {
  openai: {
    apiKeyHeader: 'Authorization',
    apiKeyPrefix: 'Bearer ',
    chatEndpoint: '/chat/completions',
    modelsEndpoint: '/models',
    defaultModel: 'gpt-4',
  },
  anthropic: {
    apiKeyHeader: 'x-api-key',
    apiKeyPrefix: '',
    chatEndpoint: '/v1/messages',
    modelsEndpoint: '/models',
    defaultModel: 'claude-3-sonnet-20240229',
  },
  custom: {
    apiKeyHeader: process.env.API_KEY_HEADER || 'Authorization',
    apiKeyPrefix: process.env.API_KEY_PREFIX || 'Bearer ',
    chatEndpoint: process.env.API_CHAT_ENDPOINT || '/chat/completions',
    modelsEndpoint: process.env.API_MODELS_ENDPOINT || '/models',
    defaultModel: config.provider.model || 'gpt-4',
  },
};

module.exports = config;

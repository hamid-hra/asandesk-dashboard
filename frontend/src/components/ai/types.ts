export interface AIModelItem {
  id: string;
  name: string;
  shortName: string;
  badge: string;
  provider: string;
  inputCostPer1M: number;
  outputCostPer1M: number;
  minimalReasoning: boolean;
  supportsVision: boolean;
  recommended?: boolean;
  enabled: boolean;
  priority: number;
}

export type AIProviderId = "paasta" | "avalai";

export interface AIProviderProfile {
  id: AIProviderId;
  name: string;
  base_url: string;
  has_api_key: boolean;
  api_key_hint: string;
  key_source: "database" | "env" | "none";
  models_catalog: AIModelItem[];
  audio_model_chain: string[];
  active_models_count: number;
  is_active: boolean;
}

export interface AISettingsData {
  enabled: boolean;
  active_provider: AIProviderId;
  providers: AIProviderProfile[];
  provider_name: string;
  provider_base_url: string;
  has_api_key: boolean;
  provider_api_key_hint: string;
  key_source: "database" | "env" | "none";
  models_catalog: AIModelItem[];
  audio_model_chain: string[];
  temperature: number;
  max_tokens: number;
  max_history_messages: number;
  max_kb_docs: number;
  strict_guardrails: boolean;
  block_external_access: boolean;
  custom_system_prompt: string;
  extra_forbidden_terms: string[];
  fallback_error_message: string;
  support_link: string;
  global_daily_budget_toman: number;
  global_rate_limit_per_ip_min: number;
  updated_at: string | null;
}

export interface AIOverview {
  settings: AISettingsData;
  counts: {
    knowledge_total: number;
    knowledge_enabled: number;
    keys_total: number;
    keys_active: number;
    models_active: number;
  };
  stats: {
    today: {
      requests: number;
      ok: number;
      errors: number;
      blocked: number;
      cost_toman: number;
      tokens: number;
    };
    days_30: {
      requests: number;
      ok: number;
      fallbacks: number;
      blocked: number;
      cost_toman: number;
      tokens: number;
      avg_latency_ms: number;
    };
    by_model: {
      model_id: string;
      model_name: string;
      requests: number;
      cost_toman: number;
      avg_latency_ms: number;
    }[];
  };
  public_endpoint: string;
}

export interface AIApiKeyRow {
  id: number;
  name: string;
  description: string;
  key_prefix: string;
  has_signing_secret: boolean;
  require_hmac: boolean;
  allow_browser_direct: boolean;
  allowed_origins: string[];
  allowed_ips: string[];
  allow_vision: boolean;
  allow_audio: boolean;
  rate_limit_per_ip_min: number;
  daily_request_limit: number;
  daily_budget_toman: number;
  active: boolean;
  total_requests: number;
  total_tokens: number;
  total_cost_toman: number;
  last_used_at: string | null;
  last_used_ip: string;
  created_by: string;
  created_at: string;
  // فقط یک‌بار هنگام ساخت یا بازتولید برمی‌گردند
  api_key?: string;
  signing_secret?: string;
}

export type KBCategory = "general" | "desktop" | "web" | "website" | "security" | "troubleshooting" | "faq";

export interface AIKnowledgeArticleRow {
  id: number;
  slug: string;
  title: string;
  category: KBCategory;
  tags: string[];
  content: string;
  always_include: boolean;
  enabled: boolean;
  sort_order: number;
  is_core: boolean;
  updated_at: string;
}

export interface AIChatLogRow {
  id: number;
  source: "api" | "playground";
  api_key_name: string;
  session_id: string;
  origin: string;
  user_question: string;
  reply_preview: string;
  model_id: string;
  model_name: string;
  used_fallback: boolean;
  attempt_index: number;
  latency_ms: number;
  total_tokens: number;
  cost_toman: number;
  has_image: boolean;
  has_audio: boolean;
  security_flags: string[];
  leak_blocked: boolean;
  status: "ok" | "error" | "blocked" | "rate_limited" | "budget_exceeded";
  error_code: string;
  created_at: string;
}

export interface PlaygroundMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  imageDataUrl?: string;
  loading?: boolean;
  error?: boolean;
  modelId?: string;
  modelName?: string;
  metrics?: {
    latencyMs: number;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    costToman: number;
  };
  failover?: {
    usedFallback: boolean;
    attemptIndex: number;
    triedModels: string[];
    skippedCount: number;
  };
  retrievedDocs?: { id: string; title: string; score: number }[];
  security?: { flags: string[]; leakBlocked: boolean };
}

export type SystemConfigCategory =
  | 'base'
  | 'data_source'
  | 'ai_model'
  | 'notification'
  | 'system'
  | 'agent'
  | 'backtest'
  | 'uncategorized';

export type SystemConfigDataType =
  | 'string'
  | 'integer'
  | 'number'
  | 'boolean'
  | 'array'
  | 'json'
  | 'time';

export type SystemConfigUIControl =
  | 'text'
  | 'password'
  | 'number'
  | 'select'
  | 'textarea'
  | 'switch'
  | 'time';

export interface SystemConfigOption {
  label: string;
  value: string;
}

export interface SystemConfigFieldSchema {
  key: string;
  title?: string;
  description?: string;
  category: SystemConfigCategory;
  dataType: SystemConfigDataType;
  uiControl: SystemConfigUIControl;
  isSensitive: boolean;
  isRequired: boolean;
  isEditable: boolean;
  defaultValue?: string | null;
  options: Array<string | SystemConfigOption>;
  validation: Record<string, unknown>;
  displayOrder: number;
}

export interface SystemConfigCategorySchema {
  category: SystemConfigCategory;
  title: string;
  description?: string;
  displayOrder: number;
  fields: SystemConfigFieldSchema[];
}

export interface SystemConfigSchemaResponse {
  schemaVersion: string;
  categories: SystemConfigCategorySchema[];
}

export interface SystemConfigItem {
  key: string;
  value: string;
  rawValueExists: boolean;
  isMasked: boolean;
  schema?: SystemConfigFieldSchema;
}

export interface SystemConfigResponse {
  configVersion: string;
  maskToken: string;
  items: SystemConfigItem[];
  updatedAt?: string;
}

export interface SystemConfigInsightHighlight {
  key: string;
  label: string;
  value: string;
  description?: string | null;
}

export interface SystemConfigPolicyBlock {
  id: string;
  title: string;
  description?: string | null;
  content: string;
}

export interface SystemConfigPromptPreview {
  id: string;
  title: string;
  mode: 'analysis' | 'chat';
  market: 'cn' | 'us';
  reportLanguage: 'zh' | 'en';
  templateMode: 'legacy' | 'skill_aware';
  content: string;
}

export interface SystemConfigSkillSummary {
  id: string;
  name: string;
  description: string;
  source?: string | null;
  category?: string | null;
  marketRegimes: string[];
  defaultPriority?: number | null;
  isActive: boolean;
  isDefault: boolean;
  isDefaultRouter: boolean;
  userInvocable: boolean;
}

export interface MarketStrategyDimension {
  name: string;
  objective: string;
  checkpoints: string[];
}

export interface MarketStrategyBlueprint {
  region: 'cn' | 'us';
  title: string;
  positioning: string;
  principles: string[];
  dimensions: MarketStrategyDimension[];
  actionFramework: string[];
}

export interface SystemConfigSnapshotItem {
  key: string;
  title?: string | null;
  description?: string | null;
  category: string;
  value: string;
  isSensitive: boolean;
  isConfigured: boolean;
  dataType?: string | null;
  uiControl?: string | null;
}

export interface SystemConfigSnapshotCategory {
  category: string;
  title: string;
  description?: string | null;
  items: SystemConfigSnapshotItem[];
}

export interface SystemConfigInsightsResponse {
  configVersion: string;
  updatedAt?: string | null;
  runtimeHighlights: SystemConfigInsightHighlight[];
  policyBlocks: SystemConfigPolicyBlock[];
  promptPreviews: SystemConfigPromptPreview[];
  activeSkills: SystemConfigSkillSummary[];
  availableSkills: SystemConfigSkillSummary[];
  marketBlueprints: MarketStrategyBlueprint[];
  configSnapshot: SystemConfigSnapshotCategory[];
}

export interface ExportSystemConfigResponse {
  content: string;
  configVersion: string;
  updatedAt?: string;
}

export interface SystemConfigUpdateItem {
  key: string;
  value: string;
}

export interface UpdateSystemConfigRequest {
  configVersion: string;
  maskToken?: string;
  reloadNow?: boolean;
  items: SystemConfigUpdateItem[];
}

export interface UpdateSystemConfigResponse {
  success: boolean;
  configVersion: string;
  appliedCount: number;
  skippedMaskedCount: number;
  reloadTriggered: boolean;
  updatedKeys: string[];
  warnings: string[];
}

export interface ValidateSystemConfigRequest {
  items: SystemConfigUpdateItem[];
}

export interface ImportSystemConfigRequest {
  configVersion: string;
  content: string;
  reloadNow?: boolean;
}

export interface ConfigValidationIssue {
  key: string;
  code: string;
  message: string;
  severity: 'error' | 'warning';
  expected?: string;
  actual?: string;
}

export interface ValidateSystemConfigResponse {
  valid: boolean;
  issues: ConfigValidationIssue[];
}

export interface TestLLMChannelRequest {
  name: string;
  protocol: string;
  baseUrl?: string;
  apiKey?: string;
  models: string[];
  enabled?: boolean;
  timeoutSeconds?: number;
}

export interface TestLLMChannelResponse {
  success: boolean;
  message: string;
  error?: string | null;
  resolvedProtocol?: string | null;
  resolvedModel?: string | null;
  latencyMs?: number | null;
}

export interface DiscoverLLMChannelModelsRequest {
  name: string;
  protocol: string;
  baseUrl?: string;
  apiKey?: string;
  models?: string[];
  timeoutSeconds?: number;
}

export interface DiscoverLLMChannelModelsResponse {
  success: boolean;
  message: string;
  error?: string | null;
  resolvedProtocol?: string | null;
  models: string[];
  latencyMs?: number | null;
}

export interface SystemConfigValidationErrorResponse {
  error: string;
  message: string;
  issues: ConfigValidationIssue[];
}

export interface SystemConfigConflictResponse {
  error: string;
  message: string;
  currentConfigVersion: string;
}

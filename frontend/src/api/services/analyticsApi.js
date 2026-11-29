import { apiClient } from '../client';

export const analyticsApi = {
  /**
   * Get analytics dashboard summary
   * @param {string} [from] ISO-8601 UTC timestamp
   * @param {string} [to] ISO-8601 UTC timestamp
   */
  async getDashboard(from, to) {
    const params = {};
    if (from) params.from = from;
    if (to) params.to = to;
    const response = await apiClient.get('/api/analytics/dashboard', { params });
    return response.data;
  },

  /**
   * Get high-level operational overview
   */
  async getOverview(from, to) {
    const params = {};
    if (from) params.from = from;
    if (to) params.to = to;
    const response = await apiClient.get('/api/analytics/overview', { params });
    return response.data;
  },

  /**
   * Get complete multi-series chart datasets for all 13 Recharts components
   * @param {object} [filters]
   * @param {string} [filters.from] ISO-8601 UTC timestamp
   * @param {string} [filters.to] ISO-8601 UTC timestamp
   * @param {string} [filters.knowledgeBaseId] Knowledge Base UUID or 'ALL'
   * @param {string} [filters.modality] TEXT, IMAGE, AUDIO, VIDEO or 'ALL'
   */
  async getCharts(filters = {}) {
    const params = {};
    if (filters.from) params.from = filters.from;
    if (filters.to) params.to = filters.to;
    if (filters.knowledgeBaseId) params.knowledgeBaseId = filters.knowledgeBaseId;
    if (filters.modality) params.modality = filters.modality;
    const response = await apiClient.get('/api/analytics/charts', { params });
    return response.data;
  },

  /**
   * Force recalculation and live synchronization of metrics
   */
  async syncMetrics() {
    const response = await apiClient.post('/api/analytics/sync');
    return response.data;
  },

  /**
   * Sub-endpoints for specific modular queries
   */
  async getIngestionTrends(from, to) {
    const params = {};
    if (from) params.from = from;
    if (to) params.to = to;
    const response = await apiClient.get('/api/analytics/ingestion', { params });
    return response.data;
  },

  async getModalities(modality) {
    const params = {};
    if (modality) params.modality = modality;
    const response = await apiClient.get('/api/analytics/modalities', { params });
    return response.data;
  },

  async getApprovals(from, to) {
    const params = {};
    if (from) params.from = from;
    if (to) params.to = to;
    const response = await apiClient.get('/api/analytics/approvals', { params });
    return response.data;
  },

  async getKnowledgeBases(kbId) {
    const params = {};
    if (kbId) params.knowledgeBaseId = kbId;
    const response = await apiClient.get('/api/analytics/knowledge-bases', { params });
    return response.data;
  },

  async getVectors(kbId) {
    const params = {};
    if (kbId) params.knowledgeBaseId = kbId;
    const response = await apiClient.get('/api/analytics/vectors', { params });
    return response.data;
  },

  async getTokens(from, to) {
    const params = {};
    if (from) params.from = from;
    if (to) params.to = to;
    const response = await apiClient.get('/api/analytics/tokens', { params });
    return response.data;
  },

  async getMicroservices() {
    const response = await apiClient.get('/api/analytics/services');
    return response.data;
  },

  async getSystemResources() {
    const response = await apiClient.get('/api/analytics/resources');
    return response.data;
  },

  /**
   * Legacy endpoints for backwards-compatibility
   */
  async getDocumentAnalytics(from, to) {
    const params = {};
    if (from) params.from = from;
    if (to) params.to = to;
    const response = await apiClient.get('/api/analytics/documents', { params });
    return response.data;
  },

  async getQueryAnalytics(from, to) {
    const params = {};
    if (from) params.from = from;
    if (to) params.to = to;
    const response = await apiClient.get('/api/analytics/queries', { params });
    return response.data;
  },

  async getUsageAnalytics(from, to) {
    const params = {};
    if (from) params.from = from;
    if (to) params.to = to;
    const response = await apiClient.get('/api/analytics/usage', { params });
    return response.data;
  },

  async getUserAnalytics(from, to) {
    const params = {};
    if (from) params.from = from;
    if (to) params.to = to;
    const response = await apiClient.get('/api/analytics/users', { params });
    return response.data;
  },
};

import { apiClient } from '../client';

export const ragApi = {
  /**
   * Search RAG vector store
   * @param {string} query
   * @param {number} topK
   * @param {string|null} knowledgeBaseId
   * @param {Array<string>|null} modalities
   */
  async search(query, topK = 5, knowledgeBaseId = null, modalities = null) {
    const payload = {
      query,
      top_k: topK,
    };
    if (knowledgeBaseId) {
      payload.knowledge_base_id = knowledgeBaseId;
    }
    if (modalities && modalities.length > 0) {
      payload.modalities = modalities;
    }
    const response = await apiClient.post('/api/v1/rag/search', payload);
    return response.data;
  },

  /**
   * Chat using Agent Service (grounded in isolated KB RAG context + LLM response)
   * @param {string} query
   * @param {string|null} knowledgeBaseId
   * @param {Array<string>|null} modalities
   * @param {number} topK
   */
  async chat(query, knowledgeBaseId = null, modalities = null, topK = 5) {
    const payload = {
      query,
      top_k: topK,
    };
    if (knowledgeBaseId) {
      payload.knowledge_base_id = knowledgeBaseId;
    }
    if (modalities && modalities.length > 0) {
      payload.modalities = modalities;
    }
    const response = await apiClient.post('/api/v1/agent/chat', payload);
    return response.data;
  },

  /**
   * Generate query embedding
   * @param {string} query
   */
  async generateEmbedding(query) {
    const response = await apiClient.post('/api/v1/rag/query/embedding', {
      query,
    });
    return response.data;
  },

  /**
   * Check RAG service health
   */
  async health() {
    const response = await apiClient.get('/api/v1/rag/health');
    return response.data;
  },

  /**
   * Get knowledge base statistics from RAG vector store
   * @param {string} knowledgeBaseId
   */
  async getKnowledgeBaseStats(knowledgeBaseId) {
    const response = await apiClient.get(`/api/v1/rag/knowledge-bases/${knowledgeBaseId}/statistics`);
    return response.data;
  },

  /**
   * List all knowledge base indexes in RAG vector store
   */
  async listKnowledgeBases() {
    const response = await apiClient.get('/api/v1/rag/knowledge-bases');
    return response.data;
  },
};

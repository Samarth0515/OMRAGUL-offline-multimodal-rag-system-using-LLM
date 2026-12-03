import { apiClient } from '../client';

export const documentApi = {
  /**
   * Get all documents with optional filters
   * @param {Object} params { search, ownerId, documentType, approvalStatus, processingStatus }
   */
  async getAllDocuments(params = {}) {
    const response = await apiClient.get('/api/v1/documents', { params });
    return response.data;
  },

  /**
   * Approve document (Admin only)
   * @param {string} id UUID
   */
  async approveDocument(id) {
    const response = await apiClient.post(`/api/v1/documents/${id}/approve`);
    return response.data;
  },

  /**
   * Reject document (Admin only)
   * @param {string} id UUID
   * @param {string} reason
   */
  async rejectDocument(id, reason = '') {
    const response = await apiClient.post(`/api/v1/documents/${id}/reject`, { reason });
    return response.data;
  },

  /**
   * Get approval audits (Admin only)
   */
  async getApprovalAudits() {
    const response = await apiClient.get('/api/v1/documents/approvals/audit');
    return response.data;
  },

  /**
   * Fetch document raw file blob for preview/download
   * @param {string} id UUID
   */
  async fetchDocumentBlob(id) {
    const response = await apiClient.get(`/api/v1/documents/${id}/file`, {
      responseType: 'blob',
    });
    return response;
  },

  /**
   * Get relative API URL for document file
   * @param {string} id UUID
   */
  getDocumentFileUrl(id) {
    const token = localStorage.getItem('omragul_access_token') || localStorage.getItem('omnirag_access_token');
    const tokenParam = token ? `?token=${encodeURIComponent(token)}` : '';
    const base = import.meta.env.VITE_API_GATEWAY_URL || 'http://localhost:8080';
    return `${base}/api/v1/documents/${id}/file${tokenParam}`;
  },

  /**
   * Upload file and register document in Knowledge Service
   * @param {FormData} formData
   */
  async uploadDocument(formData) {
    const response = await apiClient.post('/api/v1/documents/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },

  /**
   * Create document record in Knowledge Service
   * @param {Object} documentData DocumentRequest
   */
  async createDocument(documentData) {
    const response = await apiClient.post('/api/v1/documents', documentData);
    return response.data;
  },

  /**
   * Get document by UUID
   * @param {string} id UUID
   */
  async getDocumentById(id) {
    const response = await apiClient.get(`/api/v1/documents/${id}`);
    return response.data;
  },

  /**
   * Get all documents in a knowledge base
   * @param {string} knowledgeBaseId UUID
   */
  async getDocumentsByKnowledgeBase(knowledgeBaseId) {
    const response = await apiClient.get(`/api/v1/documents/knowledge-base/${knowledgeBaseId}`);
    return response.data;
  },

  /**
   * Get paginated documents in a knowledge base
   * @param {string} knowledgeBaseId UUID
   * @param {number} page
   * @param {number} size
   * @param {string} sort e.g. "createdAt,desc"
   */
  async getDocumentsByKnowledgeBasePaged(knowledgeBaseId, page = 0, size = 20, sort = 'createdAt,desc') {
    const response = await apiClient.get(`/api/v1/documents/knowledge-base/${knowledgeBaseId}/page`, {
      params: { page, size, sort },
    });
    return response.data;
  },

  /**
   * Get documents filtered by status (ACTIVE, ARCHIVED, DELETED)
   * @param {string} knowledgeBaseId UUID
   * @param {string} status
   */
  async getDocumentsByStatus(knowledgeBaseId, status) {
    const response = await apiClient.get(`/api/v1/documents/knowledge-base/${knowledgeBaseId}/status/${status}`);
    return response.data;
  },

  /**
   * Get documents filtered by processing status (PENDING, PROCESSING, COMPLETED, FAILED)
   * @param {string} knowledgeBaseId UUID
   * @param {string} processingStatus
   */
  async getDocumentsByProcessingStatus(knowledgeBaseId, processingStatus) {
    const response = await apiClient.get(
      `/api/v1/documents/knowledge-base/${knowledgeBaseId}/processing-status/${processingStatus}`
    );
    return response.data;
  },

  /**
   * Update document metadata
   * @param {string} id UUID
   * @param {Object} updateData DocumentUpdateRequest
   */
  async updateDocument(id, updateData) {
    const response = await apiClient.put(`/api/v1/documents/${id}`, updateData);
    return response.data;
  },

  /**
   * Archive document
   * @param {string} id UUID
   */
  async archiveDocument(id) {
    const response = await apiClient.patch(`/api/v1/documents/${id}/archive`);
    return response.data;
  },

  /**
   * Restore document
   * @param {string} id UUID
   */
  async restoreDocument(id) {
    const response = await apiClient.patch(`/api/v1/documents/${id}/restore`);
    return response.data;
  },

  /**
   * Soft-delete document
   * @param {string} id UUID
   */
  async deleteDocument(id) {
    const response = await apiClient.delete(`/api/v1/documents/${id}`);
    return response.data;
  },

  /**
   * Get all documents owned by user
   * @param {string} ownerId UUID
   */
  async getDocumentsByOwner(ownerId) {
    const response = await apiClient.get(`/api/v1/documents/owner/${ownerId}`);
    return response.data;
  },

  /**
   * List knowledge bases owned by current user
   */
  async getKnowledgeBases() {
    const response = await apiClient.get('/knowledge-bases');
    return response.data;
  },

  /**
   * Get knowledge base by ID
   * @param {string} id UUID
   */
  async getKnowledgeBaseById(id) {
    const response = await apiClient.get(`/knowledge-bases/${id}`);
    return response.data;
  },

  /**
   * Get knowledge base statistics
   * @param {string} id UUID
   */
  async getKnowledgeBaseStats(id) {
    const response = await apiClient.get(`/knowledge-bases/${id}/statistics`);
    return response.data;
  },

  /**
   * Alias for getKnowledgeBaseStats
   */
  async getKnowledgeBaseStatistics(id) {
    return this.getKnowledgeBaseStats(id);
  },

  /**
   * Get staged temporary chunks for document awaiting approval
   * @param {string} id UUID
   */
  async getTemporaryChunks(id) {
    const response = await apiClient.get(`/api/v1/documents/${id}/temporary-chunks`);
    return response.data;
  },

  /**
   * Create a new knowledge base
   * @param {Object} data { name, description, slug, visibility }
   */
  async createKnowledgeBase(data) {
    const response = await apiClient.post('/knowledge-bases', data);
    return response.data;
  },

  /**
   * Update a knowledge base
   * @param {string} id UUID
   * @param {Object} data { name, description, visibility }
   */
  async updateKnowledgeBase(id, data) {
    const response = await apiClient.put(`/knowledge-bases/${id}`, data);
    return response.data;
  },

  /**
   * Delete a knowledge base
   * @param {string} id UUID
   */
  async deleteKnowledgeBase(id) {
    const response = await apiClient.delete(`/knowledge-bases/${id}`);
    return response.data;
  },

  /**
   * Archive a knowledge base
   * @param {string} id UUID
   */
  async archiveKnowledgeBase(id) {
    const response = await apiClient.patch(`/knowledge-bases/${id}/archive`);
    return response.data;
  },

  /**
   * Restore an archived knowledge base
   * @param {string} id UUID
   */
  async restoreKnowledgeBase(id) {
    const response = await apiClient.patch(`/knowledge-bases/${id}/restore`);
    return response.data;
  },
};

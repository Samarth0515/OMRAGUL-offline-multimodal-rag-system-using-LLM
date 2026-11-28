import { apiClient } from '../client';

export const conversationApi = {
  /**
   * Get all conversations for current authenticated user
   */
  async getConversations() {
    const response = await apiClient.get('/api/v1/conversations');
    return response.data;
  },

  /**
   * Get conversation by ID with all messages
   * @param {string} id UUID
   */
  async getConversation(id) {
    const response = await apiClient.get(`/api/v1/conversations/${id}`);
    return response.data;
  },

  /**
   * Save or update conversation and its messages
   * @param {Object} data { conversationId, id, title, messages }
   */
  async saveConversation(data) {
    const payload = {
      conversationId: data.conversationId || data.id,
      title: data.title,
      messages: data.messages || [],
    };
    const response = await apiClient.post('/api/v1/conversations', payload);
    return response.data;
  },

  /**
   * Delete a conversation
   * @param {string} id UUID
   */
  async deleteConversation(id) {
    const response = await apiClient.delete(`/api/v1/conversations/${id}`);
    return response.data;
  },
};

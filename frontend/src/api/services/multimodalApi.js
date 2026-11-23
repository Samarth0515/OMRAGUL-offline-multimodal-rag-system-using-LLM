import axios from 'axios';

const MULTIMODAL_BASE_URL = import.meta.env.VITE_MULTIMODAL_SERVICE_URL || 'http://localhost:8003';

export const multimodalApi = {
  /**
   * Transcribe an audio file using Whisper
   * @param {File|Blob} audioFile Audio blob or File
   * @returns {Promise<{ text: string, language: string }>}
   */
  async transcribeAudio(audioFile) {
    const formData = new FormData();
    formData.append('file', audioFile, audioFile.name || 'recording.wav');

    const response = await axios.post(`${MULTIMODAL_BASE_URL}/api/v1/multimodal/speech/transcribe`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
    });
    return response.data;
  },

  /**
   * Extract text and page count from a PDF file
   * @param {File} pdfFile
   * @returns {Promise<{ text: string, pages: number }>}
   */
  async extractPdf(pdfFile) {
    const formData = new FormData();
    formData.append('file', pdfFile);

    const response = await axios.post(`${MULTIMODAL_BASE_URL}/api/v1/multimodal/pdf/extract`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
    });
    return response.data;
  },

  /**
   * Extract OCR text from an image file
   * @param {File} imageFile
   * @returns {Promise<{ text: string }>}
   */
  async extractOcr(imageFile) {
    const formData = new FormData();
    formData.append('file', imageFile);

    const response = await axios.post(`${MULTIMODAL_BASE_URL}/api/v1/multimodal/ocr`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
    });
    return response.data;
  },

  /**
   * Analyze an image using vision model
   * @param {File} imageFile
   * @param {string} prompt
   * @returns {Promise<{ filename: string, text: string }>}
   */
  async analyzeVision(imageFile, prompt = 'Describe this image in detail.') {
    const formData = new FormData();
    formData.append('file', imageFile);
    formData.append('prompt', prompt);

    const response = await axios.post(`${MULTIMODAL_BASE_URL}/api/v1/multimodal/vision/analyze`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120000,
    });
    return response.data;
  },

  /**
   * Split text into semantic chunks
   * @param {string} text
   * @returns {Promise<{ chunks: string[], total_chunks: number }>}
   */
  async createChunks(text) {
    const response = await axios.post(`${MULTIMODAL_BASE_URL}/api/v1/multimodal/chunk`, null, {
      params: { text },
      timeout: 30000,
    });
    return response.data;
  },
};

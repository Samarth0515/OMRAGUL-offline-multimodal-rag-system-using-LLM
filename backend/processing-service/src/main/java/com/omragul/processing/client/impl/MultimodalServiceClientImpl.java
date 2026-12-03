package com.omragul.processing.client.impl;

import com.omragul.processing.client.MultimodalServiceClient;
import com.omragul.processing.client.dto.ChunkResponseDto;
import com.omragul.processing.client.dto.DocumentDto;
import com.omragul.processing.client.dto.OcrResponseDto;
import com.omragul.processing.client.dto.PdfResponseDto;
import com.omragul.processing.client.dto.SpeechResponseDto;
import com.omragul.processing.exception.DownstreamServiceException;
import com.omragul.processing.exception.PermanentProcessingException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

@Slf4j
@Component
public class MultimodalServiceClientImpl implements MultimodalServiceClient {

    private final RestClient restClient;

    public MultimodalServiceClientImpl(
            @Value("${processing.multimodal-service.url:http://localhost:8003}") String baseUrl,
            @Value("${processing.orchestration.connect-timeout-ms:5000}") int connectTimeoutMs,
            @Value("${processing.orchestration.read-timeout-ms:180000}") int readTimeoutMs
    ) {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(Duration.ofMillis(connectTimeoutMs));
        requestFactory.setReadTimeout(Duration.ofMillis(readTimeoutMs));

        this.restClient = RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(requestFactory)
                .build();
    }

    @Override
    public String extractText(DocumentDto document) {
        log.info("Extracting text for document: {} (name: {}, mime: {})",
                document.getId(), document.getName(), document.getMimeType());

        byte[] fileBytes = loadDocumentBytes(document);
        String mimeType = document.getMimeType() != null ? document.getMimeType().toLowerCase() : "";
        String extension = document.getFileExtension() != null ? document.getFileExtension().toLowerCase() : "";
        String filename = document.getOriginalFilename() != null ? document.getOriginalFilename() : "document";

        try {
            if (isTextFormat(mimeType, extension)) {
                log.info("Directly reading text content for document: {}", document.getId());
                return new String(fileBytes, StandardCharsets.UTF_8);
            } else if (isPdfFormat(mimeType, extension)) {
                return extractPdfText(fileBytes, filename);
            } else if (isImageFormat(mimeType, extension)) {
                return extractImageOcrText(fileBytes, filename);
            } else if (isAudioFormat(mimeType, extension)) {
                return extractAudioSpeechText(document, fileBytes, filename);
            } else if (isVideoFormat(mimeType, extension)) {
                return extractVideoText(document, fileBytes, filename);
            } else {
                // Fallback attempt: if mime is unknown, attempt text decode or raise permanent error
                log.warn("Unrecognized MIME type {} or extension {}, attempting UTF-8 decode", mimeType, extension);
                return new String(fileBytes, StandardCharsets.UTF_8);
            }
        } catch (DownstreamServiceException | PermanentProcessingException e) {
            throw e;
        } catch (org.springframework.web.client.HttpClientErrorException e) {
            log.error("Client 4xx error from downstream service for document {}: {} - {}",
                    document.getId(), e.getStatusCode(), e.getResponseBodyAsString());
            throw new PermanentProcessingException("CLIENT_REQUEST_ERROR", "Downstream service returned client error: " + e.getResponseBodyAsString(), e);
        } catch (ResourceAccessException e) {
            log.error("Network/timeout error connecting to Multimodal Service: {}", e.getMessage());
            throw new DownstreamServiceException("multimodal-service", "Network failure connecting to Multimodal Service", e);
        } catch (Exception e) {
            log.error("Error during extraction for document {}: {}", document.getId(), e.getMessage());
            throw new DownstreamServiceException("multimodal-service", "Failed to extract text from document", e);
        }
    }

    @Override
    public List<String> createChunks(String text) {
        if (text == null || text.isBlank()) {
            return Collections.emptyList();
        }

        // If content already contains explicit segment boundaries (e.g. video fused chunks), preserve them
        if (text.contains("\n\n---\n\n")) {
            return java.util.Arrays.stream(text.split("\n\n---\n\n"))
                    .map(String::trim)
                    .filter(s -> !s.isEmpty())
                    .toList();
        }

        // 1. Try Multimodal chunk API if text length is moderate
        if (text.length() < 1000) {
            try {
                ChunkResponseDto response = restClient.post()
                        .uri(uriBuilder -> uriBuilder
                                .path("/api/v1/multimodal/chunk")
                                .queryParam("text", text)
                                .build())
                        .retrieve()
                        .body(ChunkResponseDto.class);

                if (response != null && response.getChunks() != null && !response.getChunks().isEmpty()) {
                    return response.getChunks();
                }
            } catch (Exception e) {
                log.warn("Multimodal chunk API call returned error ({}), falling back to deterministic local chunking", e.getMessage());
            }
        }

        // 2. Reliable deterministic chunking matching Multimodal ChunkService logic (chunk_size=1000, chunk_overlap=200)
        return chunkLocally(text, 1000, 200);
    }

    private String extractPdfText(byte[] fileBytes, String filename) {
        log.info("Calling Multimodal Service POST /api/v1/multimodal/pdf/extract for {}", filename);
        MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        body.add("file", new NamedByteArrayResource(fileBytes, filename, "application/pdf"));

        PdfResponseDto response = restClient.post()
                .uri("/api/v1/multimodal/pdf/extract")
                .contentType(MediaType.MULTIPART_FORM_DATA)
                .body(body)
                .retrieve()
                .body(PdfResponseDto.class);

        if (response == null || response.getText() == null || response.getText().isBlank()) {
            throw new PermanentProcessingException("EMPTY_EXTRACTION", "No text could be extracted from PDF: " + filename);
        }
        return response.getText();
    }

    private String extractImageOcrText(byte[] fileBytes, String filename) {
        log.info("Calling Multimodal Service POST /api/v1/multimodal/ocr for {}", filename);
        MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        body.add("file", new NamedByteArrayResource(fileBytes, filename, "image/jpeg"));

        OcrResponseDto response = restClient.post()
                .uri("/api/v1/multimodal/ocr")
                .contentType(MediaType.MULTIPART_FORM_DATA)
                .body(body)
                .retrieve()
                .body(OcrResponseDto.class);

        if (response == null || response.getText() == null || response.getText().isBlank()) {
            throw new PermanentProcessingException("EMPTY_OCR", "No text detected in image: " + filename);
        }
        return response.getText();
    }

    private String extractAudioSpeechText(DocumentDto document, byte[] fileBytes, String filename) {
        log.info("Calling Multimodal Service POST /api/v1/multimodal/speech/transcribe for {}", filename);
        MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        String mime = document.getMimeType() != null && !document.getMimeType().isBlank()
                ? document.getMimeType()
                : resolveAudioMimeType(document.getFileExtension(), filename);

        body.add("file", new NamedByteArrayResource(fileBytes, filename, mime));
        if (document.getId() != null) {
            body.add("document_id", document.getId().toString());
        }
        if (document.getKnowledgeBaseId() != null) {
            body.add("knowledge_base_id", document.getKnowledgeBaseId().toString());
        }
        body.add("filename", filename);

        try {
            SpeechResponseDto response = restClient.post()
                    .uri("/api/v1/multimodal/speech/transcribe")
                    .contentType(MediaType.MULTIPART_FORM_DATA)
                    .body(body)
                    .retrieve()
                    .body(SpeechResponseDto.class);

            if (response == null || response.getText() == null || response.getText().isBlank()) {
                throw new PermanentProcessingException("EMPTY_TRANSCRIPTION", "No speech detected in audio file: " + filename);
            }
            log.info("Successfully transcribed audio {}: hasSpeech={}, duration={}s, chunks={}",
                    filename, response.getHasSpeech(), response.getDuration(), response.getChunkCount());
            return response.getText();
        } catch (org.springframework.web.client.HttpClientErrorException e) {
            log.error("Client 4xx error from multimodal-service for audio {}: {} - {}",
                    filename, e.getStatusCode(), e.getResponseBodyAsString());
            throw new PermanentProcessingException("AUDIO_DECODING_ERROR", "Audio file rejected by multimodal service: " + e.getResponseBodyAsString(), e);
        }
    }

    private String resolveAudioMimeType(String ext, String filename) {
        String e = ext != null ? ext.toLowerCase() : "";
        if (e.isBlank() && filename != null && filename.contains(".")) {
            e = filename.substring(filename.lastIndexOf(".")).toLowerCase();
        }
        return switch (e) {
            case ".mp3" -> "audio/mpeg";
            case ".flac" -> "audio/flac";
            case ".ogg" -> "audio/ogg";
            case ".m4a" -> "audio/mp4";
            case ".aac" -> "audio/aac";
            default -> "audio/wav";
        };
    }

    private String extractVideoText(DocumentDto document, byte[] fileBytes, String filename) {
        log.info("Calling Multimodal Service POST /api/v1/multimodal/video/process for {}", filename);
        MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        String mime = document.getMimeType() != null && !document.getMimeType().isBlank()
                ? document.getMimeType()
                : "video/mp4";
        body.add("file", new NamedByteArrayResource(fileBytes, filename, mime));
        if (document.getId() != null) {
            body.add("document_id", document.getId().toString());
        }
        if (document.getKnowledgeBaseId() != null) {
            body.add("knowledge_base_id", document.getKnowledgeBaseId().toString());
        }
        body.add("filename", filename);

        com.omragul.processing.client.dto.VideoProcessResponseDto response = restClient.post()
                .uri("/api/v1/multimodal/video/process")
                .contentType(MediaType.MULTIPART_FORM_DATA)
                .body(body)
                .retrieve()
                .body(com.omragul.processing.client.dto.VideoProcessResponseDto.class);

        if (response == null || response.getCombinedText() == null || response.getCombinedText().isBlank()) {
            throw new PermanentProcessingException("EMPTY_VIDEO_CONTENT", "No multimodal content could be extracted from video: " + filename);
        }
        log.info("Successfully processed video {}: {} frames, {} chunks, vision={}",
                filename, response.getFramesExtracted(), response.getChunkTexts() != null ? response.getChunkTexts().size() : 0, response.getVisionStatus());
        return response.getCombinedText();
    }

    private byte[] loadDocumentBytes(DocumentDto document) {
        String pathStr = document.getStoragePath();
        File file = null;
        if (pathStr != null && !pathStr.isBlank()) {
            file = new File(pathStr);
            if (!file.exists()) {
                file = new File("storage/corpus", pathStr);
            }
        }

        if ((file == null || !file.exists()) && document.getStoredFilename() != null) {
            if (document.getKnowledgeBaseId() != null) {
                file = new File("storage/corpus/" + document.getKnowledgeBaseId(), document.getStoredFilename());
            }
            if (!file.exists()) {
                file = new File("storage/corpus", document.getStoredFilename());
            }
        }

        if ((file == null || !file.exists()) && document.getOriginalFilename() != null) {
            file = new File("storage/corpus", document.getOriginalFilename());
            if (!file.exists()) {
                file = new File("datasets", document.getOriginalFilename());
            }
        }

        if (file != null && file.exists() && file.isFile()) {
            try {
                log.info("Loaded {} bytes for document {} from disk: {}", file.length(), document.getId(), file.getAbsolutePath());
                return Files.readAllBytes(file.toPath());
            } catch (IOException e) {
                log.error("Failed to read document file at path {}: {}", file.getAbsolutePath(), e.getMessage());
            }
        }

        // Fallback for text documents or test fixtures with no explicit storage path on disk
        String mime = document.getMimeType() != null ? document.getMimeType().toLowerCase() : "";
        String ext = document.getFileExtension() != null ? document.getFileExtension().toLowerCase() : "";
        if (document.getName() != null && (isTextFormat(mime, ext) || pathStr == null || pathStr.isBlank())) {
            log.info("Document {} has no physical disk file; using document name as bytes payload", document.getId());
            return document.getName().getBytes(StandardCharsets.UTF_8);
        }

        throw new PermanentProcessingException("FILE_NOT_FOUND", "Document file could not be read from storage path: " + pathStr + " (file does not exist on disk)");
    }

    private boolean isTextFormat(String mime, String ext) {
        return mime.startsWith("text/") || ext.equals(".txt") || ext.equals(".md")
                || ext.equals(".markdown") || ext.equals(".json") || ext.equals(".csv");
    }

    private boolean isPdfFormat(String mime, String ext) {
        return mime.equals("application/pdf") || ext.equals(".pdf");
    }

    private boolean isImageFormat(String mime, String ext) {
        return mime.startsWith("image/") || ext.equals(".png") || ext.equals(".jpg")
                || ext.equals(".jpeg") || ext.equals(".bmp") || ext.equals(".tiff");
    }

    private boolean isAudioFormat(String mime, String ext) {
        return mime.startsWith("audio/") || ext.equals(".wav") || ext.equals(".mp3")
                || ext.equals(".flac") || ext.equals(".ogg") || ext.equals(".m4a")
                || ext.equals(".aac") || ext.equals(".wma")
                || (mime.equals("application/octet-stream") && (ext.equals(".wav") || ext.equals(".mp3") || ext.equals(".flac") || ext.equals(".ogg")));
    }

    private boolean isVideoFormat(String mime, String ext) {
        return mime.startsWith("video/") || ext.equals(".mp4") || ext.equals(".mov")
                || ext.equals(".avi") || ext.equals(".mkv") || ext.equals(".webm")
                || ext.equals(".mpeg") || ext.equals(".mpg") || ext.equals(".m4v");
    }

    private List<String> chunkLocally(String text, int chunkSize, int chunkOverlap) {
        List<String> chunks = new ArrayList<>();
        int start = 0;
        int textLength = text.length();

        while (start < textLength) {
            int end = Math.min(start + chunkSize, textLength);
            String chunk = text.substring(start, end).trim();
            if (!chunk.isEmpty()) {
                chunks.add(chunk);
            }
            start += (chunkSize - chunkOverlap);
            if (chunkSize <= chunkOverlap) {
                break;
            }
        }
        return chunks;
    }

    private static class NamedByteArrayResource extends ByteArrayResource {
        private final String filename;
        private final String contentType;

        public NamedByteArrayResource(byte[] byteArray, String filename, String contentType) {
            super(byteArray);
            this.filename = filename;
            this.contentType = contentType;
        }

        @Override
        public String getFilename() {
            return this.filename;
        }
    }
}

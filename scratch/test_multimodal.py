import os
import urllib.request
import urllib.parse
import json

base_url = 'http://localhost:8003/api/v1/multimodal'

# 1. Test Chunk
print('--- 1. Testing /chunk ---')
text_param = "Artificial intelligence is transforming industries across the globe. Retrieval-augmented generation combines search with large language models. Multimodal systems process text, images, and audio seamlessly."
chunk_req = urllib.request.Request(f'{base_url}/chunk?text={urllib.parse.quote(text_param)}', method='POST')
try:
    with urllib.request.urlopen(chunk_req) as resp:
        print('Chunk success:', resp.status, resp.read().decode('utf-8'))
except urllib.error.HTTPError as e:
    print('Chunk error:', e.code, e.read().decode('utf-8'))

# 2. Test Audio Speech Transcription
print('\n--- 2. Testing /speech/transcribe ---')
audio_file = 'datasets/audio/librispeech_001.flac'
if os.path.exists(audio_file):
    with open(audio_file, 'rb') as f:
        file_bytes = f.read()
    
    boundary = '----WebKitFormBoundary7MA4YWxkTrZu0gW'
    body = (
        f'--{boundary}\r\n'
        f'Content-Disposition: form-data; name="file"; filename="librispeech_001.flac"\r\n'
        f'Content-Type: audio/flac\r\n\r\n'
    ).encode('utf-8') + file_bytes + f'\r\n--{boundary}--\r\n'.encode('utf-8')
    
    transcribe_req = urllib.request.Request(
        f'{base_url}/speech/transcribe',
        data=body,
        headers={'Content-Type': f'multipart/form-data; boundary={boundary}'}
    )
    try:
        with urllib.request.urlopen(transcribe_req) as resp:
            print('Transcribe success:', resp.status, resp.read().decode('utf-8'))
    except urllib.error.HTTPError as e:
        print('Transcribe error:', e.code, e.read().decode('utf-8'))
else:
    print('Audio file not found!')

# 3. Test PDF Extraction
print('\n--- 3. Testing /pdf/extract ---')
import fitz # PyMuPDF
pdf_path = 'datasets/documents/sample_generated.pdf'
doc = fitz.open()
page = doc.new_page()
page.insert_text((50, 72), "OMNI-RAG System Multimodal PDF Extraction Test Document.\nThis document verifies text extraction from PDF files.")
doc.save(pdf_path)
doc.close()

with open(pdf_path, 'rb') as f:
    pdf_bytes = f.read()

boundary = '----WebKitFormBoundaryPDF123'
body = (
    f'--{boundary}\r\n'
    f'Content-Disposition: form-data; name="file"; filename="sample_generated.pdf"\r\n'
    f'Content-Type: application/pdf\r\n\r\n'
).encode('utf-8') + pdf_bytes + f'\r\n--{boundary}--\r\n'.encode('utf-8')

pdf_req = urllib.request.Request(
    f'{base_url}/pdf/extract',
    data=body,
    headers={'Content-Type': f'multipart/form-data; boundary={boundary}'}
)
try:
    with urllib.request.urlopen(pdf_req) as resp:
        print('PDF extract success:', resp.status, resp.read().decode('utf-8'))
except urllib.error.HTTPError as e:
    print('PDF extract error:', e.code, e.read().decode('utf-8'))

# 4. Test OCR Extraction
print('\n--- 4. Testing /ocr ---')
img_file = 'datasets/document-images/document_001.png'
if os.path.exists(img_file):
    with open(img_file, 'rb') as f:
        img_bytes = f.read()
    
    boundary = '----WebKitFormBoundaryIMG123'
    body = (
        f'--{boundary}\r\n'
        f'Content-Disposition: form-data; name="file"; filename="document_001.png"\r\n'
        f'Content-Type: image/png\r\n\r\n'
    ).encode('utf-8') + img_bytes + f'\r\n--{boundary}--\r\n'.encode('utf-8')
    
    ocr_req = urllib.request.Request(
        f'{base_url}/ocr',
        data=body,
        headers={'Content-Type': f'multipart/form-data; boundary={boundary}'}
    )
    try:
        with urllib.request.urlopen(ocr_req) as resp:
            print('OCR success:', resp.status, resp.read().decode('utf-8'))
    except urllib.error.HTTPError as e:
        print('OCR error:', e.code, e.read().decode('utf-8'))

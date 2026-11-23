import json
import urllib.request
import urllib.parse
import os
import uuid
import time
import base64

GATEWAY_URL = 'http://localhost:8080'
DIRECT_URLS = {
    'identity': 'http://localhost:8081',
    'knowledge': 'http://localhost:8082',
    'processing': 'http://localhost:8083',
    'analytics': 'http://localhost:8084',
    'notification': 'http://localhost:8085',
    'embedding': 'http://localhost:8001',
    'rag': 'http://localhost:8002',
    'multimodal': 'http://localhost:8003',
    'agent': 'http://localhost:8004'
}

results = []

def record(service, method, path, role, expected_status, actual_status, status, details=''):
    results.append({
        'service': service,
        'method': method,
        'path': path,
        'role': role,
        'expected_status': expected_status,
        'actual_status': actual_status,
        'status': status,
        'details': str(details)[:300]
    })

def make_req(url, method='GET', body=None, token=None, headers=None):
    hdrs = headers or {}
    if token:
        hdrs['Authorization'] = f'Bearer {token}'
    data = None
    if body is not None:
        if isinstance(body, (dict, list)):
            data = json.dumps(body).encode('utf-8')
            hdrs['Content-Type'] = 'application/json'
        elif isinstance(body, bytes):
            data = body
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            try:
                b = resp.read().decode('utf-8', errors='replace')
                return resp.status, b
            except:
                return resp.status, ''
    except urllib.error.HTTPError as e:
        try:
            b = e.read().decode('utf-8', errors='replace')
            return e.code, b
        except:
            return e.code, ''
    except Exception as e:
        return 0, str(e)

print("Starting Complete End-to-End API Validation...")

# 1. Login Accounts to acquire Tokens
tokens = {}
users = {}

for role, (user, pwd) in [('ADMIN', ('samarth', 'Password@123')), ('CONTROLLER', ('sumit', 'Password@123')), ('USER', ('testuser', 'Password@123'))]:
    status, body_str = make_req(f'{GATEWAY_URL}/api/v1/auth/login', 'POST', {'identifier': user, 'password': pwd})
    if status == 200:
        b = json.loads(body_str)
        tokens[role] = b.get('access_token')
        tokens[f'{role}_REFRESH'] = b.get('refresh_token')
        users[role] = b.get('user', {})
        print(f"Logged in as {role} ({user}): Token obtained")
    else:
        print(f"Failed login as {role} ({user}): status {status}, {body_str}")

# --- A. GATEWAY SERVICE ---
print("\nValidating Gateway Service...")
status, b = make_req(f'{GATEWAY_URL}/health', 'GET')
record('gateway-service', 'GET', '/health', 'ANONYMOUS', 200, status, 'PASS' if status == 200 else 'FAIL', b)

# Unauthenticated access to protected route
status, b = make_req(f'{GATEWAY_URL}/api/v1/users', 'GET')
record('gateway-service', 'GET', '/api/v1/users [Unauth]', 'NONE', 401, status, 'PASS' if status == 401 else 'FAIL', 'Protected rejection')

# Malformed token
status, b = make_req(f'{GATEWAY_URL}/api/v1/users', 'GET', token='invalid.bearer.token')
record('gateway-service', 'GET', '/api/v1/users [Bad Token]', 'NONE', 401, status, 'PASS' if status == 401 else 'FAIL', 'Bad token rejection')

# --- B. IDENTITY SERVICE ---
print("\nValidating Identity Service...")
# 1. /api/v1/auth/login - invalid credentials
status, b = make_req(f'{GATEWAY_URL}/api/v1/auth/login', 'POST', {'identifier': 'nonexistent', 'password': 'WrongPassword!'})
record('identity-service', 'POST', '/api/v1/auth/login [Invalid Creds]', 'ANONYMOUS', [400, 401], status, 'PASS' if status in [400, 401] else 'FAIL', b)

# 2. /api/v1/auth/refresh
status, b = make_req(f'{GATEWAY_URL}/api/v1/auth/refresh', 'POST', {'refresh_token': tokens.get('USER_REFRESH')})
record('identity-service', 'POST', '/api/v1/auth/refresh', 'USER', 200, status, 'PASS' if status == 200 else 'FAIL', b)

# 3. /api/v1/auth/signup - new test user
rand_user = f'user_{uuid.uuid4().hex[:6]}'
signup_payload = {
    'username': rand_user,
    'email': f'{rand_user}@example.com',
    'password': 'Password@123',
    'first_name': 'Test',
    'last_name': 'Automated'
}
status, b = make_req(f'{GATEWAY_URL}/api/v1/auth/signup', 'POST', signup_payload)
record('identity-service', 'POST', '/api/v1/auth/signup', 'ANONYMOUS', 201, status, 'PASS' if status in [200, 201] else 'FAIL', b)

# 4. User profile /me
admin_uid = users.get('ADMIN', {}).get('user_id')
controller_uid = users.get('CONTROLLER', {}).get('user_id')
user_uid = users.get('USER', {}).get('user_id')

status, b = make_req(f'{GATEWAY_URL}/api/v1/users/{user_uid}', 'GET', token=tokens.get('USER'))
record('identity-service', 'GET', '/api/v1/users/{userId}', 'USER', 200, status, 'PASS' if status == 200 else 'FAIL', b)

status, b = make_req(f'{GATEWAY_URL}/api/v1/users/{user_uid}/profile', 'GET', token=tokens.get('USER'))
record('identity-service', 'GET', '/api/v1/users/{userId}/profile', 'USER', 200, status, 'PASS' if status == 200 else 'FAIL', b)

status, b = make_req(f'{GATEWAY_URL}/api/v1/users/{user_uid}/roles', 'GET', token=tokens.get('ADMIN'))
record('identity-service', 'GET', '/api/v1/users/{userId}/roles', 'ADMIN', 200, status, 'PASS' if status == 200 else 'FAIL', b)

# --- C. ANALYTICS SERVICE ---
print("\nValidating Analytics Service...")
endpoints_analytics = [
    ('/api/analytics/dashboard', 200),
    ('/api/analytics/documents', 200),
    ('/api/analytics/queries', 200),
    ('/api/analytics/usage', 200),
    ('/api/analytics/users', 200),
]
for ep, exp in endpoints_analytics:
    # Controller access (with ANALYTICS_READ)
    status, b = make_req(f'{GATEWAY_URL}{ep}', 'GET', token=tokens.get('CONTROLLER'))
    record('analytics-service', 'GET', f'{ep} [Controller]', 'CONTROLLER', exp, status, 'PASS' if status == exp else 'FAIL', b)

    # User access (Forbidden)
    status, b = make_req(f'{GATEWAY_URL}{ep}', 'GET', token=tokens.get('USER'))
    record('analytics-service', 'GET', f'{ep} [User Forbidden]', 'USER', 403, status, 'PASS' if status == 403 else 'FAIL', b)

# Internal event ingestion (Direct port 8084)
evt_payload = {
    'event_id': str(uuid.uuid4()),
    'event_type': 'DOCUMENT_VIEWED',
    'actor_id': str(user_uid),
    'resource_id': str(uuid.uuid4()),
    'timestamp': '2026-11-13T09:20:00Z',
    'metadata': {'action': 'read'}
}
status, b = make_req(f"{DIRECT_URLS['analytics']}/internal/analytics/events", 'POST', evt_payload)
record('analytics-service', 'POST', '/internal/analytics/events', 'INTERNAL', [200, 201, 202, 204], status, 'PASS' if status in [200, 201, 202, 204] else 'FAIL', b)

# --- D. NOTIFICATION SERVICE ---
print("\nValidating Notification Service...")
status, b = make_req(f'{GATEWAY_URL}/api/notifications', 'GET', token=tokens.get('USER'))
record('notification-service', 'GET', '/api/notifications', 'USER', 200, status, 'PASS' if status == 200 else 'FAIL', b)

status, b = make_req(f'{GATEWAY_URL}/api/notifications/unread-count', 'GET', token=tokens.get('USER'))
record('notification-service', 'GET', '/api/notifications/unread-count', 'USER', 200, status, 'PASS' if status == 200 else 'FAIL', b)

status, b = make_req(f'{GATEWAY_URL}/api/notifications/read-all', 'PATCH', token=tokens.get('USER'))
record('notification-service', 'PATCH', '/api/notifications/read-all', 'USER', 200, status, 'PASS' if status == 200 else 'FAIL', b)

# Internal notification creation (Direct port 8085)
notif_payload = {
    'user_id': str(user_uid),
    'title': 'System Notification Test',
    'message': 'Testing notification delivery',
    'type': 'INFO'
}
status, b = make_req(f"{DIRECT_URLS['notification']}/internal/notifications", 'POST', notif_payload)
record('notification-service', 'POST', '/internal/notifications', 'INTERNAL', [200, 201, 202], status, 'PASS' if status in [200, 201, 202] else 'FAIL', b)

# --- E. KNOWLEDGE SERVICE ---
print("\nValidating Knowledge Service...")
# 1. Knowledge Base
kb_payload = {
    'name': f'KB Test {uuid.uuid4().hex[:6]}',
    'description': 'Automated Test KB',
    'slug': f'test-kb-{uuid.uuid4().hex[:6]}'
}
status, b = make_req(f'{GATEWAY_URL}/api/v1/knowledge-bases', 'POST', kb_payload, token=tokens.get('ADMIN'))
record('knowledge-service', 'POST', '/api/v1/knowledge-bases', 'ADMIN', [200, 201], status, 'PASS' if status in [200, 201] else 'FAIL', b)

kb_id = None
if status in [200, 201]:
    try:
        kb_id = json.loads(b).get('data', {}).get('id') or json.loads(b).get('id')
    except: pass

status, b = make_req(f'{GATEWAY_URL}/api/v1/knowledge-bases', 'GET', token=tokens.get('ADMIN'))
record('knowledge-service', 'GET', '/api/v1/knowledge-bases', 'ADMIN', 200, status, 'PASS' if status == 200 else 'FAIL', b)

if kb_id:
    status, b = make_req(f'{GATEWAY_URL}/api/v1/knowledge-bases/{kb_id}', 'GET', token=tokens.get('ADMIN'))
    record('knowledge-service', 'GET', '/api/v1/knowledge-bases/{id}', 'ADMIN', 200, status, 'PASS' if status == 200 else 'FAIL', b)

    status, b = make_req(f'{GATEWAY_URL}/api/v1/knowledge-bases/{kb_id}/statistics', 'GET', token=tokens.get('ADMIN'))
    record('knowledge-service', 'GET', '/api/v1/knowledge-bases/{id}/statistics', 'ADMIN', 200, status, 'PASS' if status == 200 else 'FAIL', b)

# 2. Categories
if kb_id:
    cat_payload = {
        'knowledge_base_id': kb_id,
        'name': 'Test Category',
        'description': 'Category for tests'
    }
    status, b = make_req(f'{GATEWAY_URL}/api/v1/categories', 'POST', cat_payload, token=tokens.get('ADMIN'))
    record('knowledge-service', 'POST', '/api/v1/categories', 'ADMIN', [200, 201], status, 'PASS' if status in [200, 201] else 'FAIL', b)
    cat_id = None
    try: cat_id = json.loads(b).get('data', {}).get('id') or json.loads(b).get('id')
    except: pass

    status, b = make_req(f'{GATEWAY_URL}/api/v1/categories/knowledge-base/{kb_id}', 'GET', token=tokens.get('ADMIN'))
    record('knowledge-service', 'GET', '/api/v1/categories/knowledge-base/{knowledgeBaseId}', 'ADMIN', 200, status, 'PASS' if status == 200 else 'FAIL', b)

# 3. Documents
status, b = make_req(f'{GATEWAY_URL}/api/v1/documents', 'GET', token=tokens.get('USER'))
record('knowledge-service', 'GET', '/api/v1/documents', 'USER', 200, status, 'PASS' if status == 200 else 'FAIL', b)

# Document creation
doc_id = None
if kb_id:
    doc_payload = {
        'knowledge_base_id': kb_id,
        'title': 'Test Integration Document',
        'file_name': 'test.txt',
        'mime_type': 'text/plain',
        'file_size': 1024,
        'storage_path': '/storage/test.txt'
    }
    status, b = make_req(f'{GATEWAY_URL}/api/v1/documents', 'POST', doc_payload, token=tokens.get('USER'))
    record('knowledge-service', 'POST', '/api/v1/documents', 'USER', [200, 201], status, 'PASS' if status in [200, 201] else 'FAIL', b)
    try: doc_id = json.loads(b).get('data', {}).get('id') or json.loads(b).get('id')
    except: pass

if doc_id:
    status, b = make_req(f'{GATEWAY_URL}/api/v1/documents/{doc_id}', 'GET', token=tokens.get('USER'))
    record('knowledge-service', 'GET', '/api/v1/documents/{id}', 'USER', 200, status, 'PASS' if status == 200 else 'FAIL', b)

# --- F. PROCESSING SERVICE ---
print("\nValidating Processing Service...")
status, b = make_req(f'{GATEWAY_URL}/api/v1/processing/jobs', 'GET', token=tokens.get('CONTROLLER'))
record('processing-service', 'GET', '/api/v1/processing/jobs', 'CONTROLLER', 200, status, 'PASS' if status == 200 else 'FAIL', b)

# Submit processing job
if doc_id:
    job_payload = {
        'document_id': doc_id,
        'pipeline_type': 'MULTIMODAL_RAG'
    }
    status, b = make_req(f'{GATEWAY_URL}/api/v1/processing/jobs', 'POST', job_payload, token=tokens.get('CONTROLLER'))
    record('processing-service', 'POST', '/api/v1/processing/jobs', 'CONTROLLER', [200, 201, 202], status, 'PASS' if status in [200, 201, 202] else 'FAIL', b)

# --- G. AI SERVICES ---
print("\nValidating AI Services...")
# 1. Embedding Service (Direct 8001)
status, b = make_req(f"{DIRECT_URLS['embedding']}/api/v1/embeddings", 'POST', {'text': 'Embedding test text'})
record('embedding-service', 'POST', '/api/v1/embeddings', 'ANONYMOUS', 200, status, 'PASS' if status == 200 else 'FAIL', b)

status, b = make_req(f"{DIRECT_URLS['embedding']}/api/v1/embeddings/batch", 'POST', {'texts': ['Text one', 'Text two']})
record('embedding-service', 'POST', '/api/v1/embeddings/batch', 'ANONYMOUS', 200, status, 'PASS' if status == 200 else 'FAIL', b)

# 2. RAG Service (Direct 8002 & Gateway 8080)
status, b = make_req(f"{DIRECT_URLS['rag']}/api/v1/rag/health", 'GET')
record('rag-service', 'GET', '/api/v1/rag/health', 'ANONYMOUS', 200, status, 'PASS' if status == 200 else 'FAIL', b)

status, b = make_req(f"{DIRECT_URLS['rag']}/api/v1/rag/query/embedding", 'POST', {'query': 'RAG search query'})
record('rag-service', 'POST', '/api/v1/rag/query/embedding', 'ANONYMOUS', 200, status, 'PASS' if status == 200 else 'FAIL', b)

status, b = make_req(f"{DIRECT_URLS['rag']}/api/v1/rag/index", 'POST', {'chunks': [{'chunk_id': 'ck1', 'document_id': 'd1', 'text': 'Content chunk'}]})
record('rag-service', 'POST', '/api/v1/rag/index', 'ANONYMOUS', 200, status, 'PASS' if status == 200 else 'FAIL', b)

status, b = make_req(f"{DIRECT_URLS['rag']}/api/v1/rag/search", 'POST', {'query': 'Content search', 'top_k': 1})
record('rag-service', 'POST', '/api/v1/rag/search', 'ANONYMOUS', 200, status, 'PASS' if status == 200 else 'FAIL', b)

# 3. Multimodal Service (Direct 8003)
text_to_chunk = "OMNI-RAG system chunking verification test paragraph."
status, b = make_req(f"{DIRECT_URLS['multimodal']}/api/v1/multimodal/chunk?text={urllib.parse.quote(text_to_chunk)}", 'POST')
record('multimodal-service', 'POST', '/api/v1/multimodal/chunk', 'ANONYMOUS', 200, status, 'PASS' if status == 200 else 'FAIL', b)

# Speech transcribe on librispeech_001.flac
with open('datasets/audio/librispeech_001.flac', 'rb') as f:
    aud = f.read()
bnd = '----FormBoundaryAud123'
mbody = f'--{bnd}\r\nContent-Disposition: form-data; name="file"; filename="librispeech_001.flac"\r\nContent-Type: audio/flac\r\n\r\n'.encode('utf-8') + aud + f'\r\n--{bnd}--\r\n'.encode('utf-8')
status, b = make_req(f"{DIRECT_URLS['multimodal']}/api/v1/multimodal/speech/transcribe", 'POST', mbody, headers={'Content-Type': f'multipart/form-data; boundary={bnd}'})
record('multimodal-service', 'POST', '/api/v1/multimodal/speech/transcribe', 'ANONYMOUS', 200, status, 'PASS' if status == 200 else 'FAIL', b)

# OCR on document_001.png
with open('datasets/document-images/document_001.png', 'rb') as f:
    img = f.read()
bnd = '----FormBoundaryImg123'
mbody = f'--{bnd}\r\nContent-Disposition: form-data; name="file"; filename="document_001.png"\r\nContent-Type: image/png\r\n\r\n'.encode('utf-8') + img + f'\r\n--{bnd}--\r\n'.encode('utf-8')
status, b = make_req(f"{DIRECT_URLS['multimodal']}/api/v1/multimodal/ocr", 'POST', mbody, headers={'Content-Type': f'multipart/form-data; boundary={bnd}'})
record('multimodal-service', 'POST', '/api/v1/multimodal/ocr', 'ANONYMOUS', 200, status, 'PASS' if status == 200 else 'FAIL', b)

# PDF Extract on sample_generated.pdf
with open('datasets/documents/sample_generated.pdf', 'rb') as f:
    pdf = f.read()
bnd = '----FormBoundaryPdf123'
mbody = f'--{bnd}\r\nContent-Disposition: form-data; name="file"; filename="sample_generated.pdf"\r\nContent-Type: application/pdf\r\n\r\n'.encode('utf-8') + pdf + f'\r\n--{bnd}--\r\n'.encode('utf-8')
status, b = make_req(f"{DIRECT_URLS['multimodal']}/api/v1/multimodal/pdf/extract", 'POST', mbody, headers={'Content-Type': f'multipart/form-data; boundary={bnd}'})
record('multimodal-service', 'POST', '/api/v1/multimodal/pdf/extract', 'ANONYMOUS', 200, status, 'PASS' if status == 200 else 'FAIL', b)

# 4. Agent Service (Direct 8004 & Gateway 8080)
# Note: Agent Chat calls Ollama LLM which is missing local model qwen2.5:0.5b -> expected 500 External Dependency Blocked
status, b = make_req(f"{DIRECT_URLS['agent']}/api/v1/agent/chat", 'POST', {'query': 'Hello OMNI-RAG'})
record('agent-service', 'POST', '/api/v1/agent/chat', 'ANONYMOUS', 200, status, 'BLOCKED_DEPENDENCY' if status == 500 else ('PASS' if status == 200 else 'FAIL'), 'External LLM weights pending in Ollama: ' + b)

# Print Summary
print("\n" + "="*80)
print(f"{'SERVICE':<20} | {'METHOD':<6} | {'PATH':<35} | {'STATUS':<18} | {'HTTP'}")
print("="*80)
passed_count = 0
for r in results:
    if r['status'] == 'PASS':
        passed_count += 1
    print(f"{r['service']:<20} | {r['method']:<6} | {r['path'][:35]:<35} | {r['status']:<18} | {r['actual_status']}")

print("="*80)
print(f"Total Tested: {len(results)} | Passed: {passed_count} | Blocked/Failed: {len(results) - passed_count}")

with open('scratch/api_validation_results.json', 'w') as f:
    json.dump(results, f, indent=2)
print("Saved detailed results to scratch/api_validation_results.json")

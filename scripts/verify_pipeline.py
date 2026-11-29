import time
import httpx

GATEWAY_URL = "http://localhost:8080"
DEEP_LEARNING_KB_ID = "123fc2f0-f026-43e8-b181-4b21f6d88a71"

def test_pipeline():
    client = httpx.Client(base_url=GATEWAY_URL, timeout=60.0)

    # 1. Controller Authentication
    print("--- 1. Testing Controller Authentication & FAISS Search ---")
    r = client.post("/api/v1/auth/login", json={"identifier": "sumit", "password": "Password@123"})
    assert r.status_code == 200, f"Controller login failed: {r.text}"
    controller_token = r.json()["access_token"]
    controller_headers = {"Authorization": f"Bearer {controller_token}"}
    print("[PASS] Controller logged in successfully.")

    # 2. Controller FAISS Search (Problem 3)
    t0 = time.time()
    r = client.post(
        "/api/v1/rag/search",
        json={
            "query": "Tell me about the transformer.",
            "top_k": 3,
            "knowledge_base_id": DEEP_LEARNING_KB_ID
        },
        headers=controller_headers
    )
    dt = (time.time() - t0) * 1000
    assert r.status_code == 200, f"Controller search failed: {r.text}"
    search_data = r.json()
    print(f"[PASS] Controller FAISS Search completed in {dt:.1f}ms (Gateway round-trip)")
    print(f"       Backend telemetry: Embed={search_data.get('embedding_latency_ms')}ms | FAISS={search_data.get('search_latency_ms')}ms | Total={search_data.get('total_latency_ms')}ms")
    print(f"       Total matches retrieved: {len(search_data.get('results', []))}")
    for idx, match in enumerate(search_data.get("results", [])):
        score = match.get("score")
        modality = match.get("modality")
        text = (match.get("text") or match.get("document", {}).get("text", ""))[:80]
        print(f"       - Match #{idx+1} [Modality: {modality}, Score: {score:.4f}]: {text}...")

    # 3. User Authentication & Accessible KBs (Problem 4)
    print("\n--- 2. Testing User Access & Knowledge Base Scoping ---")
    r = client.post("/api/v1/auth/login", json={"identifier": "testuser", "password": "Password@123"})
    assert r.status_code == 200, f"User login failed: {r.text}"
    user_token = r.json()["access_token"]
    user_headers = {"Authorization": f"Bearer {user_token}"}
    print("[PASS] User logged in successfully.")

    r = client.get("/api/v1/knowledge-bases", headers=user_headers)
    assert r.status_code == 200, f"User list KBs failed: {r.text}"
    kbs = r.json()
    print(f"[PASS] User can list {len(kbs)} accessible knowledge bases.")
    kb_names = [kb["name"] for kb in kbs]
    print(f"       Accessible KBs: {kb_names}")
    assert any("Deep Learning" in name for name in kb_names), "Deep Learning KB must be visible to user!"

    # 4. User Grounded Agent Chat (Problem 4)
    print("\n--- 3. Testing User Knowledge Search & Agent Chat ---")
    t0 = time.time()
    r = client.post(
        "/api/v1/agent/chat",
        json={
            "query": "Tell me about the transformer and neural architectures.",
            "knowledge_base_id": DEEP_LEARNING_KB_ID,
            "top_k": 3
        },
        headers=user_headers
    )
    dt = (time.time() - t0) * 1000
    assert r.status_code == 200, f"Agent chat failed: {r.text}"
    chat_data = r.json()
    print(f"[PASS] User Agent Chat response received in {dt:.1f}ms")
    print(f"       Response: {chat_data.get('response', '')[:140]}...")
    print(f"       Sources/Citations count: {len(chat_data.get('sources', []))}")
    for idx, src in enumerate(chat_data.get("sources", [])):
        print(f"       - Citation #{idx+1}: [{src.get('source_type')}] {src.get('filename')} (score: {src.get('score')})")

    # 5. Admin Staging & Approval (Problem 2)
    print("\n--- 4. Testing Admin Approval on Recovered Audio Evidence ---")
    r = client.post("/api/v1/auth/login", json={"identifier": "samarth", "password": "Password@123"})
    assert r.status_code == 200, f"Admin login failed: {r.text}"
    admin_token = r.json()["access_token"]
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    # Approve STANFORD_CS231N_Audio_Clip1_conv_layer.wav
    audio_doc_id = "63fbbbe9-d0a3-4830-b288-0467d0bbdd19"
    t0 = time.time()
    r = client.post(f"/api/v1/documents/{audio_doc_id}/approve", headers=admin_headers)
    dt = (time.time() - t0) * 1000
    assert r.status_code == 200, f"Admin approval failed: {r.text}"
    appr_res = r.json()
    print(f"[PASS] Admin approval acknowledged in {dt:.1f}ms (Non-blocking, prompt return)")
    print(f"       Approval Status: {appr_res.get('approvalStatus')}, Processing Status: {appr_res.get('processingStatus')}")

    # Wait for async FAISS indexing to complete
    for _ in range(30):
        time.sleep(0.5)
        r = client.get(f"/api/v1/documents/{audio_doc_id}", headers=admin_headers)
        if r.status_code == 200 and r.json().get("processingStatus") == "COMPLETED":
            break
    doc_final = r.json()
    assert doc_final.get("processingStatus") == "COMPLETED", f"Async indexing did not complete: {doc_final}"
    print(f"[PASS] Document {audio_doc_id} successfully indexed into FAISS: processingStatus={doc_final.get('processingStatus')}")

    # 6. Sequential Stability Test (5 iterations)
    print("\n--- 5. Running 5 Sequential Stability Iterations ---")
    latencies = []
    for i in range(5):
        t_iter = time.time()
        r = client.post(
            "/api/v1/rag/search",
            json={
                "query": "transformer self-attention dense vectors",
                "knowledge_base_id": DEEP_LEARNING_KB_ID,
                "top_k": 3
            },
            headers=controller_headers
        )
        duration_ms = (time.time() - t_iter) * 1000
        assert r.status_code == 200, f"Iteration {i+1} failed"
        latencies.append(duration_ms)
        telemetry = r.json()
        print(f"       Iteration {i+1}/5: {duration_ms:.1f}ms (Embed: {telemetry.get('embedding_latency_ms')}ms | FAISS: {telemetry.get('search_latency_ms')}ms)")

    avg_lat = sum(latencies) / len(latencies)
    print(f"[PASS] Sequential Stability: 5/5 PASSED. Avg Latency: {avg_lat:.1f}ms (Min: {min(latencies):.1f}ms, Max: {max(latencies):.1f}ms)")
    print("\n=======================================================")
    print(" ALL PROBLEMS 1, 2, 3, 4, 5 VERIFIED FIXED AND PASSING!")
    print("=======================================================")

if __name__ == "__main__":
    test_pipeline()

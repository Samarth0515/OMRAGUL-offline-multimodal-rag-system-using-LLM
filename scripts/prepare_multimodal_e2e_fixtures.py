#!/usr/bin/env python3
"""
Prepares distinct test fixtures for KB-A (Artificial Intelligence) and KB-B (Database Systems)
across all four modalities: DOCUMENT, IMAGE, AUDIO, VIDEO.
"""

import os
import shutil
import wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont

FIXTURES_DIR = os.path.abspath("storage/test_corpus")
os.makedirs(FIXTURES_DIR, exist_ok=True)


def create_ai_fixtures():
    # 1. Document
    doc_path = os.path.join(FIXTURES_DIR, "ai_deep_learning_handbook.txt")
    with open(doc_path, "w", encoding="utf-8") as f:
        f.write(
            "Title: Modern Deep Learning Architectures and Dense Vector Embeddings\n\n"
            "Chapter 1: Neural Networks and Backpropagation\n"
            "Deep neural networks operate through multilayered linear transformations parameterized by weight matrices "
            "and nonlinear activation functions such as ReLU and GELU. Optimization is carried out via stochastic gradient descent.\n\n"
            "Chapter 2: Transformer Attention Mechanisms\n"
            "The scaled dot-product attention mechanism computes Softmax(QK^T / sqrt(d_k))V across multi-head projections. "
            "Dense vector embeddings, such as BGE-M3 with 1024 dimensions, capture multilingual and semantic representations "
            "for vector retrieval in offline multimodal RAG systems.\n"
        )
    print(f"Created: {doc_path}")

    # 2. Image (with clear OCR text)
    img_path = os.path.join(FIXTURES_DIR, "ai_neural_diagram.png")
    img = Image.new("RGB", (800, 400), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    draw.rectangle([20, 20, 780, 380], outline=(0, 0, 0), width=4)
    draw.text((50, 60), "TRANSFORMER NEURAL ARCHITECTURE", fill=(0, 0, 0))
    draw.text((50, 120), "MULTI-HEAD SELF ATTENTION MECHANISM", fill=(0, 0, 0))
    draw.text((50, 180), "FEED FORWARD LAYER AND LAYER NORMALIZATION", fill=(0, 0, 0))
    draw.text((50, 240), "DENSE VECTOR EMBEDDINGS (1024 DIMENSIONS)", fill=(0, 0, 0))
    img.save(img_path)
    print(f"Created: {img_path}")

    # 3. Audio (PCM WAV)
    aud_path = os.path.join(FIXTURES_DIR, "ai_lecture_speech.wav")
    sample_rate = 16000
    duration = 3  # 3 seconds
    t = np.linspace(0, duration, int(sample_rate * duration), endpoint=False)
    # 440 Hz tone + harmonics
    audio_data = (np.sin(2 * np.pi * 440 * t) * 32767 * 0.5).astype(np.int16)
    with wave.open(aud_path, "w") as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(sample_rate)
        wav_file.writeframes(audio_data.tobytes())
    print(f"Created: {aud_path}")

    # 4. Video
    vid_src = os.path.abspath("storage/test_fixtures/videos/text_slide.mp4")
    vid_dest = os.path.join(FIXTURES_DIR, "ai_training_video.mp4")
    if os.path.exists(vid_src):
        shutil.copyfile(vid_src, vid_dest)
        print(f"Copied: {vid_dest}")


def create_db_fixtures():
    # 1. Document
    doc_path = os.path.join(FIXTURES_DIR, "db_relational_architecture.txt")
    with open(doc_path, "w", encoding="utf-8") as f:
        f.write(
            "Title: Relational Database Architecture and ACID Transaction Management\n\n"
            "Chapter 1: Relational Algebra and SQL Execution Engines\n"
            "Relational database management systems organize data into structured tuples governed by relations, foreign keys, "
            "and schemas. Queries expressed in SQL undergo cost-based query optimization, projection, and join execution.\n\n"
            "Chapter 2: Storage Engines, B-Trees, and WAL Logs\n"
            "Relational storage engines persist data pages on disk and leverage balanced B-Tree indexes for logarithmic key lookups. "
            "ACID properties (Atomicity, Consistency, Isolation, Durability) are guaranteed through two-phase locking and "
            "Write-Ahead Logging (WAL), ensuring fault-tolerant crash recovery.\n"
        )
    print(f"Created: {doc_path}")

    # 2. Image (with clear OCR text)
    img_path = os.path.join(FIXTURES_DIR, "db_schema_diagram.png")
    img = Image.new("RGB", (800, 400), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    draw.rectangle([20, 20, 780, 380], outline=(0, 0, 0), width=4)
    draw.text((50, 60), "DATABASE RELATIONAL SCHEMA AND INTEGRITY", fill=(0, 0, 0))
    draw.text((50, 120), "THIRD NORMAL FORM (3NF) AND BOYCE-CODD NORMALIZATION", fill=(0, 0, 0))
    draw.text((50, 180), "BALANCED B-TREE INDEXES AND WAL CRASH RECOVERY", fill=(0, 0, 0))
    draw.text((50, 240), "POSTGRESQL STORAGE PAGES AND MVCC CONCURRENCY", fill=(0, 0, 0))
    img.save(img_path)
    print(f"Created: {img_path}")

    # 3. Audio (PCM WAV)
    aud_path = os.path.join(FIXTURES_DIR, "db_lecture_speech.wav")
    sample_rate = 16000
    duration = 3
    t = np.linspace(0, duration, int(sample_rate * duration), endpoint=False)
    # 880 Hz tone
    audio_data = (np.sin(2 * np.pi * 880 * t) * 32767 * 0.5).astype(np.int16)
    with wave.open(aud_path, "w") as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(sample_rate)
        wav_file.writeframes(audio_data.tobytes())
    print(f"Created: {aud_path}")

    # 4. Video
    vid_src = os.path.abspath("storage/test_fixtures/videos/valid_test.mp4")
    vid_dest = os.path.join(FIXTURES_DIR, "db_admin_video.mp4")
    if os.path.exists(vid_src):
        shutil.copyfile(vid_src, vid_dest)
        print(f"Copied: {vid_dest}")


if __name__ == "__main__":
    create_ai_fixtures()
    create_db_fixtures()
    print("All multimodal test fixtures prepared successfully.")

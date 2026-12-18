FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

# Runtime libraries required by OpenCV (pulled by RapidOCR) and ONNX Runtime
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgl1 \
    libglib2.0-0 \
    libgomp1 \
    libxcb1 \
    && rm -rf /var/lib/apt/lists/*

COPY ai_ocr/requirements-prod.txt /app/ai_ocr/requirements-prod.txt
RUN pip install --upgrade pip && pip install -r /app/ai_ocr/requirements-prod.txt

# Pre-download model ONNX RapidOCR ke layer image agar cold-start /health cepat
RUN python -c "from rapidocr_onnxruntime import RapidOCR; RapidOCR()"

COPY ai_ocr/__init__.py /app/ai_ocr/__init__.py
COPY ai_ocr/src /app/ai_ocr/src
COPY ai_ocr/models /app/ai_ocr/models

EXPOSE 8000

CMD ["sh", "-c", "uvicorn ai_ocr.src.api:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1"]

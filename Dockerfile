FROM python:3.12-slim

WORKDIR /app

# Önce sadece requirements.txt kopyalanır (Docker Layer Cache sayesinde kod değişince paketler baştan kurulmaz)
COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

# Ardından sadece backend kaynak kodlarını al
COPY backend ./backend

# Bulut servisleri (Cloud Run / Render) PORT ortam değişkenini kendisi verir; yerelde 8000 kullanılır
EXPOSE 8000
CMD ["sh", "-c", "uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
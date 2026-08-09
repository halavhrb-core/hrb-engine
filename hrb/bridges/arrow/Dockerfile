FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends gcc && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY flight_server.py .
RUN useradd -u 10004 -m hrb && chown -R hrb /app
USER hrb
EXPOSE 8815
CMD ["python", "-u", "flight_server.py"]

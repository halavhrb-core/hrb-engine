FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY coordinator.py sensor_events.py sensor_inbox.py .
RUN useradd -u 10003 -m hrb && chown -R hrb /app
USER hrb
CMD ["python", "-u", "coordinator.py"]

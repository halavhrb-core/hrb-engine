FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends gcc wget && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY kernel.proto .
RUN python -m grpc_tools.protoc -I. --python_out=. --grpc_python_out=. kernel.proto
COPY main.py .
RUN useradd -u 10005 -m hrb && chown -R hrb /app
USER hrb
EXPOSE 9090
CMD ["python", "-u", "main.py"]

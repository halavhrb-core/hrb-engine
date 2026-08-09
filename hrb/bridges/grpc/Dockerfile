FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY kernel.proto .
RUN python -m grpc_tools.protoc -I. --python_out=. --grpc_python_out=. kernel.proto
COPY server.py .
RUN useradd -u 10002 -m hrb && chown -R hrb /app
USER hrb
EXPOSE 50051
CMD ["python", "-u", "server.py"]

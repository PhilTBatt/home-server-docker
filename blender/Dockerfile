FROM python:3.13-slim-trixie@sha256:8ecf205d1da0963036b80808e1d91b2a92c6eb305ecf9e663b5b4934e33d0f1f
RUN apt-get update && apt-get install -y --no-install-recommends libegl1 libgl1 libice6 libopengl0 libsm6 libx11-6 libxext6 libxfixes3 libxi6 libxkbcommon0 libxrender1 libxt6t64 && rm -rf /var/lib/apt/lists/*
COPY requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir --no-deps --only-binary=:all: --require-hashes -r /tmp/requirements.txt
WORKDIR /app
COPY server.py picture.py shape.py ./
USER 1000:1000
CMD ["python", "-I", "/app/server.py"]

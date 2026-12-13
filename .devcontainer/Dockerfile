FROM mcr.microsoft.com/devcontainers/base:noble

RUN apt-get update \
    && apt-get install -y --no-install-recommends build-essential cmake openjdk-21-jre-headless python3-dev python3-venv \
    && rm -rf /var/lib/apt/lists/*

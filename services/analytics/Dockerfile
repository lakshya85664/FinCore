FROM python:3.13-slim AS builder

ENV PIP_DISABLE_PIP_VERSION_CHECK=1
ENV PIP_NO_CACHE_DIR=1

WORKDIR /build

COPY requirements-lock.txt ./

RUN python -m venv /opt/venv

ENV PATH="/opt/venv/bin:$PATH"

RUN pip install --upgrade pip && \
    pip install -r requirements-lock.txt


FROM python:3.13-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV RUNNING_IN_DOCKER=true
ENV ANALYTICS_PORT=8000
ENV PATH="/opt/venv/bin:$PATH"

RUN groupadd --system fincore && \
    useradd --system --gid fincore --create-home fincore

WORKDIR /app

COPY --from=builder /opt/venv /opt/venv

COPY --chown=fincore:fincore app ./app
COPY --chown=fincore:fincore prompts ./prompts
COPY --chown=fincore:fincore datasets ./datasets
COPY --chown=fincore:fincore run_server.py ./

USER fincore

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4)"

CMD ["python", "run_server.py"]